export type UserRole = 'HOD' | 'TEACHER' | 'STUDENT';

export type TeacherDepartmentStatus = 'PENDING' | 'APPROVED' | 'REVOKED';

export type EnrollmentStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type SessionStatus = 'LIVE' | 'COMPLETED';

export type NotificationTargetScope = 'DEPARTMENT' | 'STREAM' | 'CLASSROOM';

export type AcademicYear = 1 | 2 | 3 | 4;

export type SemesterTerm = 1 | 2;

export type AttendanceStatusBit = 0 | 1;

export type UserRow = {
  id: string;
  role: UserRole;
  full_name: string;
  gender: string | null;
  email: string;
  phone: string;
  webauthn_credential_id: string | null;
  webauthn_public_key: string | null;
  created_at: string;
};

export type DepartmentRow = {
  id: string;
  dept_code: string;
  hod_id: string;
  college_name: string;
  university_name: string;
  department_name: string;
  normalized_slug: string;
  created_at: string;
};

export type StudentProfileRow = {
  user_id: string;
  college_name: string;
  university_name: string;
  department_name: string;
  stream_name: string;
  academic_year: AcademicYear;
  semester_term: SemesterTerm;
  class_roll_no: string;
  registration_no: string;
  admit_card_no: string;
};

export type DepartmentTeacherRow = {
  department_id: string;
  teacher_id: string;
  status: TeacherDepartmentStatus;
  updated_at: string;
};

export type ClassroomRow = {
  id: string;
  classroom_code: string;
  department_id: string;
  teacher_id: string;
  stream_name: string;
  academic_year: AcademicYear;
  semester_term: SemesterTerm;
  subject_code: string;
  subject_name: string;
  min_attendance_pct: number;
  is_active: boolean;
  created_at: string;
};

export type ClassroomEnrollmentRow = {
  classroom_id: string;
  student_id: string;
  status: EnrollmentStatus;
  requested_at: string;
};

export type ClassSessionRow = {
  id: string;
  classroom_id: string;
  session_date: string;
  start_time: string;
  status: SessionStatus;
  created_at: string;
};

export type AttendanceRecordRow = {
  session_id: string;
  student_id: string;
  status: AttendanceStatusBit;
};

export type ClassScheduleRow = {
  id: string;
  classroom_id: string;
  scheduled_date: string;
  start_time: string;
  end_time: string | null;
  topic: string | null;
  created_at: string;
};

