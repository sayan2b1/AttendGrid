import { NextResponse } from 'next/server';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { hodTeacherRevokeSchema } from '@/lib/validation/classrooms';

/**
 * Toggles a teacher's authorization in the HoD's department to 'REVOKED' (blocking
 * new classroom creation) or restores it back to 'APPROVED'.
 */
export async function PATCH(request: Request) {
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

  const parsed = hodTeacherRevokeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid revoke payload.' },
      { status: 400 }
    );
  }

  const { department_id, teacher_id, status } = parsed.data;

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

  const { data: updated, error: updateError } = await auth.supabase
    .from('department_teachers')
    .update({
      status,
      updated_at: new Date().toISOString(),
    })
    .eq('department_id', department_id)
    .eq('teacher_id', teacher_id)
    .select('department_id, teacher_id, status')
    .maybeSingle();

  if (updateError) {
    return NextResponse.json(
      { error: `Failed to update teacher status: ${updateError.message}` },
      { status: 500 }
    );
  }

  if (!updated) {
    return NextResponse.json(
      { error: 'Teacher link not found in this department.' },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    status: updated.status,
  });
}
