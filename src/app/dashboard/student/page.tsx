import { Suspense } from 'react';
import { DashboardHeader } from '@/components/dashboard/DashboardHeader';
import { StudentDashboardClient } from '@/components/student/StudentDashboardClient';
import { requirePageRole } from '@/lib/auth/session';
import { getStudentDashboardData } from '@/lib/data/dashboards';

async function StudentDashboardContent() {
  const { profile, supabase } = await requirePageRole('STUDENT');
  const data = await getStudentDashboardData(supabase, profile.id);

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950">
      <DashboardHeader
        role={profile.role}
        fullName={profile.full_name}
        email={profile.email}
        homeHref="/dashboard/student"
      />
      <main className="mx-auto max-w-7xl px-3.5 py-5 sm:px-6 sm:py-8">
        <StudentDashboardClient
          studentName={profile.full_name}
          email={profile.email}
          hasPasskey={profile.hasPasskey}
          data={data}
        />
      </main>
    </div>
  );
}

export default function StudentDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-slate-50 p-4 sm:p-8 dark:bg-slate-950">
          <div className="mx-auto h-48 max-w-7xl animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      }
    >
      <StudentDashboardContent />
    </Suspense>
  );
}