export type NotificationRow = {
  id: string;
  sender_id: string;
  target_scope: NotificationTargetScope;
  department_id: string | null;
  stream_name: string | null;
  classroom_id: string | null;
  title: string;
  message: string;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      users: {
        Row: UserRow;
        Insert: {
          id: string;
          role: UserRole;
          full_name: string;
          gender?: string | null;
          email: string;
          phone: string;
          webauthn_credential_id?: string | null;
          webauthn_public_key?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          role?: UserRole;
          full_name?: string;
          gender?: string | null;
          email?: string;
          phone?: string;
          webauthn_credential_id?: string | null;
          webauthn_public_key?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      departments: {
        Row: DepartmentRow;
        Insert: {
          id?: string;
          dept_code: string;
          hod_id: string;
          college_name: string;
          university_name: string;
          department_name: string;
          normalized_slug: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          dept_code?: string;
          hod_id?: string;
          college_name?: string;
          university_name?: string;
          department_name?: string;
          normalized_slug?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'departments_hod_id_fkey';
            columns: ['hod_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      student_profiles: {
        Row: StudentProfileRow;
        Insert: {
          user_id: string;
          college_name: string;
          university_name: string;
          department_name: string;
          stream_name: string;
          academic_year: AcademicYear;
          semester_term: SemesterTerm;
          class_roll_no: string;
          registration_no: string;
          admit_card_no: string;
        };
        Update: {
          user_id?: string;
          college_name?: string;
          university_name?: string;
          department_name?: string;
          stream_name?: string;
          academic_year?: AcademicYear;
          semester_term?: SemesterTerm;
          class_roll_no?: string;
          registration_no?: string;
          admit_card_no?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'student_profiles_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      department_teachers: {
        Row: DepartmentTeacherRow;
        Insert: {
          department_id: string;
          teacher_id: string;
          status?: TeacherDepartmentStatus;
          updated_at?: string;
        };
        Update: {
          department_id?: string;
          teacher_id?: string;
          status?: TeacherDepartmentStatus;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'department_teachers_department_id_fkey';
            columns: ['department_id'];
            isOneToOne: false;
            referencedRelation: 'departments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'department_teachers_teacher_id_fkey';
            columns: ['teacher_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      classrooms: {
        Row: ClassroomRow;
        Insert: {
          id?: string;
          classroom_code: string;
          department_id: string;
          teacher_id: string;
          stream_name: string;
          academic_year: AcademicYear;
          semester_term: SemesterTerm;
          subject_code: string;
          subject_name: string;
          min_attendance_pct?: number;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          classroom_code?: string;
          department_id?: string;
          teacher_id?: string;
          stream_name?: string;
          academic_year?: AcademicYear;
          semester_term?: SemesterTerm;
          subject_code?: string;
          subject_name?: string;
          min_attendance_pct?: number;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'classrooms_department_id_fkey';
            columns: ['department_id'];
            isOneToOne: false;
            referencedRelation: 'departments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'classrooms_teacher_id_fkey';
            columns: ['teacher_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      classroom_enrollments: {
        Row: ClassroomEnrollmentRow;
        Insert: {
          classroom_id: string;
          student_id: string;
          status?: EnrollmentStatus;
          requested_at?: string;
        };
        Update: {
          classroom_id?: string;
          student_id?: string;
          status?: EnrollmentStatus;
          requested_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'classroom_enrollments_classroom_id_fkey';
            columns: ['classroom_id'];
            isOneToOne: false;
            referencedRelation: 'classrooms';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'classroom_enrollments_student_id_fkey';
            columns: ['student_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      class_sessions: {
        Row: ClassSessionRow;
        Insert: {
          id?: string;
          classroom_id: string;
          session_date?: string;
          start_time?: string;
          status?: SessionStatus;
          created_at?: string;
        };
        Update: {
          id?: string;
          classroom_id?: string;
          session_date?: string;
          start_time?: string;
          status?: SessionStatus;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'class_sessions_classroom_id_fkey';
            columns: ['classroom_id'];
            isOneToOne: false;
            referencedRelation: 'classrooms';
            referencedColumns: ['id'];
          },
        ];
      };
      attendance_records: {
        Row: AttendanceRecordRow;
        Insert: {
          session_id: string;
          student_id: string;
          status: AttendanceStatusBit;
        };
        Update: {
          session_id?: string;
          student_id?: string;
          status?: AttendanceStatusBit;
        };
        Relationships: [
          {
            foreignKeyName: 'attendance_records_session_id_fkey';
            columns: ['session_id'];
            isOneToOne: false;
            referencedRelation: 'class_sessions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_records_student_id_fkey';
            columns: ['student_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      class_schedules: {
        Row: ClassScheduleRow;
        Insert: {
          id?: string;
          classroom_id: string;
          scheduled_date: string;
          start_time: string;
          end_time?: string | null;
          topic?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          classroom_id?: string;
          scheduled_date?: string;
          start_time?: string;
          end_time?: string | null;
          topic?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'class_schedules_classroom_id_fkey';
            columns: ['classroom_id'];
            isOneToOne: false;
            referencedRelation: 'classrooms';
            referencedColumns: ['id'];
          },
        ];
      };
      notifications: {
        Row: NotificationRow;
        Insert: {
          id?: string;
          sender_id: string;
          target_scope: NotificationTargetScope;
          department_id?: string | null;
          stream_name?: string | null;
          classroom_id?: string | null;
          title: string;
          message: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          sender_id?: string;
          target_scope?: NotificationTargetScope;
          department_id?: string | null;
          stream_name?: string | null;
          classroom_id?: string | null;
          title?: string;
          message?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'notifications_sender_id_fkey';
            columns: ['sender_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'notifications_department_id_fkey';
            columns: ['department_id'];
            isOneToOne: false;
            referencedRelation: 'departments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'notifications_classroom_id_fkey';
            columns: ['classroom_id'];
            isOneToOne: false;
            referencedRelation: 'classrooms';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
