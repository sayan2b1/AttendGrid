-- ============================================================================
-- AttendGrid: Initial Normalized PostgreSQL Schema & Row Level Security (RLS)
-- Source of Truth: PROJECT_SPEC.md (Section 4)
-- Privacy Principle: Zero GPS coordinates, IP addresses, or device logs stored
-- ============================================================================

-- 1. Core Users
CREATE TABLE users (
    id UUID PRIMARY KEY,
    role VARCHAR(10) CHECK (role IN ('HOD', 'TEACHER', 'STUDENT')) NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    gender VARCHAR(25),
    email VARCHAR(150) UNIQUE NOT NULL,
    phone VARCHAR(20) NOT NULL,
    webauthn_credential_id TEXT,
    webauthn_public_key TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Departments (Created on HoD Registration)
CREATE TABLE departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dept_code CHAR(8) UNIQUE NOT NULL,
    hod_id UUID REFERENCES users(id) ON DELETE RESTRICT NOT NULL,
    college_name VARCHAR(150) NOT NULL,
    university_name VARCHAR(150) NOT NULL,
    department_name VARCHAR(120) NOT NULL,
    normalized_slug VARCHAR(450) UNIQUE NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Student Academic Profiles
CREATE TABLE student_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    college_name VARCHAR(150) NOT NULL,
    university_name VARCHAR(150) NOT NULL,
    department_name VARCHAR(120) NOT NULL,
    stream_name VARCHAR(120) NOT NULL,
    academic_year SMALLINT CHECK (academic_year BETWEEN 1 AND 4) NOT NULL,
    semester_term SMALLINT CHECK (semester_term IN (1, 2)) NOT NULL,
    class_roll_no VARCHAR(50) NOT NULL,
    registration_no VARCHAR(80) NOT NULL,
    admit_card_no VARCHAR(80) NOT NULL
);

-- 4. Teacher-Department Authorization Bridge
CREATE TABLE department_teachers (
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE,
    teacher_id UUID REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(15) CHECK (status IN ('PENDING', 'APPROVED', 'REVOKED')) DEFAULT 'PENDING' NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (department_id, teacher_id)
);

-- 5. Classrooms
CREATE TABLE classrooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    classroom_code CHAR(8) UNIQUE NOT NULL,
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE NOT NULL,
    teacher_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    stream_name VARCHAR(120) NOT NULL,
    academic_year SMALLINT CHECK (academic_year BETWEEN 1 AND 4) NOT NULL,
    semester_term SMALLINT CHECK (semester_term IN (1, 2)) NOT NULL,
    subject_code VARCHAR(30) NOT NULL,
    subject_name VARCHAR(120) NOT NULL,
    min_attendance_pct NUMERIC(5,2) DEFAULT 75.00 CHECK (min_attendance_pct BETWEEN 0 AND 100) NOT NULL,
    is_active BOOLEAN DEFAULT FALSE NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Classroom Enrollments
CREATE TABLE classroom_enrollments (
    classroom_id UUID REFERENCES classrooms(id) ON DELETE CASCADE,
    student_id UUID REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(15) CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')) DEFAULT 'PENDING' NOT NULL,
    requested_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (classroom_id, student_id)
);

-- 7. Class Sessions (One row per lecture held)
CREATE TABLE class_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    classroom_id UUID REFERENCES classrooms(id) ON DELETE CASCADE NOT NULL,
    session_date DATE NOT NULL DEFAULT CURRENT_DATE,
    start_time TIME NOT NULL DEFAULT CURRENT_TIME,
    status VARCHAR(15) CHECK (status IN ('LIVE', 'COMPLETED')) DEFAULT 'LIVE' NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. Attendance Records (Zero-log binary storage: ~40 bytes per row)
CREATE TABLE attendance_records (
    session_id UUID REFERENCES class_sessions(id) ON DELETE CASCADE,
    student_id UUID REFERENCES users(id) ON DELETE CASCADE,
    status SMALLINT CHECK (status IN (0, 1)) NOT NULL,
    PRIMARY KEY (session_id, student_id)
);

