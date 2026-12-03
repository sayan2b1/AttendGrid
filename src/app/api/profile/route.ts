import { NextResponse } from 'next/server';
import {
  buildDepartmentSlug,
  formatPhoneWithCountryCode,
} from '@/lib/academic/format';
import {
  hasSupabaseEnv,
  hasSupabaseServiceRoleEnv,
} from '@/lib/supabase/env';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import {
  hodProfileUpdateSchema,
  studentProfileUpdateSchema,
  teacherProfileUpdateSchema,
  type EditableDepartmentProfile,
  type EditableStudentProfile,
  type EditableUserProfile,
} from '@/lib/validation/profile';

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

async function loadEditableProfile(
  supabase: ServerSupabase,
  userId: string
): Promise<{ profile: EditableUserProfile | null; error: string | null }> {
  const { data: userRow, error: userErr } = await supabase
    .from('users')
    .select('id, role, full_name, gender, email, phone')
    .eq('id', userId)
    .maybeSingle();

  if (userErr) {
    return { profile: null, error: userErr.message };
  }

  if (!userRow) {
    return { profile: null, error: null };
  }

  let department: EditableDepartmentProfile | null = null;
  let studentProfile: EditableStudentProfile | null = null;

  if (userRow.role === 'HOD') {
    const { data: deptRow, error: deptErr } = await supabase
      .from('departments')
      .select('dept_code, college_name, university_name, department_name')
      .eq('hod_id', userId)
      .maybeSingle();

    if (deptErr) {
      return { profile: null, error: deptErr.message };
    }

    if (deptRow) {
      department = {
        dept_code: deptRow.dept_code,
        college_name: deptRow.college_name,
        university_name: deptRow.university_name,
        department_name: deptRow.department_name,
      };
    }
  }

  if (userRow.role === 'STUDENT') {
    const { data: spRow, error: spErr } = await supabase
      .from('student_profiles')
      .select(
        'college_name, university_name, department_name, stream_name, academic_year, semester_term, class_roll_no, registration_no, admit_card_no'
      )
      .eq('user_id', userId)
      .maybeSingle();

    if (spErr) {
      return { profile: null, error: spErr.message };
    }

    if (spRow) {
      studentProfile = {
        college_name: spRow.college_name,
        university_name: spRow.university_name,
        department_name: spRow.department_name,
        stream_name: spRow.stream_name,
        academic_year: spRow.academic_year,
        semester_term: spRow.semester_term,
        class_roll_no: spRow.class_roll_no,
        registration_no: spRow.registration_no,
        admit_card_no: spRow.admit_card_no,
      };
    }
  }

  return {
    profile: {
      id: userRow.id,
      role: userRow.role,
      full_name: userRow.full_name,
      gender: userRow.gender,
      email: userRow.email,
      phone: userRow.phone,
      department,
      student_profile: studentProfile,
    },
    error: null,
  };
}

/**
 * GET /api/profile
 * Fetches the signed-in user's full editable profile (plus role-specific records).
 */
