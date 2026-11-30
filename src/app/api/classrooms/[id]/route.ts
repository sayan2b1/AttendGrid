import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { buildClassroomAttendanceMatrix } from '@/lib/data/attendanceMatrix';
import { hasSupabaseServiceRoleEnv } from '@/lib/supabase/env';
import { createAdminClient } from '@/lib/supabase/server';
import { updateClassroomThresholdSchema } from '@/lib/validation/dashboard';

const uuidSchema = z.string().uuid('Invalid classroom ID.');

/**
 * Returns classroom details and the corresponding Excel-style attendance matrix
 * for authorized Teachers, HoDs, or Approved Students.
 */
export async function GET(
  _request: NextRequest,
  ctx: RouteContext<'/api/classrooms/[id]'>
) {
  const auth = await requireApiUser();
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await ctx.params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: 'Invalid classroom ID format.' },
      { status: 400 }
    );
  }

  const classroomId = parsedId.data;
  const { supabase, profile } = auth;

  const { data: classroom } = await supabase
    .from('classrooms')
    .select('*')
    .eq('id', classroomId)
    .maybeSingle();

  if (!classroom) {
    return NextResponse.json(
      { error: 'Classroom not found or access denied.' },
      { status: 404 }
    );
  }

  if (profile.role === 'TEACHER' && classroom.teacher_id !== profile.id) {
    return NextResponse.json({ error: 'Access denied.' }, { status: 403 });
  }

  if (profile.role === 'STUDENT') {
    const { data: enrollment } = await supabase
      .from('classroom_enrollments')
      .select('status')
      .eq('classroom_id', classroomId)
      .eq('student_id', profile.id)
      .maybeSingle();

    if (!enrollment || enrollment.status !== 'APPROVED') {
      return NextResponse.json(
        { error: 'You are not an approved student in this classroom.' },
        { status: 403 }
      );
    }

    const reader = hasSupabaseServiceRoleEnv() ? createAdminClient() : supabase;
    const matrix = await buildClassroomAttendanceMatrix(reader, classroomId, {
      includePhone: false,
    });
    return NextResponse.json({ classroom, matrix });
  }

  const matrix = await buildClassroomAttendanceMatrix(supabase, classroomId, {
    includePhone: profile.role === 'TEACHER',
  });

  return NextResponse.json({ classroom, matrix });
}

/**
 * Updates `min_attendance_pct` threshold on a classroom owned by the Teacher.
 */
export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<'/api/classrooms/[id]'>
) {
  const auth = await requireApiUser(['TEACHER']);
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await ctx.params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: 'Invalid classroom ID format.' },
      { status: 400 }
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

  const parsed = updateClassroomThresholdSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          'Invalid minimum attendance percentage.',
      },
      { status: 400 }
    );
  }

  const roundedThreshold = Number(parsed.data.min_attendance_pct.toFixed(2));

  const { data: updated, error } = await auth.supabase
    .from('classrooms')
    .update({ min_attendance_pct: roundedThreshold })
    .eq('id', parsedId.data)
    .eq('teacher_id', auth.profile.id)
    .select('id, min_attendance_pct')
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to update threshold: ${error.message}` },
      { status: 500 }
    );
  }

  if (!updated) {
    return NextResponse.json(
      { error: 'Classroom not found or you are not its teacher.' },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    classroom_id: updated.id,
    min_attendance_pct: Number(updated.min_attendance_pct),
  });
}

/**
 * Deletes a classroom within the HoD's governed department.
 */
export async function DELETE(
  _request: NextRequest,
  ctx: RouteContext<'/api/classrooms/[id]'>
) {
  const auth = await requireApiUser(['HOD']);
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await ctx.params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: 'Invalid classroom ID format.' },
      { status: 400 }
    );
  }

  const { data: classroom } = await auth.supabase
    .from('classrooms')
    .select('id, department_id')
    .eq('id', parsedId.data)
    .maybeSingle();

  if (!classroom) {
    return NextResponse.json(
      { error: 'Classroom not found in your department.' },
      { status: 404 }
    );
  }

  const { data: department } = await auth.supabase
    .from('departments')
    .select('id, hod_id')
    .eq('id', classroom.department_id)
    .maybeSingle();

  if (!department || department.hod_id !== auth.profile.id) {
    return NextResponse.json(
      { error: 'You do not govern this classroom.' },
      { status: 403 }
    );
  }

  const { error: deleteError } = await auth.supabase
    .from('classrooms')
    .delete()
    .eq('id', classroom.id);

  if (deleteError) {
    return NextResponse.json(
      { error: `Failed to delete classroom: ${deleteError.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, deletedId: classroom.id });
}
