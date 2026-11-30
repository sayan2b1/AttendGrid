import type { SupabaseClient } from '@supabase/supabase-js';
import type { AttendanceStatusBit, Database } from '@/types/database';

export interface MatrixSessionColumn {
  id: string;
  session_date: string;
  start_time: string;
  status: 'LIVE' | 'COMPLETED';
  label: string;
}

export interface MatrixStudentRow {
  student_id: string;
  class_roll_no: string;
  full_name: string;
  phone?: string;
  records: Record<string, AttendanceStatusBit | null>;
  totalPresent: number;
  totalRecordedSessions: number;
  attendancePct: number | null;
}

export interface ClassroomAttendanceMatrix {
  classroom_id: string;
  subject_code: string;
  subject_name: string;
  min_attendance_pct: number;
  sessions: MatrixSessionColumn[];
  rows: MatrixStudentRow[];
}

function formatSessionHeaderLabel(
  sessionDate: string,
  startTime: string
): string {
  const parts = sessionDate.split('-');
  const dateLabel =
    parts.length === 3 ? `${parts[2]}/${parts[1]}` : sessionDate;
  const timeShort = startTime.slice(0, 5);
  return `${dateLabel} ${timeShort}`;
}

function compareRollNumbers(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Builds the normalized spreadsheet attendance matrix for a classroom.
 * Pass `includePhone: true` only for Teacher views; keep `false` for Student
 * peer-view and HoD read-only views to protect student phone privacy.
 */
export async function buildClassroomAttendanceMatrix(
  client: SupabaseClient<Database>,
  classroomId: string,
  options?: {
    includePhone?: boolean;
    filterStudentId?: string;
  }
): Promise<ClassroomAttendanceMatrix | null> {
  const includePhone = options?.includePhone ?? false;
  const filterStudentId = options?.filterStudentId;

  const { data: classroom } = await client
    .from('classrooms')
    .select('id, subject_code, subject_name, min_attendance_pct')
    .eq('id', classroomId)
    .maybeSingle();

  if (!classroom) {
    return null;
  }

  let enrollmentQuery = client
    .from('classroom_enrollments')
    .select('student_id')
    .eq('classroom_id', classroomId)
    .eq('status', 'APPROVED');

  if (filterStudentId) {
    enrollmentQuery = enrollmentQuery.eq('student_id', filterStudentId);
  }

  const [enrollmentsRes, sessionsRes] = await Promise.all([
    enrollmentQuery,
    client
      .from('class_sessions')
      .select('id, session_date, start_time, status, created_at')
      .eq('classroom_id', classroomId)
      .order('session_date', { ascending: true })
      .order('start_time', { ascending: true }),
  ]);

  const studentIds = (enrollmentsRes.data ?? []).map((e) => e.student_id);
  const sessionsRaw = sessionsRes.data ?? [];
  const sessionIds = sessionsRaw.map((s) => s.id);

  const [usersRes, profilesRes, recordsRes] = await Promise.all([
    studentIds.length > 0
      ? client
          .from('users')
          .select('id, full_name, phone')
          .in('id', studentIds)
      : Promise.resolve({ data: [] }),
    studentIds.length > 0
      ? client
          .from('student_profiles')
          .select('user_id, class_roll_no')
          .in('user_id', studentIds)
      : Promise.resolve({ data: [] }),
    sessionIds.length > 0 && studentIds.length > 0
      ? client
          .from('attendance_records')
          .select('session_id, student_id, status')
          .in('session_id', sessionIds)
          .in('student_id', studentIds)
      : Promise.resolve({ data: [] }),
  ]);

  const userMap = new Map((usersRes.data ?? []).map((u) => [u.id, u]));
  const profileMap = new Map(
    (profilesRes.data ?? []).map((p) => [p.user_id, p.class_roll_no])
  );

  const recordMap = new Map<string, AttendanceStatusBit>();
  for (const rec of recordsRes.data ?? []) {
    recordMap.set(`${rec.student_id}:${rec.session_id}`, rec.status);
  }

  const sessions: MatrixSessionColumn[] = sessionsRaw.map((s) => ({
    id: s.id,
    session_date: s.session_date,
    start_time: s.start_time,
    status: s.status,
    label: formatSessionHeaderLabel(s.session_date, s.start_time),
  }));

  const rows: MatrixStudentRow[] = studentIds
    .map((studentId) => {
      const user = userMap.get(studentId);
      const rollNo = profileMap.get(studentId) ?? '—';

      const records: Record<string, AttendanceStatusBit | null> = {};
      let totalPresent = 0;
      let totalRecordedSessions = 0;

      for (const session of sessions) {
        const recorded = recordMap.get(`${studentId}:${session.id}`);
        if (recorded === 1 || recorded === 0) {
          records[session.id] = recorded;
          totalRecordedSessions += 1;
          if (recorded === 1) {
            totalPresent += 1;
          }
        } else if (session.status === 'COMPLETED') {
          records[session.id] = 0;
          totalRecordedSessions += 1;
        } else {
          records[session.id] = null;
        }
      }

      const attendancePct =
        totalRecordedSessions > 0
          ? Number(((totalPresent / totalRecordedSessions) * 100).toFixed(2))
          : null;

      return {
        student_id: studentId,
        class_roll_no: rollNo,
        full_name: user?.full_name ?? 'Student',
        ...(includePhone ? { phone: user?.phone ?? '' } : {}),
        records,
        totalPresent,
        totalRecordedSessions,
        attendancePct,
      };
    })
    .sort((a, b) => compareRollNumbers(a.class_roll_no, b.class_roll_no));

  return {
    classroom_id: classroom.id,
    subject_code: classroom.subject_code,
    subject_name: classroom.subject_name,
    min_attendance_pct: Number(classroom.min_attendance_pct),
    sessions,
    rows,
  };
}
