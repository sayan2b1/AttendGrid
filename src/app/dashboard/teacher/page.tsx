import { Suspense } from 'react';
import { DashboardHeader } from '@/components/dashboard/DashboardHeader';
import { TeacherDashboardClient } from '@/components/teacher/TeacherDashboardClient';
import { requirePageRole } from '@/lib/auth/session';
import { getTeacherDashboardData } from '@/lib/data/dashboards';

async function TeacherDashboardContent() {
  const { profile, supabase } = await requirePageRole('TEACHER');
  const data = await getTeacherDashboardData(supabase, profile.id);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <DashboardHeader
        role={profile.role}
        fullName={profile.full_name}
        email={profile.email}
        homeHref="/dashboard/teacher"
      />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <TeacherDashboardClient
          teacherName={profile.full_name}
          classrooms={data.classrooms}
          deviceResetRequests={data.deviceResetRequests}
        />
      </main>
    </div>
  );
}

export default function TeacherDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 p-8 dark:bg-slate-950">
          <div className="mx-auto h-48 max-w-6xl animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      }
    >
      <TeacherDashboardContent />
    </Suspense>
  );
}
