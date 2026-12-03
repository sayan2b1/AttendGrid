import Link from 'next/link';
import { Grid3X3 } from 'lucide-react';
import { AccountSettingsModal } from '@/components/AccountSettingsModal';
import { SignOutButton } from '@/components/SignOutButton';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import type { UserRole } from '@/types/database';

interface DashboardHeaderProps {
  role: UserRole;
  fullName: string;
  email: string;
  homeHref: string;
}

export function DashboardHeader({
  role,
  fullName,
  email,
  homeHref,
}: DashboardHeaderProps) {
  return (
    <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        <Link href={homeHref} className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
            <Grid3X3 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                AttendGrid
              </span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {role}
              </span>
            </div>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {fullName} · {email}
            </p>
          </div>
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          <AccountSettingsModal email={email} role={role} />
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
