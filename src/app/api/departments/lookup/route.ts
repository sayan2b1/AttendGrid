import { NextResponse } from 'next/server';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { hasSupabaseServiceRoleEnv } from '@/lib/supabase/env';
import { createAdminClient } from '@/lib/supabase/server';

/**
 * Looks up a registered department by its exact 8-character HoD Department ID code
 * so teachers can auto-fill and lock institution details during classroom creation.
 */
export async function GET(request: Request) {
  const auth = await requireApiUser(['TEACHER']);
  if (!auth.ok) {
    return auth.response;
  }

  if (!hasSupabaseServiceRoleEnv()) {
    return NextResponse.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY is required for department lookup.' },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const deptCode = (searchParams.get('dept_code') ?? '').trim().toUpperCase();

  if (!/^[A-Z0-9]{8}$/.test(deptCode)) {
    return NextResponse.json(
      { error: 'Department ID code must be 8 uppercase alphanumeric characters.' },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: department, error } = await admin
    .from('departments')
    .select('id, dept_code, college_name, university_name, department_name')
    .eq('dept_code', deptCode)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Department lookup failed: ${error.message}` },
      { status: 500 }
    );
  }

  if (!department) {
    return NextResponse.json(
      { error: 'No department found with that 8-character Department ID code.' },
      { status: 404 }
    );
  }

  const { data: teacherLink } = await admin
    .from('department_teachers')
    .select('status')
    .eq('department_id', department.id)
    .eq('teacher_id', auth.profile.id)
    .maybeSingle();

  return NextResponse.json({
    department,
    teacherStatus: teacherLink?.status ?? null,
  });
}
