import { NextResponse } from 'next/server';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { createScheduleSchema } from '@/lib/validation/dashboard';

/**
 * Lists upcoming class schedules across the caller's classrooms.
 */
export async function GET(request: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) {
    return auth.response;
  }

  const { searchParams } = new URL(request.url);
  const classroomId = searchParams.get('classroom_id');

  const todayIso = new Date().toISOString().slice(0, 10);

  let query = auth.supabase
    .from('class_schedules')
    .select(
      'id, classroom_id, scheduled_date, start_time, end_time, topic, created_at'
    )
    .gte('scheduled_date', todayIso)
    .order('scheduled_date', { ascending: true })
    .order('start_time', { ascending: true });

  if (classroomId) {
    query = query.eq('classroom_id', classroomId);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json(
      { error: `Failed to load class schedules: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ schedules: data ?? [] });
}

/**
 * Creates a class schedule entry for a Teacher's active classroom and
 * pushes a classroom notification to all enrolled students.
 */
export async function POST(request: Request) {
  const auth = await requireApiUser(['TEACHER']);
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

  const parsed = createScheduleSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid schedule input.' },
      { status: 400 }
    );
  }

  const { classroom_id, scheduled_date, start_time, end_time, topic } =
    parsed.data;

  const { data: classroom } = await auth.supabase
    .from('classrooms')
    .select('id, teacher_id, department_id, subject_code, subject_name, is_active')
    .eq('id', classroom_id)
    .maybeSingle();

  if (!classroom || classroom.teacher_id !== auth.profile.id) {
    return NextResponse.json(
      { error: 'Classroom not found or you are not its teacher.' },
      { status: 403 }
    );
  }

  if (!classroom.is_active) {
    return NextResponse.json(
      { error: 'Classroom must be approved by HoD before scheduling classes.' },
      { status: 403 }
    );
  }

  const cleanEndTime = end_time?.trim() ? end_time.trim() : null;
  const cleanTopic = topic?.trim() ? topic.trim() : null;

  const { data: schedule, error: insertError } = await auth.supabase
    .from('class_schedules')
    .insert({
      classroom_id: classroom.id,
      scheduled_date,
      start_time,
      end_time: cleanEndTime,
      topic: cleanTopic,
    })
    .select('*')
    .single();

  if (insertError || !schedule) {
    return NextResponse.json(
      {
        error: `Failed to create class schedule: ${insertError?.message ?? 'Unknown error'}`,
      },
      { status: 500 }
    );
  }

  const timeRange = cleanEndTime
    ? `${start_time.slice(0, 5)} – ${cleanEndTime.slice(0, 5)}`
    : start_time.slice(0, 5);

  await auth.supabase.from('notifications').insert({
    sender_id: auth.profile.id,
    target_scope: 'CLASSROOM',
    department_id: classroom.department_id,
    classroom_id: classroom.id,
    title: `Scheduled Class: ${classroom.subject_code} (${scheduled_date})`,
    message: `${classroom.subject_name} is scheduled on ${scheduled_date} at ${timeRange}${cleanTopic ? ` — Topic: ${cleanTopic}` : ''}.`,
  });

  return NextResponse.json({ ok: true, schedule }, { status: 201 });
}
