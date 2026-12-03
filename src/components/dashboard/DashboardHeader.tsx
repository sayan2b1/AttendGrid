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
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3.5 py-2.5 sm:gap-3 sm:px-6 sm:py-3.5">
        <Link href={homeHref} className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
            <Grid3X3 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="truncate text-sm font-bold tracking-tight text-slate-900 sm:text-base dark:text-slate-100">
                AttendGrid
              </span>
              <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 sm:px-2 sm:text-xs dark:bg-slate-800 dark:text-slate-300">
                {role}
              </span>
            </div>
            <p className="truncate text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
              {fullName} <span className="hidden sm:inline">· {email}</span>
            </p>
          </div>
        </Link>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggle />
          <AccountSettingsModal email={email} role={role} />
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
