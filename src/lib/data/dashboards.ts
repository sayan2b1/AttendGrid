import {
  buildClassroomAttendanceMatrix,
  type ClassroomAttendanceMatrix,
} from '@/lib/data/attendanceMatrix';
import { hasSupabaseServiceRoleEnv } from '@/lib/supabase/env';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import type {
  AcademicYear,
  ClassScheduleRow,
  ClassroomRow,
  DepartmentRow,
  EnrollmentStatus,
  NotificationRow,
  SemesterTerm,
  StudentProfileRow,
  TeacherDepartmentStatus,
} from '@/types/database';

const DEVICE_RESET_TITLE_PREFIX = '[DEVICE_RESET_REQUEST]';

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export interface TeacherDeviceResetItem {
  student_id: string;
  full_name: string;
  email: string;
  phone: string;
  class_roll_no: string;
  requested_at: string;
}

async function fetchPendingDeviceResetsForClassrooms(
  supabase: ServerSupabase,
  classroomIds: string[]
): Promise<TeacherDeviceResetItem[]> {
  if (classroomIds.length === 0) {
    return [];
  }

  const { data: resetNotifs } = await supabase
    .from('notifications')
    .select('sender_id, created_at')
    .in('classroom_id', classroomIds)
    .like('title', `${DEVICE_RESET_TITLE_PREFIX}%`)
    .order('created_at', { ascending: false });

  if (!resetNotifs || resetNotifs.length === 0) {
    return [];
  }

  const earliestRequestMap = new Map<string, string>();
  for (const n of resetNotifs) {
    if (!earliestRequestMap.has(n.sender_id)) {
      earliestRequestMap.set(n.sender_id, n.created_at);
    }
  }

  const studentIds = Array.from(earliestRequestMap.keys());
  const [usersRes, profilesRes] = await Promise.all([
    supabase
      .from('users')
      .select('id, full_name, email, phone, webauthn_credential_id')
      .in('id', studentIds),
    supabase
      .from('student_profiles')
      .select('user_id, class_roll_no')
      .in('user_id', studentIds),
  ]);

  const rollMap = new Map(
    (profilesRes.data ?? []).map((p) => [p.user_id, p.class_roll_no])
  );

  const items: TeacherDeviceResetItem[] = [];
  for (const user of usersRes.data ?? []) {
    // Only show requests where passkey is still bound
    if (!user.webauthn_credential_id) {
      continue;
    }
    items.push({
      student_id: user.id,
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      class_roll_no: rollMap.get(user.id) ?? '—',
      requested_at: earliestRequestMap.get(user.id) ?? '',
    });
  }

  return items;
}

export interface HodTeacherSummary {
  department_id: string;
  teacher_id: string;
  status: TeacherDepartmentStatus;
  updated_at: string;
  full_name: string;
  email: string;
  phone: string;
  pendingClassrooms: ClassroomRow[];
  totalClassrooms: number;
}

export interface HodClassroomSummary extends ClassroomRow {
  teacher_name: string;
  teacher_email: string;
}

export interface HodDashboardData {
  department: DepartmentRow | null;
  teachers: HodTeacherSummary[];
  classrooms: HodClassroomSummary[];
  notifications: NotificationRow[];
}

