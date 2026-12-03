'use client';

import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Eraser,
  Loader2,
  Trash2,
  UserCog,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { UserRole } from '@/types/database';

interface AccountSettingsModalProps {
  email?: string | null;
  role?: UserRole | null;
}

type PendingAction = 'CLEAR_DATA' | 'DELETE_ACCOUNT' | null;

const ROLE_IMPACT_SUMMARY: Record<UserRole, string> = {
  HOD: 'Deletes your HoD profile, registered department (including its 8-character Department ID), faculty authorization links, all classrooms under your department, sessions, student attendance sheets, schedules, and broadcasts.',
  TEACHER:
    'Deletes your Teacher profile, all classrooms you created, live and completed sessions, attendance matrices, schedules, student enrollments inside your classrooms, and department links.',
  STUDENT:
    'Deletes your Student profile, academic details, classroom enrollments, attendance records, notification alerts, and bound WebAuthn passkey credentials.',
};

export function AccountSettingsModal({
  email = null,
  role = null,
}: AccountSettingsModalProps) {
  const [open, setOpen] = useState(false);
  const [resolvedEmail, setResolvedEmail] = useState<string | null>(email);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [confirmationText, setConfirmationText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleOpen() {
    setOpen(true);
    setPendingAction(null);
    setConfirmationText('');
    setErrorMessage(null);

    if (!resolvedEmail) {
      try {
        const supabase = createClient();
        const { data } = await supabase.auth.getUser();
        if (data.user?.email) {
          setResolvedEmail(data.user.email);
        }
      } catch {
        // Optional email display lookup failure can be ignored safely.
      }
    }
  }

  function handleClose() {
    if (submitting) {
      return;
    }
    setOpen(false);
    setPendingAction(null);
    setConfirmationText('');
    setErrorMessage(null);
  }

  function selectAction(action: Exclude<PendingAction, null>) {
    setPendingAction(action);
    setConfirmationText('');
    setErrorMessage(null);
  }

  const expectedKeyword =
    pendingAction === 'DELETE_ACCOUNT' ? 'DELETE' : 'CLEAR';
  const confirmationMatches =
    confirmationText.trim().toUpperCase() === expectedKeyword;

  async function handleConfirmSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pendingAction) {
      return;
    }

    if (!confirmationMatches) {
      setErrorMessage(`Type "${expectedKeyword}" to confirm this action.`);
      return;
    }

    setErrorMessage(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: pendingAction,
          confirmation: confirmationText.trim(),
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        redirectTo?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setErrorMessage(data.error ?? 'Failed to process account action.');
        setSubmitting(false);
        return;
      }

      try {
        window.localStorage.removeItem('attendgrid_student_notif_seen_at');
      } catch {
        // Ignore storage errors in restricted browsing modes.
      }

      const fallbackRedirect =
        pendingAction === 'DELETE_ACCOUNT' ? '/login' : '/onboarding';
      window.location.assign(data.redirectTo ?? fallbackRedirect);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Network error communicating with server.'
      );
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        aria-label="Account and data settings"
        title="Manage account & clear/delete data"
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-slate-900 sm:px-3 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
      >
        <UserCog className="h-4 w-4" />
        <span className="hidden md:inline">Account</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4 dark:bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-settings-title"
        >
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h2
                  id="account-settings-title"
                  className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100"
                >
                  Account &amp; Data Management
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {resolvedEmail ? resolvedEmail : 'Signed-in account'}
                  {role ? ` · Role: ${role}` : ' · Pending setup'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                aria-label="Close account settings"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                What will be removed:
              </p>
              <p className="mt-1">
                {role
                  ? ROLE_IMPACT_SUMMARY[role]
                  : 'Clears any saved account profile, passkey challenges, or associated records in PostgreSQL and Redis.'}
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="mt-5 space-y-3">
              {/* Option 1: Clear All Data (Keep Auth Login) */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-800/60 dark:bg-amber-950/30">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <h3 className="text-sm font-semibold text-amber-950 dark:text-amber-200">
                      Clear All Account Data
                    </h3>
                    <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-300/90">
                      Wipes all your AttendGrid profile &amp; database records
                      while keeping your login so you can start fresh.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => selectAction('CLEAR_DATA')}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-950/60"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    <span>Clear Data</span>
                  </button>
                </div>

                {pendingAction === 'CLEAR_DATA' && (
                  <form
                    onSubmit={handleConfirmSubmit}
                    className="mt-4 space-y-3 border-t border-amber-200/80 pt-3 dark:border-amber-800/50"
                  >
                    <label
                      htmlFor="confirm_account_clear"
                      className="block text-xs font-medium text-amber-950 dark:text-amber-200"
                    >
                      Type <code className="font-mono font-bold">CLEAR</code> to
                      permanently erase all data for this account:
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="confirm_account_clear"
                        type="text"
                        autoComplete="off"
                        value={confirmationText}
                        onChange={(e) => setConfirmationText(e.target.value)}
                        disabled={submitting}
                        placeholder="CLEAR"
                        className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-mono text-base uppercase text-slate-900 focus:border-amber-600 focus:outline-none sm:text-xs dark:border-amber-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                      <div className="flex shrink-0 gap-2">
                        <button
                          type="submit"
                          disabled={submitting || !confirmationMatches}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {submitting && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          )}
                          <span>Confirm Clear</span>
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => setPendingAction(null)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>

              {/* Option 2: Permanent Account Deletion */}
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-800/60 dark:bg-rose-950/30">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                      <h3 className="text-sm font-semibold text-rose-950 dark:text-rose-200">
                        Delete Account Permanently
                      </h3>
                    </div>
                    <p className="mt-0.5 text-xs text-rose-800 dark:text-rose-300/90">
                      Clears all data above and permanently deletes your login
                      account. This cannot be undone.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => selectAction('DELETE_ACCOUNT')}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Account</span>
                  </button>
                </div>

                {pendingAction === 'DELETE_ACCOUNT' && (
                  <form
                    onSubmit={handleConfirmSubmit}
                    className="mt-4 space-y-3 border-t border-rose-200/80 pt-3 dark:border-rose-800/50"
                  >
                    <label
                      htmlFor="confirm_account_delete"
                      className="block text-xs font-medium text-rose-950 dark:text-rose-200"
                    >
                      Type <code className="font-mono font-bold">DELETE</code>{' '}
                      to permanently delete your account and all data:
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="confirm_account_delete"
                        type="text"
                        autoComplete="off"
                        value={confirmationText}
                        onChange={(e) => setConfirmationText(e.target.value)}
                        disabled={submitting}
                        placeholder="DELETE"
                        className="w-full rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-mono text-base uppercase text-slate-900 focus:border-rose-600 focus:outline-none sm:text-xs dark:border-rose-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                      <div className="flex shrink-0 gap-2">
                        <button
                          type="submit"
                          disabled={submitting || !confirmationMatches}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {submitting && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          )}
                          <span>Confirm Delete</span>
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => setPendingAction(null)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
