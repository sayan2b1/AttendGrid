import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { Grid3X3, UserCheck } from 'lucide-react';
import { AccountSettingsModal } from '@/components/AccountSettingsModal';
import { SignOutButton } from '@/components/SignOutButton';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { OnboardingFlow } from '@/components/onboarding/OnboardingFlow';
import { PasskeyBindingCard } from '@/components/onboarding/PasskeyBindingCard';
import { getDashboardPathForRole } from '@/lib/auth/routing';
import { getAuthenticatedContext } from '@/lib/auth/session';

function extractDefaultName(
  metadata: Record<string, unknown> | undefined
): string {
  if (!metadata) {
    return '';
  }
  const candidate = metadata.full_name ?? metadata.name;
  return typeof candidate === 'string' ? candidate : '';
}

async function OnboardingGate() {
  const { configured, authUser, profile, profileError } =
    await getAuthenticatedContext();

  if (!configured || !authUser) {
    redirect('/login');
  }

  if (profileError) {
    return (
      <div className="w-full max-w-xl rounded-2xl border border-rose-200 bg-white p-6 shadow-sm dark:border-rose-800/60 dark:bg-slate-900">
        <h1 className="text-lg font-semibold text-rose-900 dark:text-rose-200">
          Database Profile Lookup Failed
        </h1>
        <p className="mt-2 text-sm text-rose-700 dark:text-rose-300">{profileError}</p>
        <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
          Ensure{' '}
          <code className="font-mono">
            supabase/migrations/001_initial_schema.sql
          </code>{' '}
          has been applied to your Supabase database.
        </p>
      </div>
    );
  }

  // If a student finished Step 2 (profile saved) before binding a passkey, keep them on device binding.
  if (profile && profile.role === 'STUDENT' && !profile.hasPasskey) {
    return (
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
          <UserCheck className="h-3.5 w-3.5" />
          <span>Step 3 of 3 · Passkey Device Binding</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Finish Binding Your Smartphone
        </h1>
        <p className="mt-1 mb-6 text-sm text-slate-600 dark:text-slate-400">
          Your academic profile is saved. Complete WebAuthn device binding to
          activate your Student Dashboard.
        </p>
        <PasskeyBindingCard
          studentName={profile.full_name}
          email={profile.email}
        />
      </div>
    );
  }

  if (profile) {
    redirect(getDashboardPathForRole(profile.role));
  }

  return (
    <OnboardingFlow
      email={authUser.email ?? ''}
      defaultFullName={extractDefaultName(
        authUser.user_metadata as Record<string, unknown> | undefined
      )}
    />
  );
}

export default function OnboardingPage() {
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
                Account Setup
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggle />
            <AccountSettingsModal />
            <SignOutButton />
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-3.5 py-6 sm:px-6 sm:py-10">
        <Suspense
          fallback={
            <div className="h-96 w-full max-w-2xl animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          }
        >
          <OnboardingGate />
        </Suspense>
      </main>
    </div>
  );
}
