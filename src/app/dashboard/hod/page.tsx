import { Suspense } from 'react';
import { DashboardHeader } from '@/components/dashboard/DashboardHeader';
import { HodDashboardClient } from '@/components/hod/HodDashboardClient';
import { requirePageRole } from '@/lib/auth/session';
import { getHodDashboardData } from '@/lib/data/dashboards';
import { queryHodExplorer } from '@/lib/data/hodExplorer';

async function HodDashboardContent() {
  const { profile, supabase } = await requirePageRole('HOD');
  const [data, initialExplorer] = await Promise.all([
    getHodDashboardData(supabase, profile.id),
    queryHodExplorer(supabase, profile.id),
  ]);

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950">
      <DashboardHeader
        role={profile.role}
        fullName={profile.full_name}
        email={profile.email}
        homeHref="/dashboard/hod"
      />
      <main className="mx-auto max-w-7xl px-3.5 py-5 sm:px-6 sm:py-8">
        <HodDashboardClient
          hodName={profile.full_name}
          data={data}
          initialExplorer={initialExplorer}
        />
      </main>
    </div>
  );
}

export default function HodDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-slate-50 p-4 sm:p-8 dark:bg-slate-950">
          <div className="mx-auto h-48 max-w-7xl animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      }
    >
      <HodDashboardContent />
    </Suspense>
  );
}
