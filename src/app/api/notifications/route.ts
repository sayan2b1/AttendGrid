import { NextResponse } from 'next/server';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { createNotificationSchema } from '@/lib/validation/dashboard';

const DEVICE_RESET_TITLE_PREFIX = '[DEVICE_RESET_REQUEST]';

/**
 * Returns chronological notifications visible to the authenticated user via RLS,
 * excluding internal `[DEVICE_RESET_REQUEST]` routing records from general feeds.
 */
export async function GET() {
  const auth = await requireApiUser();
  if (!auth.ok) {
    return auth.response;
  }

  const { data, error } = await auth.supabase
    .from('notifications')
    .select('*')
    .not('title', 'like', `${DEVICE_RESET_TITLE_PREFIX}%`)
    .order('created_at', { ascending: false })
    .limit(40);

  if (error) {
    return NextResponse.json(
      { error: `Failed to load notifications: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ notifications: data ?? [] });
}

/**
 * Publishes scoped announcements:
 * - HoD: DEPARTMENT, STREAM, or CLASSROOM within their governed department.
 * - Teacher: CLASSROOM for classrooms they teach.
 */
export async function POST(request: Request) {
  const auth = await requireApiUser(['HOD', 'TEACHER']);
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

  const parsed = createNotificationSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid notification input.' },
      { status: 400 }
    );
  }

  const data = parsed.data;

  if (auth.profile.role === 'TEACHER') {
    if (data.target_scope !== 'CLASSROOM' || !data.classroom_id) {
      return NextResponse.json(
        { error: 'Teachers can only send CLASSROOM-scoped announcements.' },
        { status: 403 }
      );
    }

    const { data: classroom } = await auth.supabase
      .from('classrooms')
      .select('id, teacher_id, department_id')
      .eq('id', data.classroom_id)
      .maybeSingle();

    if (!classroom || classroom.teacher_id !== auth.profile.id) {
      return NextResponse.json(
        { error: 'Classroom not found or you are not its teacher.' },
        { status: 403 }
      );
    }

    const { data: created, error } = await auth.supabase
      .from('notifications')
      .insert({
        sender_id: auth.profile.id,
        target_scope: 'CLASSROOM',
        department_id: classroom.department_id,
        classroom_id: classroom.id,
        title: data.title,
        message: data.message,
      })
      .select('*')
      .single();

    if (error || !created) {
      return NextResponse.json(
        { error: `Failed to post announcement: ${error?.message ?? 'Unknown'}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, notification: created }, { status: 201 });
  }

  // HoD broadcast
  if (data.target_scope === 'CLASSROOM' && data.classroom_id) {
    const { data: classroom } = await auth.supabase
      .from('classrooms')
      .select('id, department_id')
      .eq('id', data.classroom_id)
      .maybeSingle();

    if (!classroom) {
      return NextResponse.json(
        { error: 'Classroom not found.' },
        { status: 404 }
      );
    }

    const { data: dept } = await auth.supabase
      .from('departments')
      .select('id, hod_id')
      .eq('id', classroom.department_id)
      .maybeSingle();

    if (!dept || dept.hod_id !== auth.profile.id) {
      return NextResponse.json(
        { error: 'You do not govern this classroom.' },
        { status: 403 }
      );
    }

    const { data: created, error } = await auth.supabase
      .from('notifications')
      .insert({
        sender_id: auth.profile.id,
        target_scope: 'CLASSROOM',
        department_id: dept.id,
        classroom_id: classroom.id,
        title: data.title,
        message: data.message,
      })
      .select('*')
      .single();

    if (error || !created) {
      return NextResponse.json(
        { error: `Failed to broadcast notification: ${error?.message ?? 'Unknown'}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, notification: created }, { status: 201 });
  }

  const { data: dept } = await auth.supabase
    .from('departments')
    .select('id, hod_id')
    .eq('id', data.department_id!)
    .maybeSingle();

  if (!dept || dept.hod_id !== auth.profile.id) {
    return NextResponse.json(
      { error: 'You do not govern this department.' },
      { status: 403 }
    );
  }

  const { data: created, error } = await auth.supabase
    .from('notifications')
    .insert({
      sender_id: auth.profile.id,
      target_scope: data.target_scope,
      department_id: dept.id,
      stream_name:
        data.target_scope === 'STREAM' ? (data.stream_name?.trim() ?? null) : null,
      classroom_id: null,
      title: data.title,
      message: data.message,
    })
    .select('*')
    .single();

  if (error || !created) {
    return NextResponse.json(
      { error: `Failed to broadcast notification: ${error?.message ?? 'Unknown'}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, notification: created }, { status: 201 });
}
