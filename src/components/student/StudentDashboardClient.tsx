'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  Calendar,
  CheckCheck,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { PasskeyBindingCard } from '@/components/onboarding/PasskeyBindingCard';
import { StudentScannerModal } from '@/components/StudentScannerModal';
import {
  formatYearAndSemester,
  getNextAcademicTerm,
} from '@/lib/academic/format';
import type { StudentDashboardData } from '@/lib/data/dashboards';

interface StudentDashboardClientProps {
  studentName: string;
  email: string;
  hasPasskey: boolean;
  data: StudentDashboardData;
}

const NOTIF_SEEN_STORAGE_KEY = 'attendgrid_student_notif_seen_at';
const NOTIF_SEEN_EVENT = 'attendgrid:notif-seen';

function subscribeNotifSeen(callback: () => void): () => void {
  window.addEventListener('storage', callback);
  window.addEventListener(NOTIF_SEEN_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(NOTIF_SEEN_EVENT, callback);
  };
}

function getNotifSeenSnapshot(): string | null {
  try {
    return window.localStorage.getItem(NOTIF_SEEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function getNotifSeenServerSnapshot(): string | null {
  return null;
}

export function StudentDashboardClient({
  studentName,
  email,
  hasPasskey,
  data,
}: StudentDashboardClientProps) {
  const router = useRouter();
  const {
    studentProfile,
    classrooms,
    upcomingClasses,
    notifications,
    hasPendingDeviceReset,
  } = data;

  const [classroomCode, setClassroomCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [confirmPromote, setConfirmPromote] = useState(false);
  const [promoting, setPromoting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [requestingReset, setRequestingReset] = useState(false);

  const lastSeenAt = useSyncExternalStore(
    subscribeNotifSeen,
    getNotifSeenSnapshot,
    getNotifSeenServerSnapshot
  );

  const nextTerm = studentProfile
    ? getNextAcademicTerm(
        studentProfile.academic_year,
        studentProfile.semester_term
      )
    : null;

  const unreadCount = notifications.filter((n) => {
    if (!lastSeenAt) {
      return true;
    }
    return new Date(n.created_at).getTime() > new Date(lastSeenAt).getTime();
  }).length;

  function handleMarkAllRead() {
    const latestTimestamp =
      notifications[0]?.created_at ?? new Date().toISOString();
    try {
      window.localStorage.setItem(NOTIF_SEEN_STORAGE_KEY, latestTimestamp);
      window.dispatchEvent(new Event(NOTIF_SEEN_EVENT));
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
  }

  async function handleJoinClassroom(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = classroomCode.trim().toUpperCase();

    if (!/^[A-Z0-9]{8}$/.test(cleaned)) {
      setErrorMessage(
        'Enter a valid 8-character uppercase alphanumeric Classroom ID.'
      );
      return;
    }

    setErrorMessage(null);
    setSuccessMessage(null);
    setJoining(true);

    try {
      const res = await fetch('/api/classrooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classroom_code: cleaned }),
      });

      const result = (await res.json()) as {
        ok?: boolean;
        classroom?: { subject_code: string; subject_name: string };
        error?: string;
      };

      if (!res.ok) {
        setErrorMessage(result.error ?? 'Could not join classroom.');
        setJoining(false);
        return;
      }

      setSuccessMessage(
        `Join request submitted for ${result.classroom?.subject_code ?? ''} — ${result.classroom?.subject_name ?? 'Classroom'}. Waiting for teacher approval.`
      );
      setClassroomCode('');
      setJoining(false);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error joining classroom.'
      );
      setJoining(false);
    }
  }

  async function handlePromoteSemester() {
    setErrorMessage(null);
    setSuccessMessage(null);
    setPromoting(true);

    try {
      const res = await fetch('/api/academic/promote', {
        method: 'POST',
      });
      const result = (await res.json()) as {
        fromTerm?: string;
        toTerm?: string;
        error?: string;
      };

      if (!res.ok) {
        setErrorMessage(result.error ?? 'Could not promote semester.');
        setPromoting(false);
        setConfirmPromote(false);
        return;
      }

      setSuccessMessage(
        `Promoted cleanly from ${result.fromTerm} to ${result.toTerm} without changing your roll or registration numbers.`
      );
      setPromoting(false);
      setConfirmPromote(false);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error promoting semester.'
      );
      setPromoting(false);
      setConfirmPromote(false);
    }
  }

  async function handleRequestDeviceReset() {
    setErrorMessage(null);
    setSuccessMessage(null);
    setRequestingReset(true);

    try {
      const res = await fetch('/api/webauthn/reset-request', {
        method: 'POST',
      });
      const result = (await res.json()) as {
        message?: string;
        error?: string;
      };

      if (!res.ok) {
        setErrorMessage(
          result.error ?? 'Could not submit device reset request.'
        );
        setRequestingReset(false);
        setConfirmReset(false);
        return;
      }

      setSuccessMessage(
        result.message ??
          'Device reset request sent to your classroom teachers.'
      );
      setRequestingReset(false);
      setConfirmReset(false);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Network error requesting device reset.'
      );
      setRequestingReset(false);
      setConfirmReset(false);
    }
  }

  const approvedClassroomsCount = classrooms.filter(
    (c) => c.enrollmentStatus === 'APPROVED'
  ).length;

  return (
    <div className="space-y-6">
      {/* Top Landing CTA (First Thing Visible) */}
      <StudentScannerModal
        hasPasskey={hasPasskey}
        hasApprovedClassrooms={approvedClassroomsCount > 0}
      />

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{successMessage}</span>
        </div>
      )}

      {!hasPasskey && (
        <div className="rounded-2xl border border-amber-200 bg-white p-6 shadow-xs">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>Device Passkey Required</span>
          </div>
          <p className="mb-4 text-sm text-slate-600">
            Bind your current smartphone with WebAuthn before marking live
            attendance.
          </p>
          <PasskeyBindingCard
            studentName={studentName}
            email={email}
            redirectOnSuccess={false}
          />
        </div>
      )}

      {/* Academic Summary + Promote Semester + Device Reset */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Welcome, {studentName}
            </h1>
            {studentProfile && (
              <p className="mt-1 text-sm text-slate-600">
                {studentProfile.college_name} · {studentProfile.stream_name} ·{' '}
                <strong className="text-slate-900">
                  {formatYearAndSemester(
                    studentProfile.academic_year,
                    studentProfile.semester_term
                  )}
                </strong>{' '}
                · Roll {studentProfile.class_roll_no}
              </p>
            )}
            {studentProfile && (
              <p className="mt-1 text-xs text-slate-500">
                Reg No: {studentProfile.registration_no} · Admit Card:{' '}
                {studentProfile.admit_card_no}
              </p>
            )}
          </div>

          {hasPasskey && (
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Passkey Device Bound</span>
            </span>
          )}
        </div>

        {/* Semester Rollover & Lost Phone Safeguards */}
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
          {studentProfile && nextTerm && (
            <>
              {confirmPromote ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                  <span className="font-medium text-slate-700">
                    Promote to{' '}
                    <strong>
                      {formatYearAndSemester(
                        nextTerm.academic_year,
                        nextTerm.semester_term
                      )}
                    </strong>
                    ?
                  </span>
                  <button
                    type="button"
                    disabled={promoting}
                    onClick={handlePromoteSemester}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1 font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {promoting && <Loader2 className="h-3 w-3 animate-spin" />}
                    <span>Confirm</span>
                  </button>
                  <button
                    type="button"
                    disabled={promoting}
                    onClick={() => setConfirmPromote(false)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmPromote(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
                >
                  <ArrowUpRight className="h-3.5 w-3.5 text-slate-600" />
                  <span>
                    Promote Semester (to{' '}
                    {formatYearAndSemester(
                      nextTerm.academic_year,
                      nextTerm.semester_term
                    )}
                    )
                  </span>
                </button>
              )}
            </>
          )}

          {hasPasskey &&
            (hasPendingDeviceReset ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-800">
                <Clock className="h-3.5 w-3.5" />
                <span>Device reset pending teacher approval</span>
              </span>
            ) : confirmReset ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs">
                <span className="font-medium text-amber-900">
                  Notify classroom teachers to unlock new phone binding?
                </span>
                <button
                  type="button"
                  disabled={requestingReset}
                  onClick={handleRequestDeviceReset}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                >
                  {requestingReset && (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  )}
                  <span>Confirm Reset Request</span>
                </button>
                <button
                  type="button"
                  disabled={requestingReset}
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-medium text-amber-800 hover:bg-amber-100"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
              >
                <Smartphone className="h-3.5 w-3.5 text-amber-700" />
                <span>Request Device Reset</span>
              </button>
            ))}
        </div>
      </section>

      {/* Upcoming Classes */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
          <Calendar className="h-5 w-5 text-slate-700" />
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Upcoming Classes ({upcomingClasses.length})
            </h2>
            <p className="text-xs text-slate-600">
              Chronological schedule across your joined classrooms.
            </p>
          </div>
        </div>

        {upcomingClasses.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            No upcoming classes scheduled right now.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {upcomingClasses.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-md bg-white px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
                    {item.subject_code}
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-800">
                    {item.scheduled_date} · {item.start_time.slice(0, 5)}
                    {item.end_time ? `–${item.end_time.slice(0, 5)}` : ''}
                  </span>
                </div>
                <p className="mt-2 text-sm font-bold text-slate-900">
                  {item.subject_name}
                </p>
                {item.topic && (
                  <p className="mt-0.5 text-xs text-slate-600">
                    Topic: {item.topic}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Join a Classroom */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2.5">
          <KeyRound className="h-5 w-5 text-slate-700" />
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Join a Classroom
            </h2>
            <p className="text-xs text-slate-600">
              Enter the 8-character Classroom ID shared by your teacher to
              request enrollment.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleJoinClassroom}
          className="mt-4 flex flex-col gap-3 sm:flex-row"
        >
          <input
            type="text"
            maxLength={8}
            value={classroomCode}
            onChange={(e) =>
              setClassroomCode(
                e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
              )
            }
            disabled={joining}
            placeholder="Enter 8-char Classroom ID (e.g. CS301X9A)"
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-mono text-sm uppercase tracking-wider text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          />
          <button
            type="submit"
            disabled={joining || classroomCode.trim().length !== 8}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {joining && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{joining ? 'Sending request…' : 'Request to Join'}</span>
          </button>
        </form>
      </section>

      {/* My Classrooms */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
          <BookOpen className="h-5 w-5 text-slate-700" />
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              My Classrooms ({classrooms.length})
            </h2>
            <p className="text-xs text-slate-600">
              Open any approved classroom to view the full attendance matrix and
              Red/Green eligibility percentages.
            </p>
          </div>
        </div>

        {classrooms.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            You have not requested to join any classrooms yet.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {classrooms.map((c) => (
              <div
                key={c.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded-md bg-white px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
                      {c.subject_code}
                    </span>

                    {c.enrollmentStatus === 'APPROVED' ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        Approved
                      </span>
                    ) : c.enrollmentStatus === 'PENDING' ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                        <Clock className="h-3 w-3" />
                        Pending Approval
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700">
                        <XCircle className="h-3 w-3" />
                        Rejected
                      </span>
                    )}
                  </div>

                  <h3 className="mt-2.5 text-base font-bold text-slate-900">
                    {c.subject_name}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600">
                    Teacher: <span className="font-medium">{c.teacherName}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {c.collegeName}
                    {c.departmentName ? ` · ${c.departmentName}` : ''}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                    <span className="rounded-md bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200">
                      {formatYearAndSemester(c.academic_year, c.semester_term)}
                    </span>
                    <span className="rounded-md bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200">
                      {c.stream_name}
                    </span>
                  </div>
                </div>

                {c.enrollmentStatus === 'APPROVED' && (
                  <div className="mt-4 border-t border-slate-200/70 pt-3">
                    <Link
                      href={`/dashboard/student/classroom/${c.id}`}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100"
                    >
                      <span>View Attendance Sheet</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Unified Notifications Feed */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <Bell className="h-5 w-5 text-slate-700" />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">
                  Notifications Feed
                </h2>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                    {unreadCount} new
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600">
                Schedule updates, classroom announcements, and department
                broadcasts.
              </p>
            </div>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <CheckCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        {notifications.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            No announcements yet.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {notifications.map((note) => {
              const isUnread =
                !lastSeenAt ||
                new Date(note.created_at).getTime() >
                  new Date(lastSeenAt).getTime();
              return (
                <li
                  key={note.id}
                  className={`py-3 ${isUnread ? 'bg-sky-50/40 px-3 -mx-3 rounded-xl' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {isUnread && (
                        <span className="h-2 w-2 rounded-full bg-sky-600" />
                      )}
                      <p className="text-sm font-semibold text-slate-900">
                        {note.title}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                        {note.target_scope}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {note.created_at.slice(0, 10)}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{note.message}</p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
