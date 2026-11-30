import {
  buildClassroomAttendanceMatrix,
  type ClassroomAttendanceMatrix,
} from '@/lib/data/attendanceMatrix';
import type { createClient } from '@/lib/supabase/server';
import type { AcademicYear, SemesterTerm } from '@/types/database';

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export interface HodExplorerFilters {
  stream?: string;
  student_id?: string;
  year?: string;
  semester?: string;
  classroom_id?: string;
}

export interface HodExplorerStudentOption {
  id: string;
  full_name: string;
  class_roll_no: string;
}

export interface HodExplorerSubjectOption {
  id: string;
  classroom_code: string;
  subject_code: string;
  subject_name: string;
  stream_name: string;
  academic_year: AcademicYear;
  semester_term: SemesterTerm;
}

export interface HodExplorerResponse {
  options: {
    streams: string[];
    students: HodExplorerStudentOption[];
    years: AcademicYear[];
    semesters: SemesterTerm[];
    subjects: HodExplorerSubjectOption[];
  };
  selected: {
    stream: string;
    student_id: string;
    year: string;
    semester: string;
    classroom_id: string;
  };
  matrix: ClassroomAttendanceMatrix | null;
}

/**
 * Executes the strict HoD cascading drill-down query:
 * Stream -> Student Name (or All) -> Year -> Semester -> Subject.
 */
export async function queryHodExplorer(
  supabase: ServerSupabase,
  hodId: string,
  filters: HodExplorerFilters = {}
): Promise<HodExplorerResponse> {
  const emptyResult: HodExplorerResponse = {
    options: {
      streams: [],
      students: [],
      years: [],
      semesters: [],
      subjects: [],
    },
    selected: {
      stream: 'ALL',
      student_id: 'ALL',
      year: 'ALL',
      semester: 'ALL',
      classroom_id: '',
    },
    matrix: null,
  };

  const { data: department } = await supabase
    .from('departments')
    .select('id')
    .eq('hod_id', hodId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!department) {
    return emptyResult;
  }

  const { data: allClassrooms } = await supabase
    .from('classrooms')
    .select(
      'id, classroom_code, stream_name, academic_year, semester_term, subject_code, subject_name'
    )
    .eq('department_id', department.id)
    .order('academic_year', { ascending: true })
    .order('semester_term', { ascending: true })
    .order('subject_code', { ascending: true });

  const classrooms = allClassrooms ?? [];
  if (classrooms.length === 0) {
    return emptyResult;
  }

  // 1. Stream options
  const streams = Array.from(
    new Set(classrooms.map((c) => c.stream_name))
  ).sort((a, b) => a.localeCompare(b));

  const selectedStream =
    filters.stream && streams.includes(filters.stream)
      ? filters.stream
      : 'ALL';

  const streamClassrooms =
    selectedStream === 'ALL'
      ? classrooms
      : classrooms.filter((c) => c.stream_name === selectedStream);

  // 2. Student options within the selected Stream
  const streamClassroomIds = streamClassrooms.map((c) => c.id);
  const { data: enrollments } =
    streamClassroomIds.length > 0
      ? await supabase
          .from('classroom_enrollments')
          .select('classroom_id, student_id')
          .in('classroom_id', streamClassroomIds)
          .eq('status', 'APPROVED')
      : { data: [] };

  const enrollmentList = enrollments ?? [];
  const uniqueStudentIds = Array.from(
    new Set(enrollmentList.map((e) => e.student_id))
  );

  const [usersRes, profilesRes] =
    uniqueStudentIds.length > 0
      ? await Promise.all([
          supabase
            .from('users')
            .select('id, full_name')
            .in('id', uniqueStudentIds),
          supabase
            .from('student_profiles')
            .select('user_id, class_roll_no')
            .in('user_id', uniqueStudentIds),
        ])
      : [{ data: [] }, { data: [] }];

  const userNameMap = new Map(
    (usersRes.data ?? []).map((u) => [u.id, u.full_name])
  );
  const rollMap = new Map(
    (profilesRes.data ?? []).map((p) => [p.user_id, p.class_roll_no])
  );

  const students: HodExplorerStudentOption[] = uniqueStudentIds
    .map((id) => ({
      id,
      full_name: userNameMap.get(id) ?? 'Student',
      class_roll_no: rollMap.get(id) ?? '—',
    }))
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  const selectedStudentId =
    filters.student_id &&
    students.some((student) => student.id === filters.student_id)
      ? filters.student_id
      : 'ALL';

  const studentClassrooms =
    selectedStudentId === 'ALL'
      ? streamClassrooms
      : streamClassrooms.filter((c) =>
          enrollmentList.some(
            (e) =>
              e.classroom_id === c.id && e.student_id === selectedStudentId
          )
        );

  // 3. Year options within Stream + Student
  const years = Array.from(
    new Set(studentClassrooms.map((c) => c.academic_year))
  ).sort((a, b) => a - b);

  const parsedYear = filters.year ? Number(filters.year) : NaN;
  const selectedYear =
    !Number.isNaN(parsedYear) && years.includes(parsedYear as AcademicYear)
      ? String(parsedYear)
      : 'ALL';

  const yearClassrooms =
    selectedYear === 'ALL'
      ? studentClassrooms
      : studentClassrooms.filter(
          (c) => c.academic_year === Number(selectedYear)
        );

  // 4. Semester options within Stream + Student + Year
  const semesters = Array.from(
    new Set(yearClassrooms.map((c) => c.semester_term))
  ).sort((a, b) => a - b);

  const parsedSem = filters.semester ? Number(filters.semester) : NaN;
  const selectedSemester =
    !Number.isNaN(parsedSem) && semesters.includes(parsedSem as SemesterTerm)
      ? String(parsedSem)
      : 'ALL';

  const semesterClassrooms =
    selectedSemester === 'ALL'
      ? yearClassrooms
      : yearClassrooms.filter(
          (c) => c.semester_term === Number(selectedSemester)
        );

  // 5. Subject options within Stream + Student + Year + Semester
  const subjects: HodExplorerSubjectOption[] = semesterClassrooms.map((c) => ({
    id: c.id,
    classroom_code: c.classroom_code,
    subject_code: c.subject_code,
    subject_name: c.subject_name,
    stream_name: c.stream_name,
    academic_year: c.academic_year,
    semester_term: c.semester_term,
  }));

  const selectedClassroomId =
    filters.classroom_id && subjects.some((s) => s.id === filters.classroom_id)
      ? filters.classroom_id
      : (subjects[0]?.id ?? '');

  const matrix = selectedClassroomId
    ? await buildClassroomAttendanceMatrix(supabase, selectedClassroomId, {
        includePhone: false,
        filterStudentId:
          selectedStudentId !== 'ALL' ? selectedStudentId : undefined,
      })
    : null;

  return {
    options: {
      streams,
      students,
      years,
      semesters,
      subjects,
    },
    selected: {
      stream: selectedStream,
      student_id: selectedStudentId,
      year: selectedYear,
      semester: selectedSemester,
      classroom_id: selectedClassroomId,
    },
    matrix,
  };
}