export async function GET() {
  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: 'Supabase environment variables are not configured.' },
      { status: 503 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user: authUser },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !authUser) {
    return NextResponse.json(
      { error: 'Authentication required. Please sign in again.' },
      { status: 401 }
    );
  }

  const { profile, error } = await loadEditableProfile(supabase, authUser.id);
  if (error) {
    return NextResponse.json(
      { error: `Failed to load profile: ${error}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, profile });
}

/**
 * PATCH /api/profile
 * Updates the signed-in user's profile details (`users` and role-specific
 * `departments` or `student_profiles`) without permitting role escalation.
 */
export async function PATCH(request: Request) {
  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: 'Supabase environment variables are not configured.' },
      { status: 503 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user: authUser },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !authUser) {
    return NextResponse.json(
      { error: 'Authentication required. Please sign in again.' },
      { status: 401 }
    );
  }

  const { data: existingUser, error: userLookupErr } = await supabase
    .from('users')
    .select('id, role')
    .eq('id', authUser.id)
    .maybeSingle();

  if (userLookupErr) {
    return NextResponse.json(
      { error: `Failed to verify profile: ${userLookupErr.message}` },
      { status: 500 }
    );
  }

  if (!existingUser) {
    return NextResponse.json(
      { error: 'Profile has not been created yet. Complete setup first.' },
      { status: 404 }
    );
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

  let bodyToSave:
    | {
        full_name: string;
        gender: string;
        country_code: string;
        phone_number: string;
        college_name?: string;
        university_name?: string;
        department_name?: string;
        stream_choice?: 'SAME_AS_DEPARTMENT' | 'OTHER';
        custom_stream_name?: string;
        academic_year?: 1 | 2 | 3 | 4;
        semester_term?: 1 | 2;
        class_roll_no?: string;
        registration_no?: string;
        admit_card_no?: string;
      }
    | null = null;

  if (existingUser.role === 'HOD') {
    const parsed = hodProfileUpdateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid profile details.' },
        { status: 400 }
      );
    }
    bodyToSave = parsed.data;
  } else if (existingUser.role === 'STUDENT') {
    const parsed = studentProfileUpdateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid profile details.' },
        { status: 400 }
      );
    }
    bodyToSave = parsed.data;
  } else {
    const parsed = teacherProfileUpdateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid profile details.' },
        { status: 400 }
      );
    }
    bodyToSave = parsed.data;
  }

  const formattedPhone = formatPhoneWithCountryCode(
    bodyToSave.country_code,
    bodyToSave.phone_number
  );
  if (formattedPhone.length > 20) {
    return NextResponse.json(
      { error: 'Combined phone number exceeds maximum allowed length.' },
      { status: 400 }
    );
  }

  if (existingUser.role === 'HOD') {
    const collegeName = bodyToSave.college_name!;
    const universityName = bodyToSave.university_name!;
    const departmentName = bodyToSave.department_name!;

    const normalizedSlug = buildDepartmentSlug(
      collegeName,
      universityName,
      departmentName
    );
    if (normalizedSlug.length > 450) {
      return NextResponse.json(
        {
          error:
            'College, University, and Department names are too long combined.',
        },
        { status: 400 }
      );
    }

    if (hasSupabaseServiceRoleEnv()) {
      const admin = createAdminClient();
      const { data: conflictingDept } = await admin
        .from('departments')
        .select('id')
        .eq('normalized_slug', normalizedSlug)
        .neq('hod_id', authUser.id)
        .maybeSingle();

      if (conflictingDept) {
        return NextResponse.json(
          {
            error:
              'Another department is already registered for this College, University, and Department Name.',
          },
          { status: 409 }
        );
      }
    }

    const { data: updatedDept, error: deptErr } = await supabase
      .from('departments')
      .update({
        college_name: collegeName,
        university_name: universityName,
        department_name: departmentName,
        normalized_slug: normalizedSlug,
      })
      .eq('hod_id', authUser.id)
      .select('dept_code')
      .maybeSingle();

    if (deptErr) {
      if (deptErr.code === '23505') {
        return NextResponse.json(
          {
            error:
              'Another department is already registered for this College, University, and Department Name.',
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: `Could not update department details: ${deptErr.message}` },
        { status: 500 }
      );
    }

    if (!updatedDept) {
      return NextResponse.json(
        { error: 'Department record not found for this HoD account.' },
        { status: 404 }
      );
    }
  } else if (existingUser.role === 'STUDENT') {
    const departmentName = bodyToSave.department_name!;
    const resolvedStreamName =
      bodyToSave.stream_choice === 'SAME_AS_DEPARTMENT'
        ? departmentName
        : (bodyToSave.custom_stream_name ?? '').trim();

    const { data: updatedStudent, error: studentErr } = await supabase
      .from('student_profiles')
      .update({
        college_name: bodyToSave.college_name!,
        university_name: bodyToSave.university_name!,
        department_name: departmentName,
        stream_name: resolvedStreamName,
        academic_year: bodyToSave.academic_year!,
        semester_term: bodyToSave.semester_term!,
        class_roll_no: bodyToSave.class_roll_no!,
        registration_no: bodyToSave.registration_no!,
        admit_card_no: bodyToSave.admit_card_no!,
      })
      .eq('user_id', authUser.id)
      .select('user_id')
      .maybeSingle();

    if (studentErr) {
      return NextResponse.json(
        { error: `Could not update academic profile: ${studentErr.message}` },
        { status: 500 }
      );
    }

    if (!updatedStudent) {
      return NextResponse.json(
        { error: 'Student academic profile not found for this account.' },
        { status: 404 }
      );
    }
  }

  const { error: userUpdateErr } = await supabase
    .from('users')
    .update({
      full_name: bodyToSave.full_name,
      gender: bodyToSave.gender,
      phone: formattedPhone,
    })
    .eq('id', authUser.id);

  if (userUpdateErr) {
    return NextResponse.json(
      { error: `Could not update user details: ${userUpdateErr.message}` },
      { status: 500 }
    );
  }

  const { profile, error: reloadErr } = await loadEditableProfile(
    supabase,
    authUser.id
  );
  if (reloadErr || !profile) {
    return NextResponse.json(
      { error: reloadErr ?? 'Profile updated, but failed to reload details.' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    profile,
    message: 'Profile details updated successfully.',
  });
}
