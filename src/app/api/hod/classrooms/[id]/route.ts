import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/auth/apiAuth';

const uuidSchema = z.string().uuid('Invalid classroom ID.');

/**
 * Allows an HoD to permanently delete any classroom inside their department.
 */
export async function DELETE(
  _request: NextRequest,
  ctx: RouteContext<'/api/hod/classrooms/[id]'>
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

  const { data: classroom, error: classroomError } = await auth.supabase
    .from('classrooms')
    .select('id, department_id')
    .eq('id', parsedId.data)
    .maybeSingle();

  if (classroomError) {
    return NextResponse.json(
      { error: `Failed to verify classroom: ${classroomError.message}` },
      { status: 500 }
    );
  }

  if (!classroom) {
    return NextResponse.json(
      { error: 'Classroom not found in your department.' },
      { status: 404 }
    );
  }

  const { data: department, error: deptError } = await auth.supabase
    .from('departments')
    .select('id, hod_id')
    .eq('id', classroom.department_id)
    .maybeSingle();

  if (deptError || !department || department.hod_id !== auth.profile.id) {
    return NextResponse.json(
      { error: 'You do not have permission to delete this classroom.' },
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

  return NextResponse.json({
    ok: true,
    deletedId: classroom.id,
  });
}
