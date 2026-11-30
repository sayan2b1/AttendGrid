import { NextResponse } from 'next/server';
import {
  buildDepartmentSlug,
  formatYearAndSemester,
} from '@/lib/academic/format';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { generateUpperAlphanumericCode } from '@/lib/security/codes';
import { hasSupabaseServiceRoleEnv } from '@/lib/supabase/env';
import { createAdminClient } from '@/lib/supabase/server';
import { createClassroomSchema } from '@/lib/validation/classrooms';
import type { ClassroomRow, DepartmentRow } from '@/types/database';

const MAX_CODE_GENERATION_ATTEMPTS = 6;

/**
 * Lists classrooms visible to the authenticated user according to their role.
 */
export async function GET() {
  const auth = await requireApiUser();
  if (!auth.ok) {
    return auth.response;
  }

  const { supabase, profile } = auth;

  if (profile.role === 'TEACHER') {
    const { data: classrooms, error } = await supabase
      .from('classrooms')
      .select(
        'id, classroom_code, department_id, teacher_id, stream_name, academic_year, semester_term, subject_code, subject_name, min_attendance_pct, is_active, created_at'
      )
      .eq('teacher_id', profile.id)
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json(
        { error: `Failed to fetch classrooms: ${error.message}` },
        { status: 500 }
      );
    }

    const classroomIds = (classrooms ?? []).map((c) => c.id);
    const deptIds = Array.from(
      new Set((classrooms ?? []).map((c) => c.department_id))
    );

    const [deptsResult, enrollmentsResult] = await Promise.all([
      deptIds.length > 0
        ? supabase
            .from('departments')
            .select(
              'id, dept_code, college_name, university_name, department_name'
            )
            .in('id', deptIds)
        : Promise.resolve({ data: [], error: null }),
      classroomIds.length > 0
        ? supabase
            .from('classroom_enrollments')
            .select('classroom_id, status')
            .in('classroom_id', classroomIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    const deptMap = new Map(
      (deptsResult.data ?? []).map((d) => [d.id, d])
    );

    const countsMap = new Map<string, { approved: number; pending: number }>();
    for (const row of enrollmentsResult.data ?? []) {
      const current = countsMap.get(row.classroom_id) ?? {
        approved: 0,
        pending: 0,
      };
      if (row.status === 'APPROVED') {
        current.approved += 1;
      } else if (row.status === 'PENDING') {
        current.pending += 1;
      }
      countsMap.set(row.classroom_id, current);
    }

    const enriched = (classrooms ?? []).map((c) => ({
      ...c,
      department: deptMap.get(c.department_id) ?? null,
      approvedCount: countsMap.get(c.id)?.approved ?? 0,
      pendingCount: countsMap.get(c.id)?.pending ?? 0,
    }));

    return NextResponse.json({ classrooms: enriched });
  }

  if (profile.role === 'STUDENT') {
    const { data: enrollments, error } = await supabase
      .from('classroom_enrollments')
      .select('classroom_id, status, requested_at')
      .eq('student_id', profile.id)
      .order('requested_at', { ascending: false });

    if (error) {
      return NextResponse.json(
        { error: `Failed to load joined classrooms: ${error.message}` },
        { status: 500 }
      );
    }

    const classroomIds = (enrollments ?? []).map((e) => e.classroom_id);
    if (classroomIds.length === 0) {
      return NextResponse.json({ classrooms: [] });
    }

    const { data: classrooms } = await supabase
      .from('classrooms')
      .select(
        'id, classroom_code, department_id, teacher_id, stream_name, academic_year, semester_term, subject_code, subject_name, min_attendance_pct, is_active, created_at'
      )
      .in('id', classroomIds);

    const classroomMap = new Map((classrooms ?? []).map((c) => [c.id, c]));

    return NextResponse.json({
      classrooms: (enrollments ?? [])
        .map((enrollment) => {
          const classroom = classroomMap.get(enrollment.classroom_id);
          if (!classroom) {
            return null;
          }
          return {
            ...classroom,
            enrollmentStatus: enrollment.status,
            requestedAt: enrollment.requested_at,
          };
        })
        .filter(Boolean),
    });
  }

  // HoD view: list all classrooms in the HoD's department(s)
  const { data: depts, error: deptError } = await supabase
    .from('departments')
    .select('id')
    .eq('hod_id', profile.id);

  if (deptError) {
    return NextResponse.json(
      { error: `Failed to fetch department: ${deptError.message}` },
      { status: 500 }
    );
  }

  const deptIds = (depts ?? []).map((d) => d.id);
  if (deptIds.length === 0) {
    return NextResponse.json({ classrooms: [] });
  }

  const { data: classrooms, error } = await supabase
    .from('classrooms')
    .select('*')
    .in('department_id', deptIds)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: `Failed to fetch department classrooms: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ classrooms: classrooms ?? [] });
}

/**
 * Creates a classroom for an authenticated Teacher using either an 8-character
 * HoD Department ID code or manual college/university/department matching,
 * enforcing the two-tier HoD approval gate.
 */
export async function POST(request: Request) {
  const auth = await requireApiUser(['TEACHER']);
  if (!auth.ok) {
    return auth.response;
  }

  if (!hasSupabaseServiceRoleEnv()) {
    return NextResponse.json(
      {
        error:
          'SUPABASE_SERVICE_ROLE_KEY is required on the server to match departments and dispatch approval alerts.',
      },
      { status: 503 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = createClassroomSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid classroom details.' },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const admin = createAdminClient();

  let department: DepartmentRow | null = null;
  if (data.dept_code) {
    const { data: deptByCode, error } = await admin
      .from('departments')
      .select('*')
      .eq('dept_code', data.dept_code)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: `Department lookup failed: ${error.message}` },
        { status: 500 }
      );
    }
    department = deptByCode;
  } else {
    const slug = buildDepartmentSlug(
      data.college_name,
      data.university_name,
      data.department_name
    );
    const { data: deptBySlug, error } = await admin
      .from('departments')
      .select('*')
      .eq('normalized_slug', slug)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: `Department matching failed: ${error.message}` },
        { status: 500 }
      );
    }
    department = deptBySlug;
  }

  if (!department) {
    return NextResponse.json(
      {
        error: data.dept_code
          ? 'No registered department matches that 8-character Department ID code.'
          : 'No registered HoD department matches that College, University, and Department Name.',
      },
      { status: 404 }
    );
  }

  // Check teacher authorization in this department
  const { data: existingLink, error: linkError } = await admin
    .from('department_teachers')
    .select('status')
    .eq('department_id', department.id)
    .eq('teacher_id', auth.profile.id)
    .maybeSingle();

  if (linkError) {
    return NextResponse.json(
      { error: `Failed to verify department authorization: ${linkError.message}` },
      { status: 500 }
    );
  }

  if (existingLink?.status === 'REVOKED') {
    return NextResponse.json(
      {
        error:
          'Your permission to create classrooms in this department has been revoked by the HoD.',
      },
      { status: 403 }
    );
  }

  const isApprovedInDept = existingLink?.status === 'APPROVED';
  let createdBridgeRow = false;

  if (!existingLink) {
    const { error: bridgeInsertError } = await auth.supabase
      .from('department_teachers')
      .insert({
        department_id: department.id,
        teacher_id: auth.profile.id,
        status: 'PENDING',
      });

    if (bridgeInsertError && bridgeInsertError.code !== '23505') {
      return NextResponse.json(
        {
          error: `Could not register teacher approval request: ${bridgeInsertError.message}`,
        },
        { status: 500 }
      );
    }

    if (!bridgeInsertError) {
      createdBridgeRow = true;
    }
  }

  const streamName =
    data.stream_choice === 'SAME_AS_DEPARTMENT'
      ? department.department_name
      : data.custom_stream_name.trim();

  let createdClassroom: ClassroomRow | null = null;
  let lastInsertError = 'Could not create classroom.';

  for (let attempt = 0; attempt < MAX_CODE_GENERATION_ATTEMPTS; attempt += 1) {
    const classroomCode = generateUpperAlphanumericCode(8);
    const { data: inserted, error: insertError } = await auth.supabase
      .from('classrooms')
      .insert({
        classroom_code: classroomCode,
        department_id: department.id,
        teacher_id: auth.profile.id,
        stream_name: streamName,
        academic_year: data.academic_year,
        semester_term: data.semester_term,
        subject_code: data.subject_code,
        subject_name: data.subject_name,
        is_active: isApprovedInDept,
      })
      .select('*')
      .single();

    if (!insertError && inserted) {
      createdClassroom = inserted;
      break;
    }

    lastInsertError = insertError?.message ?? lastInsertError;
    if (insertError?.code === '23505') {
      continue;
    }
    break;
  }

  if (!createdClassroom) {
    if (createdBridgeRow) {
      await admin
        .from('department_teachers')
        .delete()
        .eq('department_id', department.id)
        .eq('teacher_id', auth.profile.id)
        .eq('status', 'PENDING');
    }
    return NextResponse.json({ error: lastInsertError }, { status: 500 });
  }

  if (!isApprovedInDept) {
    const termLabel = formatYearAndSemester(
      data.academic_year,
      data.semester_term
    );
    await admin.from('notifications').insert({
      sender_id: auth.profile.id,
      target_scope: 'CLASSROOM',
      department_id: department.id,
      classroom_id: createdClassroom.id,
      title: `Teacher Approval Request: ${auth.profile.full_name}`,
      message: `${auth.profile.full_name} (${auth.profile.email}) requested to create ${data.subject_code} — ${data.subject_name} (${termLabel}, ${streamName}).`,
    });
  }

  return NextResponse.json(
    {
      ok: true,
      classroom: createdClassroom,
      department: {
        id: department.id,
        dept_code: department.dept_code,
        college_name: department.college_name,
        university_name: department.university_name,
        department_name: department.department_name,
      },
      teacherStatus: isApprovedInDept ? 'APPROVED' : 'PENDING',
    },
    { status: 201 }
  );
}
