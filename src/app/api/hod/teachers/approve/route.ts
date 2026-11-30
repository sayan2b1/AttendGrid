import { NextResponse } from 'next/server';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { hodTeacherApproveSchema } from '@/lib/validation/classrooms';

/**
 * Approves or rejects a first-time teacher's request in the HoD's department.
 * Approving updates `department_teachers.status = 'APPROVED'` and activates
 * their pending classrooms (`is_active = true`).
 */
export async function POST(request: Request) {
  const auth = await requireApiUser(['HOD']);
  if (!auth.ok) {
    return auth.response;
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

  const parsed = hodTeacherApproveSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid approval payload.' },
      { status: 400 }
    );
  }

  const { department_id, teacher_id, action } = parsed.data;

  const { data: department, error: deptError } = await auth.supabase
    .from('departments')
    .select('id, hod_id')
    .eq('id', department_id)
    .maybeSingle();

  if (deptError) {
    return NextResponse.json(
      { error: `Failed to verify department: ${deptError.message}` },
      { status: 500 }
    );
  }

  if (!department || department.hod_id !== auth.profile.id) {
    return NextResponse.json(
      { error: 'You do not govern this department.' },
      { status: 403 }
    );
  }

  const { data: existingLink, error: linkError } = await auth.supabase
    .from('department_teachers')
    .select('department_id, teacher_id, status')
    .eq('department_id', department_id)
    .eq('teacher_id', teacher_id)
    .maybeSingle();

  if (linkError) {
    return NextResponse.json(
      { error: `Failed to load teacher request: ${linkError.message}` },
      { status: 500 }
    );
  }

  if (!existingLink) {
    return NextResponse.json(
      { error: 'Teacher request not found in this department.' },
      { status: 404 }
    );
  }

  const nextStatus = action === 'APPROVE' ? 'APPROVED' : 'REVOKED';

  const { error: updateLinkError } = await auth.supabase
    .from('department_teachers')
    .update({
      status: nextStatus,
      updated_at: new Date().toISOString(),
    })
    .eq('department_id', department_id)
    .eq('teacher_id', teacher_id);

  if (updateLinkError) {
    return NextResponse.json(
      { error: `Failed to update teacher status: ${updateLinkError.message}` },
      { status: 500 }
    );
  }

  if (action === 'APPROVE') {
    const { data: activatedClassrooms, error: activateError } = await auth.supabase
      .from('classrooms')
      .update({ is_active: true })
      .eq('department_id', department_id)
      .eq('teacher_id', teacher_id)
      .eq('is_active', false)
      .select('id');

    if (activateError) {
      return NextResponse.json(
        {
          error: `Teacher approved, but failed to activate pending classrooms: ${activateError.message}`,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      status: 'APPROVED',
      activatedClassroomIds: (activatedClassrooms ?? []).map((c) => c.id),
    });
  }

  // On rejection, remove unapproved inactive classrooms from that teacher in this department.
  const { error: cleanupError } = await auth.supabase
    .from('classrooms')
    .delete()
    .eq('department_id', department_id)
    .eq('teacher_id', teacher_id)
    .eq('is_active', false);

  if (cleanupError) {
    return NextResponse.json(
      {
        error: `Teacher request rejected, but failed to clean up pending classrooms: ${cleanupError.message}`,
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    status: 'REVOKED',
  });
}