-- 9. Upcoming Class Schedules
CREATE TABLE class_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    classroom_id UUID REFERENCES classrooms(id) ON DELETE CASCADE NOT NULL,
    scheduled_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME,
    topic VARCHAR(200),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. Hierarchical Notifications
CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    target_scope VARCHAR(15) CHECK (target_scope IN ('DEPARTMENT', 'STREAM', 'CLASSROOM')) NOT NULL,
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE,
    stream_name VARCHAR(120),
    classroom_id UUID REFERENCES classrooms(id) ON DELETE CASCADE,
    title VARCHAR(150) NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT notifications_scope_target_check CHECK (
        (target_scope = 'DEPARTMENT' AND department_id IS NOT NULL) OR
        (target_scope = 'STREAM' AND department_id IS NOT NULL AND stream_name IS NOT NULL) OR
        (target_scope = 'CLASSROOM' AND classroom_id IS NOT NULL)
    )
);

-- ============================================================================
-- Performance Indexes
-- ============================================================================
CREATE INDEX idx_departments_hod_id ON departments(hod_id);
CREATE INDEX idx_department_teachers_teacher_id ON department_teachers(teacher_id);
CREATE INDEX idx_classrooms_department_id ON classrooms(department_id);
CREATE INDEX idx_classrooms_teacher_id ON classrooms(teacher_id);
CREATE INDEX idx_classrooms_lookup ON classrooms(department_id, stream_name, academic_year, semester_term);
CREATE INDEX idx_classroom_enrollments_student_id ON classroom_enrollments(student_id);
CREATE INDEX idx_class_sessions_classroom_date ON class_sessions(classroom_id, session_date, start_time);
CREATE INDEX idx_attendance_records_student_id ON attendance_records(student_id);
CREATE INDEX idx_class_schedules_classroom_date ON class_schedules(classroom_id, scheduled_date, start_time);
CREATE INDEX idx_notifications_department_created ON notifications(department_id, created_at DESC);
CREATE INDEX idx_notifications_classroom_created ON notifications(classroom_id, created_at DESC);

