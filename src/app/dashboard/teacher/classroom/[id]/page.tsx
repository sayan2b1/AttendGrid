import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { DashboardHeader } from '@/components/dashboard/DashboardHeader';
import { TeacherClassroomDetailClient } from '@/components/teacher/TeacherClassroomDetailClient';
import { requirePageRole } from '@/lib/auth/session';
import { getTeacherClassroomDetailData } from '@/lib/data/dashboards';

async function TeacherClassroomDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ profile, supabase }, { id }] = await Promise.all([
    requirePageRole('TEACHER'),
    params,
  ]);

  const data = await getTeacherClassroomDetailData(supabase, profile.id, id);
  if (!data) {
    notFound();
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <DashboardHeader
        role={profile.role}
        fullName={profile.full_name}
        email={profile.email}
        homeHref="/dashboard/teacher"
      />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <TeacherClassroomDetailClient data={data} />
      </main>
    </div>
  );
}

export default function TeacherClassroomDetailPage(
  props: PageProps<'/dashboard/teacher/classroom/[id]'>
) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 p-8 dark:bg-slate-950">
          <div className="mx-auto h-48 max-w-6xl animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      }
    >
      <TeacherClassroomDetailContent params={props.params} />
    </Suspense>
  );
}
