import { NextResponse } from 'next/server';
import {
  buildDepartmentSlug,
  formatPhoneWithCountryCode,
} from '@/lib/academic/format';
import { getDashboardPathForRole } from '@/lib/auth/routing';
import { generateUpperAlphanumericCode } from '@/lib/security/codes';
import {
  hasSupabaseEnv,
  hasSupabaseServiceRoleEnv,
} from '@/lib/supabase/env';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { onboardingPayloadSchema } from '@/lib/validation/onboarding';

const MAX_CODE_GENERATION_ATTEMPTS = 6;

async function rollbackCreatedUser(userId: string): Promise<void> {
  if (!hasSupabaseServiceRoleEnv()) {
    return;
  }
  try {
    const admin = createAdminClient();
    await admin.from('users').delete().eq('id', userId);
  } catch {
    // Best-effort cleanup if secondary profile insert fails.
  }
}

/**
 * Creates the authenticated user's profile (`users`) and role-specific records
 * (`departments` for HoD, `student_profiles` for Student).
 */
export async function POST(request: Request) {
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

  if (!authUser.email) {
    return NextResponse.json(
      { error: 'Authenticated account does not have an email address.' },
      { status: 400 }
    );
  }

  const { data: existingProfile, error: existingError } = await supabase
    .from('users')
    .select('id, role')
    .eq('id', authUser.id)
    .maybeSingle();

  if (existingError) {
    return NextResponse.json(
      { error: `Failed to check existing profile: ${existingError.message}` },
      { status: 500 }
    );
  }

  if (existingProfile) {
    return NextResponse.json(
      {
        error: 'Profile has already been created for this account.',
        redirectTo: getDashboardPathForRole(existingProfile.role),
      },
      { status: 409 }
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

  const parsed = onboardingPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid onboarding input.' },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const formattedPhone = formatPhoneWithCountryCode(
    data.country_code,
    data.phone_number
  );

  if (formattedPhone.length > 20) {
    return NextResponse.json(
      { error: 'Combined phone number exceeds maximum allowed length.' },
      { status: 400 }
    );
  }

  // Pre-check department slug uniqueness before inserting the user row for HoDs.
  if (data.role === 'HOD') {
    const normalizedSlug = buildDepartmentSlug(
      data.college_name,
      data.university_name,
      data.department_name
    );

    if (normalizedSlug.length > 450) {
      return NextResponse.json(
        { error: 'College, University, and Department names are too long combined.' },
        { status: 400 }
      );
    }

    if (hasSupabaseServiceRoleEnv()) {
      const admin = createAdminClient();
      const { data: existingDept } = await admin
        .from('departments')
        .select('id')
        .eq('normalized_slug', normalizedSlug)
        .maybeSingle();

      if (existingDept) {
        return NextResponse.json(
          {
            error:
              'A department is already registered for this College, University, and Department Name.',
          },
          { status: 409 }
        );
      }
    }
  }

  const { error: userInsertError } = await supabase.from('users').insert({
    id: authUser.id,
    role: data.role,
    full_name: data.full_name,
    gender: data.gender,
    email: authUser.email,
    phone: formattedPhone,
  });

  if (userInsertError) {
    if (userInsertError.code === '23505') {
      return NextResponse.json(
        { error: 'An account profile with this email or ID already exists.' },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: `Could not create user profile: ${userInsertError.message}` },
      { status: 500 }
    );
  }

  if (data.role === 'TEACHER') {
    return NextResponse.json(
      {
        ok: true,
        role: 'TEACHER',
        redirectTo: '/dashboard/teacher',
      },
      { status: 201 }
    );
  }

  if (data.role === 'HOD') {
    const normalizedSlug = buildDepartmentSlug(
      data.college_name,
      data.university_name,
      data.department_name
    );

    let createdDeptCode: string | null = null;
    let lastErrorMessage = 'Could not create department record.';
    let conflictError = false;

    for (let attempt = 0; attempt < MAX_CODE_GENERATION_ATTEMPTS; attempt += 1) {
      const deptCode = generateUpperAlphanumericCode(8);
      const { error: deptError } = await supabase.from('departments').insert({
        dept_code: deptCode,
        hod_id: authUser.id,
        college_name: data.college_name,
        university_name: data.university_name,
        department_name: data.department_name,
        normalized_slug: normalizedSlug,
      });

      if (!deptError) {
        createdDeptCode = deptCode;
        break;
      }

      lastErrorMessage = deptError.message;

      // Retry only on dept_code collision; abort on normalized_slug duplicate or other error.
      if (deptError.code === '23505') {
        if (deptError.message.includes('normalized_slug')) {
          conflictError = true;
          lastErrorMessage =
            'A department is already registered for this College, University, and Department Name.';
          break;
        }
        continue;
      }

      break;
    }

    if (!createdDeptCode) {
      await rollbackCreatedUser(authUser.id);
      return NextResponse.json(
        { error: lastErrorMessage },
        { status: conflictError ? 409 : 500 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        role: 'HOD',
        dept_code: createdDeptCode,
        redirectTo: '/dashboard/hod',
      },
      { status: 201 }
    );
  }

  // Role === 'STUDENT'
  const resolvedStreamName =
    data.stream_choice === 'SAME_AS_DEPARTMENT'
      ? data.department_name
      : data.custom_stream_name.trim();

  const { error: studentInsertError } = await supabase
    .from('student_profiles')
    .insert({
      user_id: authUser.id,
      college_name: data.college_name,
      university_name: data.university_name,
      department_name: data.department_name,
      stream_name: resolvedStreamName,
      academic_year: data.academic_year,
      semester_term: data.semester_term,
      class_roll_no: data.class_roll_no,
      registration_no: data.registration_no,
      admit_card_no: data.admit_card_no,
    });

  if (studentInsertError) {
    await rollbackCreatedUser(authUser.id);
    return NextResponse.json(
      { error: `Could not create student profile: ${studentInsertError.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      role: 'STUDENT',
      requiresPasskey: true,
      redirectTo: '/dashboard/student',
    },
    { status: 201 }
  );
}