-- ============================================================================
-- SECURITY DEFINER RLS Helper Functions (Prevent Cross-Table Policy Recursion)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT role FROM public.users WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_department_hod(dept_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.departments
        WHERE id = dept_id AND hod_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.is_classroom_teacher(c_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.classrooms
        WHERE id = c_id AND teacher_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.is_classroom_hod(c_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.classrooms c
        JOIN public.departments d ON d.id = c.department_id
        WHERE c.id = c_id AND d.hod_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.is_enrolled_student(c_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.classroom_enrollments
        WHERE classroom_id = c_id
          AND student_id = auth.uid()
          AND status = 'APPROVED'
    );
$$;

CREATE OR REPLACE FUNCTION public.has_classroom_enrollment(c_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.classroom_enrollments
        WHERE classroom_id = c_id
          AND student_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.is_member_of_department(dept_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT (
        EXISTS (
            SELECT 1 FROM public.departments
            WHERE id = dept_id AND hod_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1 FROM public.department_teachers
            WHERE department_id = dept_id
              AND teacher_id = auth.uid()
              AND status IN ('PENDING', 'APPROVED')
        )
        OR EXISTS (
            SELECT 1
            FROM public.classrooms c
            JOIN public.classroom_enrollments ce ON ce.classroom_id = c.id
            WHERE c.department_id = dept_id
              AND ce.student_id = auth.uid()
              AND ce.status = 'APPROVED'
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.is_member_of_department_stream(dept_id UUID, s_name TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT (
        EXISTS (
            SELECT 1 FROM public.departments
            WHERE id = dept_id AND hod_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1 FROM public.classrooms c
            WHERE c.department_id = dept_id
              AND c.stream_name = s_name
              AND c.teacher_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1
            FROM public.classrooms c
            JOIN public.classroom_enrollments ce ON ce.classroom_id = c.id
            WHERE c.department_id = dept_id
              AND c.stream_name = s_name
              AND ce.student_id = auth.uid()
              AND ce.status = 'APPROVED'
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.is_session_classroom_teacher(s_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.class_sessions cs
        JOIN public.classrooms c ON c.id = cs.classroom_id
        WHERE cs.id = s_id AND c.teacher_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.is_session_classroom_hod(s_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.class_sessions cs
        JOIN public.classrooms c ON c.id = cs.classroom_id
        JOIN public.departments d ON d.id = c.department_id
        WHERE cs.id = s_id AND d.hod_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.is_session_enrolled_student(s_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.class_sessions cs
        JOIN public.classroom_enrollments ce ON ce.classroom_id = cs.classroom_id
        WHERE cs.id = s_id
          AND ce.student_id = auth.uid()
          AND ce.status = 'APPROVED'
    );
$$;

CREATE OR REPLACE FUNCTION public.can_view_user(target_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT (
        target_id = auth.uid()
        -- HoD viewing teachers linked to their department
        OR EXISTS (
            SELECT 1
            FROM public.department_teachers dt
            JOIN public.departments d ON d.id = dt.department_id
            WHERE dt.teacher_id = target_id AND d.hod_id = auth.uid()
        )
        -- HoD viewing students enrolled in classrooms of their department
        OR EXISTS (
            SELECT 1
            FROM public.classroom_enrollments ce
            JOIN public.classrooms c ON c.id = ce.classroom_id
            JOIN public.departments d ON d.id = c.department_id
            WHERE ce.student_id = target_id AND d.hod_id = auth.uid()
        )
        -- Teacher viewing students enrolled/pending in their classrooms
        OR EXISTS (
            SELECT 1
            FROM public.classroom_enrollments ce
            JOIN public.classrooms c ON c.id = ce.classroom_id
            WHERE ce.student_id = target_id AND c.teacher_id = auth.uid()
        )
        -- Teacher viewing HoD of departments they are linked to
        OR EXISTS (
            SELECT 1
            FROM public.department_teachers dt
            JOIN public.departments d ON d.id = dt.department_id
            WHERE d.hod_id = target_id AND dt.teacher_id = auth.uid()
        )
        -- Approved student viewing teacher of their joined classroom
        OR EXISTS (
            SELECT 1
            FROM public.classroom_enrollments ce
            JOIN public.classrooms c ON c.id = ce.classroom_id
            WHERE ce.student_id = auth.uid()
              AND ce.status = 'APPROVED'
              AND c.teacher_id = target_id
        )
        -- Approved student viewing approved classmates in the same classroom
        OR EXISTS (
            SELECT 1
            FROM public.classroom_enrollments ce_self
            JOIN public.classroom_enrollments ce_peer
              ON ce_self.classroom_id = ce_peer.classroom_id
            WHERE ce_self.student_id = auth.uid()
              AND ce_self.status = 'APPROVED'
              AND ce_peer.student_id = target_id
              AND ce_peer.status = 'APPROVED'
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.can_view_student_profile(target_user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT (
        target_user_id = auth.uid()
        OR EXISTS (
            SELECT 1
            FROM public.classroom_enrollments ce
            JOIN public.classrooms c ON c.id = ce.classroom_id
            WHERE ce.student_id = target_user_id
              AND c.teacher_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1
            FROM public.classroom_enrollments ce
            JOIN public.classrooms c ON c.id = ce.classroom_id
            JOIN public.departments d ON d.id = c.department_id
            WHERE ce.student_id = target_user_id
              AND d.hod_id = auth.uid()
        )
    );
$$;

-- ============================================================================
-- Enable Row Level Security (RLS) on All 10 Tables
-- ============================================================================
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE department_teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE classrooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE classroom_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- RLS Policies
-- ============================================================================

-- 1. users
CREATE POLICY users_select_authorized
    ON users FOR SELECT
    USING (public.can_view_user(id));

CREATE POLICY users_insert_self
    ON users FOR INSERT
    WITH CHECK (auth.uid() = id);

CREATE POLICY users_update_self_no_role_escalation
    ON users FOR UPDATE
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id AND role = public.current_user_role());

-- 2. departments
CREATE POLICY departments_select_members
    ON departments FOR SELECT
    USING (public.is_member_of_department(id));

CREATE POLICY departments_insert_hod
    ON departments FOR INSERT
    WITH CHECK (hod_id = auth.uid() AND public.current_user_role() = 'HOD');

CREATE POLICY departments_update_hod
    ON departments FOR UPDATE
    USING (hod_id = auth.uid())
    WITH CHECK (hod_id = auth.uid());

CREATE POLICY departments_delete_hod
    ON departments FOR DELETE
    USING (hod_id = auth.uid());

-- 3. student_profiles
CREATE POLICY student_profiles_select_authorized
    ON student_profiles FOR SELECT
    USING (public.can_view_student_profile(user_id));

CREATE POLICY student_profiles_insert_self
    ON student_profiles FOR INSERT
    WITH CHECK (user_id = auth.uid() AND public.current_user_role() = 'STUDENT');

CREATE POLICY student_profiles_update_self
    ON student_profiles FOR UPDATE
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

-- 4. department_teachers
CREATE POLICY department_teachers_select_authorized
    ON department_teachers FOR SELECT
    USING (teacher_id = auth.uid() OR public.is_department_hod(department_id));

CREATE POLICY department_teachers_insert_teacher
    ON department_teachers FOR INSERT
    WITH CHECK (
        teacher_id = auth.uid()
        AND public.current_user_role() = 'TEACHER'
        AND status = 'PENDING'
    );

CREATE POLICY department_teachers_update_hod
    ON department_teachers FOR UPDATE
    USING (public.is_department_hod(department_id))
    WITH CHECK (public.is_department_hod(department_id));

CREATE POLICY department_teachers_delete_hod
    ON department_teachers FOR DELETE
    USING (public.is_department_hod(department_id));

-- 5. classrooms
CREATE POLICY classrooms_select_authorized
    ON classrooms FOR SELECT
    USING (
        teacher_id = auth.uid()
        OR public.is_classroom_hod(id)
        OR public.has_classroom_enrollment(id)
    );

CREATE POLICY classrooms_insert_teacher
    ON classrooms FOR INSERT
    WITH CHECK (
        teacher_id = auth.uid()
        AND public.current_user_role() = 'TEACHER'
    );

CREATE POLICY classrooms_update_teacher_or_hod
    ON classrooms FOR UPDATE
    USING (teacher_id = auth.uid() OR public.is_classroom_hod(id))
    WITH CHECK (teacher_id = auth.uid() OR public.is_classroom_hod(id));

CREATE POLICY classrooms_delete_hod
    ON classrooms FOR DELETE
    USING (public.is_classroom_hod(id));

-- 6. classroom_enrollments
CREATE POLICY classroom_enrollments_select_authorized
    ON classroom_enrollments FOR SELECT
    USING (
        student_id = auth.uid()
        OR public.is_classroom_teacher(classroom_id)
        OR public.is_classroom_hod(classroom_id)
        OR (status = 'APPROVED' AND public.is_enrolled_student(classroom_id))
    );

CREATE POLICY classroom_enrollments_insert_student
    ON classroom_enrollments FOR INSERT
    WITH CHECK (
        student_id = auth.uid()
        AND public.current_user_role() = 'STUDENT'
        AND status = 'PENDING'
    );

CREATE POLICY classroom_enrollments_update_teacher
    ON classroom_enrollments FOR UPDATE
    USING (public.is_classroom_teacher(classroom_id))
    WITH CHECK (public.is_classroom_teacher(classroom_id));

CREATE POLICY classroom_enrollments_delete_authorized
    ON classroom_enrollments FOR DELETE
    USING (
        student_id = auth.uid()
        OR public.is_classroom_teacher(classroom_id)
        OR public.is_classroom_hod(classroom_id)
    );

-- 7. class_sessions
CREATE POLICY class_sessions_select_authorized
    ON class_sessions FOR SELECT
    USING (
        public.is_classroom_teacher(classroom_id)
        OR public.is_classroom_hod(classroom_id)
        OR public.is_enrolled_student(classroom_id)
    );

CREATE POLICY class_sessions_insert_teacher
    ON class_sessions FOR INSERT
    WITH CHECK (public.is_classroom_teacher(classroom_id));

CREATE POLICY class_sessions_update_teacher
    ON class_sessions FOR UPDATE
    USING (public.is_classroom_teacher(classroom_id))
    WITH CHECK (public.is_classroom_teacher(classroom_id));

CREATE POLICY class_sessions_delete_teacher_or_hod
    ON class_sessions FOR DELETE
    USING (
        public.is_classroom_teacher(classroom_id)
        OR public.is_classroom_hod(classroom_id)
    );

-- 8. attendance_records
-- Note: Direct student INSERT/UPDATE is intentionally forbidden by RLS.
-- Verified student attendance marks are written server-side only after all
-- ephemeral Redis/HMAC/Geofence/WebAuthn anti-proxy checks pass.
CREATE POLICY attendance_records_select_authorized
    ON attendance_records FOR SELECT
    USING (
        public.is_session_classroom_teacher(session_id)
        OR public.is_session_classroom_hod(session_id)
        OR public.is_session_enrolled_student(session_id)
    );

CREATE POLICY attendance_records_insert_teacher
    ON attendance_records FOR INSERT
    WITH CHECK (public.is_session_classroom_teacher(session_id));

CREATE POLICY attendance_records_update_teacher
    ON attendance_records FOR UPDATE
    USING (public.is_session_classroom_teacher(session_id))
    WITH CHECK (public.is_session_classroom_teacher(session_id));

CREATE POLICY attendance_records_delete_teacher_or_hod
    ON attendance_records FOR DELETE
    USING (
        public.is_session_classroom_teacher(session_id)
        OR public.is_session_classroom_hod(session_id)
    );

-- 9. class_schedules
CREATE POLICY class_schedules_select_authorized
    ON class_schedules FOR SELECT
    USING (
        public.is_classroom_teacher(classroom_id)
        OR public.is_classroom_hod(classroom_id)
        OR public.is_enrolled_student(classroom_id)
    );

CREATE POLICY class_schedules_insert_teacher
    ON class_schedules FOR INSERT
    WITH CHECK (public.is_classroom_teacher(classroom_id));

CREATE POLICY class_schedules_update_teacher
    ON class_schedules FOR UPDATE
    USING (public.is_classroom_teacher(classroom_id))
    WITH CHECK (public.is_classroom_teacher(classroom_id));

CREATE POLICY class_schedules_delete_teacher_or_hod
    ON class_schedules FOR DELETE
    USING (
        public.is_classroom_teacher(classroom_id)
        OR public.is_classroom_hod(classroom_id)
    );

-- 10. notifications
CREATE POLICY notifications_select_authorized
    ON notifications FOR SELECT
    USING (
        sender_id = auth.uid()
        OR (target_scope = 'DEPARTMENT' AND public.is_member_of_department(department_id))
        OR (target_scope = 'STREAM' AND public.is_member_of_department_stream(department_id, stream_name))
        OR (
            target_scope = 'CLASSROOM'
            AND (
                public.is_classroom_teacher(classroom_id)
                OR public.is_classroom_hod(classroom_id)
                OR public.is_enrolled_student(classroom_id)
            )
        )
    );

CREATE POLICY notifications_insert_authorized
    ON notifications FOR INSERT
    WITH CHECK (
        sender_id = auth.uid()
        AND (
            (target_scope IN ('DEPARTMENT', 'STREAM') AND public.is_department_hod(department_id))
            OR (
                target_scope = 'CLASSROOM'
                AND (
                    public.is_classroom_teacher(classroom_id)
                    OR public.is_classroom_hod(classroom_id)
                )
            )
        )
    );

CREATE POLICY notifications_delete_authorized
    ON notifications FOR DELETE
    USING (
        sender_id = auth.uid()
        OR (department_id IS NOT NULL AND public.is_department_hod(department_id))
    );

-- ============================================================================
-- Role Privileges (Enforced together with Row Level Security above)
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE
    ON ALL TABLES IN SCHEMA public
    TO authenticated;

GRANT ALL
    ON ALL TABLES IN SCHEMA public
    TO service_role;

GRANT USAGE, SELECT
    ON ALL SEQUENCES IN SCHEMA public
    TO authenticated, service_role;

GRANT EXECUTE
    ON ALL FUNCTIONS IN SCHEMA public
    TO authenticated, service_role;
