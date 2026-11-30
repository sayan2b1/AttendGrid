import { NextResponse } from 'next/server';
import {
  formatYearAndSemester,
  getNextAcademicTerm,
} from '@/lib/academic/format';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { hasSupabaseServiceRoleEnv } from '@/lib/supabase/env';
import { createAdminClient } from '@/lib/supabase/server';
import { hodPromoteSemesterSchema } from '@/lib/validation/dashboard';

/**
 * POST /api/academic/promote:
 * Advances `(academic_year, semester_term)` cleanly (`1st Year 1st Sem` ->
 * `1st Year 2nd Sem` -> `2nd Year 1st Sem`, etc.) without re-entering
 * registration or roll numbers.
 * - STUDENT: promotes their own `student_profiles` row.
 * - HOD: promotes all matching enrolled students in their department cohort.
 */
export async function POST(request: Request) {
  const auth = await requireApiUser(['STUDENT', 'HOD']);
  if (!auth.ok) {
    return auth.response;
  }

  if (auth.profile.role === 'STUDENT') {
    const { data: studentProfile, error: profileError } = await auth.supabase
      .from('student_profiles')
      .select('user_id, academic_year, semester_term')
      .eq('user_id', auth.profile.id)
      .maybeSingle();

    if (profileError || !studentProfile) {
      return NextResponse.json(
        { error: 'Student academic profile not found.' },
        { status: 404 }
      );
    }

    const nextTerm = getNextAcademicTerm(
      studentProfile.academic_year,
      studentProfile.semester_term
    );

    if (!nextTerm) {
      return NextResponse.json(
        { error: 'You are already in the final term (4th Year 2nd Sem).' },
        { status: 400 }
      );
    }

    const { error: updateError } = await auth.supabase
      .from('student_profiles')
      .update({
        academic_year: nextTerm.academic_year,
        semester_term: nextTerm.semester_term,
      })
      .eq('user_id', auth.profile.id);

    if (updateError) {
      return NextResponse.json(
        { error: `Failed to promote semester: ${updateError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      fromTerm: formatYearAndSemester(
        studentProfile.academic_year,
        studentProfile.semester_term
      ),
      toTerm: formatYearAndSemester(
        nextTerm.academic_year,
        nextTerm.semester_term
      ),
      academic_year: nextTerm.academic_year,
      semester_term: nextTerm.semester_term,
    });
  }

  // HOD cohort promotion
  if (!hasSupabaseServiceRoleEnv()) {
    return NextResponse.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY is required for HoD cohort promotion.' },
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

  const parsed = hodPromoteSemesterSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid promotion input.' },
      { status: 400 }
    );
  }

  const { stream_name, academic_year, semester_term } = parsed.data;
  const nextTerm = getNextAcademicTerm(academic_year, semester_term);
  if (!nextTerm) {
    return NextResponse.json(
      { error: 'Cannot promote beyond 4th Year 2nd Sem.' },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: department } = await admin
    .from('departments')
    .select('id')
    .eq('hod_id', auth.profile.id)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!department) {
    return NextResponse.json(
      { error: 'Department record not found for your HoD account.' },
      { status: 404 }
    );
  }

  let classroomQuery = admin
    .from('classrooms')
    .select('id')
    .eq('department_id', department.id);

  if (stream_name !== 'ALL') {
    classroomQuery = classroomQuery.eq('stream_name', stream_name);
  }

  const { data: deptClassrooms } = await classroomQuery;
  const classroomIds = (deptClassrooms ?? []).map((c) => c.id);

  if (classroomIds.length === 0) {
    return NextResponse.json(
      { error: 'No classrooms found in the selected stream/department.' },
      { status: 404 }
    );
  }

  const { data: enrollments } = await admin
    .from('classroom_enrollments')
    .select('student_id')
    .in('classroom_id', classroomIds)
    .eq('status', 'APPROVED');

  const candidateIds = Array.from(
    new Set((enrollments ?? []).map((e) => e.student_id))
  );

  if (candidateIds.length === 0) {
    return NextResponse.json(
      { error: 'No approved students found in this department/stream.' },
      { status: 404 }
    );
  }

  let profileQuery = admin
    .from('student_profiles')
    .select('user_id')
    .in('user_id', candidateIds)
    .eq('academic_year', academic_year)
    .eq('semester_term', semester_term);

  if (stream_name !== 'ALL') {
    profileQuery = profileQuery.eq('stream_name', stream_name);
  }

  const { data: matchingProfiles } = await profileQuery;
  const targetStudentIds = (matchingProfiles ?? []).map((p) => p.user_id);

  if (targetStudentIds.length === 0) {
    return NextResponse.json(
      {
        error: `No enrolled students currently in ${formatYearAndSemester(academic_year, semester_term)}${stream_name !== 'ALL' ? ` (${stream_name})` : ''}.`,
      },
      { status: 404 }
    );
  }

  const { error: updateCohortError } = await admin
    .from('student_profiles')
    .update({
      academic_year: nextTerm.academic_year,
      semester_term: nextTerm.semester_term,
    })
    .in('user_id', targetStudentIds);

  if (updateCohortError) {
    return NextResponse.json(
      { error: `Failed to promote cohort: ${updateCohortError.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    promotedCount: targetStudentIds.length,
    fromTerm: formatYearAndSemester(academic_year, semester_term),
    toTerm: formatYearAndSemester(
      nextTerm.academic_year,
      nextTerm.semester_term
    ),
  });
}