export async function getHodDashboardData(
  supabase: ServerSupabase,
  hodId: string
): Promise<HodDashboardData> {
  const { data: department } = await supabase
    .from('departments')
    .select('*')
    .eq('hod_id', hodId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!department) {
    return {
      department: null,
      teachers: [],
      classrooms: [],
      notifications: [],
    };
  }

  const [linksRes, classroomsRes, notificationsRes] = await Promise.all([
    supabase
      .from('department_teachers')
      .select('department_id, teacher_id, status, updated_at')
      .eq('department_id', department.id)
      .order('updated_at', { ascending: false }),
    supabase
      .from('classrooms')
      .select('*')
      .eq('department_id', department.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('notifications')
      .select('*')
      .eq('department_id', department.id)
      .not('title', 'like', `${DEVICE_RESET_TITLE_PREFIX}%`)
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  const teacherLinks = linksRes.data ?? [];
  const classrooms = classroomsRes.data ?? [];
  const notifications = notificationsRes.data ?? [];

  const teacherIds = Array.from(
    new Set([
      ...teacherLinks.map((t) => t.teacher_id),
      ...classrooms.map((c) => c.teacher_id),
    ])
  );

  const usersRes =
    teacherIds.length > 0
      ? await supabase
          .from('users')
          .select('id, full_name, email, phone')
          .in('id', teacherIds)
      : { data: [] };

  const userMap = new Map((usersRes.data ?? []).map((u) => [u.id, u]));

  const teachers: HodTeacherSummary[] = teacherLinks.map((link) => {
    const teacherUser = userMap.get(link.teacher_id);
    const teacherClassrooms = classrooms.filter(
      (c) => c.teacher_id === link.teacher_id
    );
    return {
      department_id: link.department_id,
      teacher_id: link.teacher_id,
      status: link.status,
      updated_at: link.updated_at,
      full_name: teacherUser?.full_name ?? 'Faculty Member',
      email: teacherUser?.email ?? '',
      phone: teacherUser?.phone ?? '',
      pendingClassrooms: teacherClassrooms.filter((c) => !c.is_active),
      totalClassrooms: teacherClassrooms.length,
    };
  });

  const classroomSummaries: HodClassroomSummary[] = classrooms.map((c) => {
    const teacher = userMap.get(c.teacher_id);
    return {
      ...c,
      teacher_name: teacher?.full_name ?? 'Faculty Member',
      teacher_email: teacher?.email ?? '',
    };
  });

  return {
    department,
    teachers,
    classrooms: classroomSummaries,
    notifications,
  };
}

export interface TeacherClassroomCardData extends ClassroomRow {
  department: Pick<
    DepartmentRow,
    'id' | 'dept_code' | 'college_name' | 'university_name' | 'department_name'
  > | null;
  departmentTeacherStatus: TeacherDepartmentStatus | null;
  approvedCount: number;
  pendingCount: number;
}

export interface TeacherDashboardData {
  classrooms: TeacherClassroomCardData[];
  deviceResetRequests: TeacherDeviceResetItem[];
}

export async function getTeacherDashboardData(
  supabase: ServerSupabase,
  teacherId: string
): Promise<TeacherDashboardData> {
  const { data: classrooms } = await supabase
    .from('classrooms')
    .select('*')
    .eq('teacher_id', teacherId)
    .order('created_at', { ascending: false });

  if (!classrooms || classrooms.length === 0) {
    return { classrooms: [], deviceResetRequests: [] };
  }

  const deptIds = Array.from(new Set(classrooms.map((c) => c.department_id)));
  const classroomIds = classrooms.map((c) => c.id);

  const [deptsRes, linksRes, enrollmentsRes, deviceResetRequests] =
    await Promise.all([
      supabase
        .from('departments')
        .select('id, dept_code, college_name, university_name, department_name')
        .in('id', deptIds),
      supabase
        .from('department_teachers')
        .select('department_id, status')
        .eq('teacher_id', teacherId)
        .in('department_id', deptIds),
      supabase
        .from('classroom_enrollments')
        .select('classroom_id, status')
        .in('classroom_id', classroomIds),
      fetchPendingDeviceResetsForClassrooms(supabase, classroomIds),
    ]);

  const deptMap = new Map((deptsRes.data ?? []).map((d) => [d.id, d]));
  const linkMap = new Map(
    (linksRes.data ?? []).map((l) => [l.department_id, l.status])
  );

  const countsMap = new Map<string, { approved: number; pending: number }>();
  for (const row of enrollmentsRes.data ?? []) {
    const counts = countsMap.get(row.classroom_id) ?? {
      approved: 0,
      pending: 0,
    };
    if (row.status === 'APPROVED') {
      counts.approved += 1;
    } else if (row.status === 'PENDING') {
      counts.pending += 1;
    }
    countsMap.set(row.classroom_id, counts);
  }

  return {
    classrooms: classrooms.map((c) => ({
      ...c,
      department: deptMap.get(c.department_id) ?? null,
      departmentTeacherStatus: linkMap.get(c.department_id) ?? null,
      approvedCount: countsMap.get(c.id)?.approved ?? 0,
      pendingCount: countsMap.get(c.id)?.pending ?? 0,
    })),
    deviceResetRequests,
  };
}

export interface TeacherEnrollmentItem {
  classroom_id: string;
  student_id: string;
  status: EnrollmentStatus;
  requested_at: string;
  full_name: string;
  email: string;
  phone: string;
  student_profile: StudentProfileRow | null;
}

export interface TeacherClassroomDetailData {
  classroom: ClassroomRow;
  department: Pick<
    DepartmentRow,
    'id' | 'dept_code' | 'college_name' | 'university_name' | 'department_name'
  > | null;
  enrollments: TeacherEnrollmentItem[];
  matrix: ClassroomAttendanceMatrix;
  schedules: ClassScheduleRow[];
  announcements: NotificationRow[];
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getTeacherClassroomDetailData(
  supabase: ServerSupabase,
  teacherId: string,
  classroomId: string
): Promise<TeacherClassroomDetailData | null> {
  if (!UUID_REGEX.test(classroomId)) {
    return null;
  }

  const { data: classroom } = await supabase
    .from('classrooms')
    .select('*')
    .eq('id', classroomId)
    .eq('teacher_id', teacherId)
    .maybeSingle();

  if (!classroom) {
    return null;
  }

  const todayIso = new Date().toISOString().slice(0, 10);

  const [deptRes, enrollmentsRes, matrixRes, schedulesRes, announcementsRes] =
    await Promise.all([
      supabase
        .from('departments')
        .select('id, dept_code, college_name, university_name, department_name')
        .eq('id', classroom.department_id)
        .maybeSingle(),
      supabase
        .from('classroom_enrollments')
        .select('classroom_id, student_id, status, requested_at')
        .eq('classroom_id', classroom.id)
        .order('requested_at', { ascending: true }),
      buildClassroomAttendanceMatrix(supabase, classroom.id, {
        includePhone: true,
      }),
      supabase
        .from('class_schedules')
        .select('*')
        .eq('classroom_id', classroom.id)
        .gte('scheduled_date', todayIso)
        .order('scheduled_date', { ascending: true })
        .order('start_time', { ascending: true }),
      supabase
        .from('notifications')
        .select('*')
        .eq('classroom_id', classroom.id)
        .eq('target_scope', 'CLASSROOM')
        .not('title', 'like', `${DEVICE_RESET_TITLE_PREFIX}%`)
        .order('created_at', { ascending: false })
        .limit(15),
    ]);

  const enrollments = enrollmentsRes.data ?? [];
  const studentIds = enrollments.map((e) => e.student_id);

  const [usersRes, profilesRes] =
    studentIds.length > 0
      ? await Promise.all([
          supabase
            .from('users')
            .select('id, full_name, email, phone')
            .in('id', studentIds),
          supabase
            .from('student_profiles')
            .select('*')
            .in('user_id', studentIds),
        ])
      : [{ data: [] }, { data: [] }];

  const userMap = new Map((usersRes.data ?? []).map((u) => [u.id, u]));
  const profileMap = new Map(
    (profilesRes.data ?? []).map((p) => [p.user_id, p])
  );

  return {
    classroom,
    department: deptRes.data ?? null,
    enrollments: enrollments.map((enrollment) => {
      const user = userMap.get(enrollment.student_id);
      return {
        ...enrollment,
        full_name: user?.full_name ?? 'Student',
        email: user?.email ?? '',
        phone: user?.phone ?? '',
        student_profile: profileMap.get(enrollment.student_id) ?? null,
      };
    }),
    matrix: matrixRes ?? {
      classroom_id: classroom.id,
      subject_code: classroom.subject_code,
      subject_name: classroom.subject_name,
      min_attendance_pct: Number(classroom.min_attendance_pct),
      sessions: [],
      rows: [],
    },
    schedules: schedulesRes.data ?? [],
    announcements: announcementsRes.data ?? [],
  };
}

export interface StudentClassroomCardData {
  id: string;
  classroom_code: string;
  subject_code: string;
  subject_name: string;
  stream_name: string;
  academic_year: AcademicYear;
  semester_term: SemesterTerm;
  enrollmentStatus: EnrollmentStatus;
  requestedAt: string;
  teacherName: string;
  collegeName: string;
  departmentName: string;
}

export interface StudentUpcomingClassItem {
  id: string;
  classroom_id: string;
  subject_code: string;
  subject_name: string;
  scheduled_date: string;
  start_time: string;
  end_time: string | null;
  topic: string | null;
}

export interface StudentDashboardData {
  studentProfile: StudentProfileRow | null;
  classrooms: StudentClassroomCardData[];
  upcomingClasses: StudentUpcomingClassItem[];
  notifications: NotificationRow[];
  hasPendingDeviceReset: boolean;
}

export async function getStudentDashboardData(
  supabase: ServerSupabase,
  studentId: string
): Promise<StudentDashboardData> {
  const [profileRes, enrollmentsRes, notificationsRes, resetPendingRes] =
    await Promise.all([
      supabase
        .from('student_profiles')
        .select('*')
        .eq('user_id', studentId)
        .maybeSingle(),
      supabase
        .from('classroom_enrollments')
        .select('classroom_id, status, requested_at')
        .eq('student_id', studentId)
        .order('requested_at', { ascending: false }),
      supabase
        .from('notifications')
        .select('*')
        .not('title', 'like', `${DEVICE_RESET_TITLE_PREFIX}%`)
        .order('created_at', { ascending: false })
        .limit(20),
      supabase
        .from('notifications')
        .select('id')
        .eq('sender_id', studentId)
        .like('title', `${DEVICE_RESET_TITLE_PREFIX}%`)
        .limit(1),
    ]);

  const hasPendingDeviceReset = (resetPendingRes.data?.length ?? 0) > 0;

  const enrollments = enrollmentsRes.data ?? [];
  if (enrollments.length === 0) {
    return {
      studentProfile: profileRes.data ?? null,
      classrooms: [],
      upcomingClasses: [],
      notifications: notificationsRes.data ?? [],
      hasPendingDeviceReset,
    };
  }

  const classroomIds = enrollments.map((e) => e.classroom_id);
  const approvedClassroomIds = enrollments
    .filter((e) => e.status === 'APPROVED')
    .map((e) => e.classroom_id);
  const todayIso = new Date().toISOString().slice(0, 10);

  const [{ data: classrooms }, { data: schedules }] = await Promise.all([
    supabase
      .from('classrooms')
      .select(
        'id, classroom_code, department_id, teacher_id, stream_name, academic_year, semester_term, subject_code, subject_name'
      )
      .in('id', classroomIds),
    approvedClassroomIds.length > 0
      ? supabase
          .from('class_schedules')
          .select('*')
          .in('classroom_id', approvedClassroomIds)
          .gte('scheduled_date', todayIso)
          .order('scheduled_date', { ascending: true })
          .order('start_time', { ascending: true })
          .limit(20)
      : Promise.resolve({ data: [] }),
  ]);

  const classroomList = classrooms ?? [];
  const deptIds = Array.from(new Set(classroomList.map((c) => c.department_id)));
  const teacherIds = Array.from(new Set(classroomList.map((c) => c.teacher_id)));

  // Use admin client (when available) solely to resolve college/department/teacher labels
  // for classrooms the student already has an enrollment row in (including PENDING ones).
  const lookupClient = hasSupabaseServiceRoleEnv()
    ? createAdminClient()
    : supabase;

  const [deptsRes, teachersRes] = await Promise.all([
    deptIds.length > 0
      ? lookupClient
          .from('departments')
          .select('id, college_name, department_name')
          .in('id', deptIds)
      : Promise.resolve({ data: [] }),
    teacherIds.length > 0
      ? lookupClient
          .from('users')
          .select('id, full_name')
          .in('id', teacherIds)
      : Promise.resolve({ data: [] }),
  ]);

  const classroomMap = new Map(classroomList.map((c) => [c.id, c]));
  const deptMap = new Map((deptsRes.data ?? []).map((d) => [d.id, d]));
  const teacherMap = new Map((teachersRes.data ?? []).map((t) => [t.id, t]));

  const cards: StudentClassroomCardData[] = [];
  for (const enrollment of enrollments) {
    const classroom = classroomMap.get(enrollment.classroom_id);
    if (!classroom) {
      continue;
    }
    const dept = deptMap.get(classroom.department_id);
    const teacher = teacherMap.get(classroom.teacher_id);

    cards.push({
      id: classroom.id,
      classroom_code: classroom.classroom_code,
      subject_code: classroom.subject_code,
      subject_name: classroom.subject_name,
      stream_name: classroom.stream_name,
      academic_year: classroom.academic_year,
      semester_term: classroom.semester_term,
      enrollmentStatus: enrollment.status,
      requestedAt: enrollment.requested_at,
      teacherName: teacher?.full_name ?? 'Faculty',
      collegeName: dept?.college_name ?? profileRes.data?.college_name ?? '',
      departmentName:
        dept?.department_name ?? profileRes.data?.department_name ?? '',
    });
  }

  const upcomingClasses: StudentUpcomingClassItem[] = (schedules ?? []).map(
    (s) => {
      const classroom = classroomMap.get(s.classroom_id);
      return {
        id: s.id,
        classroom_id: s.classroom_id,
        subject_code: classroom?.subject_code ?? '',
        subject_name: classroom?.subject_name ?? 'Classroom',
        scheduled_date: s.scheduled_date,
        start_time: s.start_time,
        end_time: s.end_time,
        topic: s.topic,
      };
    }
  );

  return {
    studentProfile: profileRes.data ?? null,
    classrooms: cards,
    upcomingClasses,
    notifications: notificationsRes.data ?? [],
    hasPendingDeviceReset,
  };
}

export interface StudentClassroomDetailData {
  classroom: {
    id: string;
    classroom_code: string;
    subject_code: string;
    subject_name: string;
    stream_name: string;
    academic_year: AcademicYear;
    semester_term: SemesterTerm;
    teacherName: string;
    collegeName: string;
    departmentName: string;
  };
  matrix: ClassroomAttendanceMatrix;
}

/**
 * Loads the read-only classmate attendance matrix for an approved student's classroom.
 */
export async function getStudentClassroomMatrixData(
  supabase: ServerSupabase,
  studentId: string,
  classroomId: string
): Promise<StudentClassroomDetailData | null> {
  if (!UUID_REGEX.test(classroomId)) {
    return null;
  }

  const { data: enrollment } = await supabase
    .from('classroom_enrollments')
    .select('status')
    .eq('classroom_id', classroomId)
    .eq('student_id', studentId)
    .maybeSingle();

  if (!enrollment || enrollment.status !== 'APPROVED') {
    return null;
  }

  const { data: classroom } = await supabase
    .from('classrooms')
    .select('*')
    .eq('id', classroomId)
    .maybeSingle();

  if (!classroom) {
    return null;
  }

  const reader = hasSupabaseServiceRoleEnv() ? createAdminClient() : supabase;

  const [deptRes, teacherRes, matrix] = await Promise.all([
    reader
      .from('departments')
      .select('college_name, department_name')
      .eq('id', classroom.department_id)
      .maybeSingle(),
    reader
      .from('users')
      .select('full_name')
      .eq('id', classroom.teacher_id)
      .maybeSingle(),
    buildClassroomAttendanceMatrix(reader, classroomId, {
      includePhone: false,
    }),
  ]);

  if (!matrix) {
    return null;
  }

  return {
    classroom: {
      id: classroom.id,
      classroom_code: classroom.classroom_code,
      subject_code: classroom.subject_code,
      subject_name: classroom.subject_name,
      stream_name: classroom.stream_name,
      academic_year: classroom.academic_year,
      semester_term: classroom.semester_term,
      teacherName: teacherRes.data?.full_name ?? 'Faculty',
      collegeName: deptRes.data?.college_name ?? '',
      departmentName: deptRes.data?.department_name ?? '',
    },
    matrix,
  };
}
