import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getDashboardPathForRole } from '@/lib/auth/routing';
import { getAuthenticatedContext } from '@/lib/auth/session';

async function HomeAuthGate() {
  const { configured, authUser, profile, profileError } =
    await getAuthenticatedContext();

  if (!configured || !authUser) {
    redirect('/login');
  }

  if (profileError) {
    redirect(`/login?error=${encodeURIComponent(profileError)}`);
  }

  if (!profile) {
    redirect('/onboarding');
  }

  redirect(getDashboardPathForRole(profile.role));
  return null;
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-sm font-medium text-slate-700 shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
            <Loader2 className="h-4 w-4 animate-spin text-slate-900 dark:text-slate-100" />
            <span>Restoring your AttendGrid session…</span>
          </div>
        </main>
      }
    >
      <HomeAuthGate />
    </Suspense>
  );
}
