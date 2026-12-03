import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { Grid3X3 } from 'lucide-react';
import { LoginForm } from '@/components/auth/LoginForm';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { getDashboardPathForRole, sanitizeNextPath } from '@/lib/auth/routing';
import { getAuthenticatedContext } from '@/lib/auth/session';

type LoginPageProps = {
  searchParams: Promise<{
    error?: string;
    next?: string;
  }>;
};

async function LoginContent({
  searchParams,
}: {
  searchParams: LoginPageProps['searchParams'];
}) {
  const [{ configured, authUser, profile }, resolvedParams] = await Promise.all([
    getAuthenticatedContext(),
    searchParams,
  ]);

  if (authUser) {
    if (!profile) {
      redirect('/onboarding');
    }
    redirect(getDashboardPathForRole(profile.role));
  }

  return (
    <LoginForm
      configured={configured}
      initialError={resolvedParams.error ?? null}
      nextPath={sanitizeNextPath(resolvedParams.next)}
    />
  );
}

function LoginSkeleton() {
  return (
    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="h-6 w-40 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
      <div className="mt-4 h-10 w-full animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
      <div className="mt-3 h-10 w-full animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
      <div className="mt-6 h-10 w-full animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
    </div>
  );
}

export default function LoginPage(props: LoginPageProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 dark:bg-slate-950">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3.5 py-2.5 sm:gap-3 sm:px-6 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
              <Grid3X3 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                AttendGrid
              </span>
              <span className="ml-2 hidden rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 sm:inline-block dark:bg-slate-800 dark:text-slate-300">
                College Attendance Portal
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            <span className="hidden text-xs font-medium text-slate-500 sm:inline dark:text-slate-400">
              HoD · Teacher · Student
            </span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-3.5 py-6 sm:px-6 sm:py-10">
        <Suspense fallback={<LoginSkeleton />}>
          <LoginContent searchParams={props.searchParams} />
        </Suspense>
      </main>
    </div>
  );
}
