import { NextResponse } from 'next/server';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { queryHodExplorer } from '@/lib/data/hodExplorer';

/**
 * Cascading HoD Record Explorer endpoint:
 * Stream -> Student Name (or All) -> Year -> Semester -> Subject.
 */
export async function GET(request: Request) {
  const auth = await requireApiUser(['HOD']);
  if (!auth.ok) {
    return auth.response;
  }

  const { searchParams } = new URL(request.url);
  const data = await queryHodExplorer(auth.supabase, auth.profile.id, {
    stream: searchParams.get('stream') ?? undefined,
    student_id: searchParams.get('student_id') ?? undefined,
    year: searchParams.get('year') ?? undefined,
    semester: searchParams.get('semester') ?? undefined,
    classroom_id: searchParams.get('classroom_id') ?? undefined,
  });

  return NextResponse.json(data);
}
