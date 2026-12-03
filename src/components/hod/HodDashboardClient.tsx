'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowUpRight,
  Bell,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  Loader2,
  Megaphone,
  RotateCcw,
  ShieldBan,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { CopyCodeButton } from '@/components/CopyCodeButton';
import { HodRecordExplorer } from '@/components/hod/HodRecordExplorer';
import {
  ACADEMIC_YEAR_OPTIONS,
  formatYearAndSemester,
  getNextAcademicTerm,
  SEMESTER_TERM_OPTIONS,
} from '@/lib/academic/format';
import type { HodDashboardData } from '@/lib/data/dashboards';
import type { HodExplorerResponse } from '@/lib/data/hodExplorer';
import type {
  AcademicYear,
  NotificationTargetScope,
  SemesterTerm,
  TeacherDepartmentStatus,
} from '@/types/database';

interface HodDashboardClientProps {
  hodName: string;
  data: HodDashboardData;
  initialExplorer: HodExplorerResponse;
}

interface DeleteClassroomActionProps {
  classroomId: string;
  confirming: boolean;
  isDeleting: boolean;
  onRequestConfirm: (classroomId: string) => void;
  onCancelConfirm: () => void;
  onConfirmDelete: (classroomId: string) => void;
}

function DeleteClassroomAction({
  classroomId,
  confirming,
  isDeleting,
  onRequestConfirm,
  onCancelConfirm,
  onConfirmDelete,
}: DeleteClassroomActionProps) {
  if (confirming) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          disabled={isDeleting}
          onClick={() => onConfirmDelete(classroomId)}
          className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60 sm:min-h-0 sm:px-2.5"
        >
          {isDeleting && <Loader2 className="h-3 w-3 animate-spin" />}
          <span>Confirm</span>
        </button>
        <button
          type="button"
          disabled={isDeleting}
          onClick={onCancelConfirm}
          className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 sm:min-h-0 sm:px-2.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
        >
          Cancel
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onRequestConfirm(classroomId)}
      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 sm:min-h-0 sm:px-2.5 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/50"
    >
      <Trash2 className="h-3.5 w-3.5" />
      <span>Delete</span>
    </button>
  );
}

export function HodDashboardClient({
  hodName,
  data,
  initialExplorer,
}: HodDashboardClientProps) {
  const router = useRouter();
  const { department, teachers, classrooms, notifications } = data;

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Scoped notification broadcaster state
  const [broadcastScope, setBroadcastScope] =
    useState<NotificationTargetScope>('DEPARTMENT');
  const [broadcastStream, setBroadcastStream] = useState<string>(
    initialExplorer.options.streams[0] ?? ''
  );
  const [broadcastClassroomId, setBroadcastClassroomId] = useState<string>(
    classrooms[0]?.id ?? ''
  );
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [broadcastSuccess, setBroadcastSuccess] = useState<string | null>(null);

  // Cohort semester promotion state
  const [promoteStream, setPromoteStream] = useState<string>('ALL');
  const [promoteYear, setPromoteYear] = useState<AcademicYear>(1);
  const [promoteSemester, setPromoteSemester] = useState<SemesterTerm>(1);
  const [promotingCohort, setPromotingCohort] = useState(false);
  const [promoteSuccess, setPromoteSuccess] = useState<string | null>(null);

  if (!department) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-white p-4 shadow-xs sm:p-6 dark:border-amber-800/60 dark:bg-slate-900">
        <h1 className="text-lg font-semibold text-amber-900 dark:text-amber-200">
          No Department Found
        </h1>
        <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">
          Your HoD account does not have a registered department record yet.
        </p>
      </div>
    );
  }

  const departmentId = department.id;
  const pendingTeachers = teachers.filter((t) => t.status === 'PENDING');
  const managedTeachers = teachers.filter((t) => t.status !== 'PENDING');
  const streamOptions = Array.from(
    new Set(classrooms.map((c) => c.stream_name))
  ).sort((a, b) => a.localeCompare(b));

  async function handleTeacherApproval(
    teacherId: string,
    action: 'APPROVE' | 'REJECT'
  ) {
    setErrorMessage(null);
    setBusyKey(`approve:${teacherId}`);

    try {
      const res = await fetch('/api/hod/teachers/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          department_id: departmentId,
          teacher_id: teacherId,
          action,
        }),
      });

      const result = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMessage(
          result.error ?? 'Failed to process teacher approval request.'
        );
        setBusyKey(null);
        return;
      }

      setBusyKey(null);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error approving teacher.'
      );
      setBusyKey(null);
    }
  }

  async function handleToggleRevoke(
    teacherId: string,
    nextStatus: Extract<TeacherDepartmentStatus, 'REVOKED' | 'APPROVED'>
  ) {
    setErrorMessage(null);
    setBusyKey(`revoke:${teacherId}`);

    try {
      const res = await fetch('/api/hod/teachers/revoke', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          department_id: departmentId,
          teacher_id: teacherId,
          status: nextStatus,
        }),
      });

      const result = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMessage(
          result.error ?? 'Failed to update teacher authorization.'
        );
        setBusyKey(null);
        return;
      }

      setBusyKey(null);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error updating teacher.'
      );
      setBusyKey(null);
    }
  }

  async function handleDeleteClassroom(classroomId: string) {
    setErrorMessage(null);
    setBusyKey(`delete:${classroomId}`);

    try {
      const res = await fetch(`/api/hod/classrooms/${classroomId}`, {
        method: 'DELETE',
      });

      const result = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMessage(result.error ?? 'Failed to delete classroom.');
        setBusyKey(null);
        return;
      }

      setConfirmDeleteId(null);
      setBusyKey(null);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error deleting classroom.'
      );
      setBusyKey(null);
    }
  }

  async function handleBroadcast(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setBroadcastSuccess(null);

    if (broadcastTitle.trim().length < 2 || broadcastMessage.trim().length < 2) {
      setErrorMessage('Enter both a notification title and message.');
      return;
    }

    if (broadcastScope === 'STREAM' && !broadcastStream.trim()) {
      setErrorMessage('Select a Stream for STREAM-scoped broadcasts.');
      return;
    }

    if (broadcastScope === 'CLASSROOM' && !broadcastClassroomId) {
      setErrorMessage('Select a Classroom for CLASSROOM-scoped broadcasts.');
      return;
    }

    setSendingBroadcast(true);
    try {
      const res = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target_scope: broadcastScope,
          department_id: departmentId,
          stream_name:
            broadcastScope === 'STREAM' ? broadcastStream.trim() : undefined,
          classroom_id:
            broadcastScope === 'CLASSROOM' ? broadcastClassroomId : undefined,
          title: broadcastTitle.trim(),
          message: broadcastMessage.trim(),
        }),
      });

      const result = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMessage(result.error ?? 'Failed to send broadcast.');
        setSendingBroadcast(false);
        return;
      }

      setBroadcastSuccess('Notification broadcast sent successfully.');
      setBroadcastTitle('');
      setBroadcastMessage('');
      setSendingBroadcast(false);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error sending broadcast.'
      );
      setSendingBroadcast(false);
    }
  }

  const nextCohortTerm = getNextAcademicTerm(promoteYear, promoteSemester);

  async function handlePromoteCohort(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setPromoteSuccess(null);

    if (!nextCohortTerm) {
      setErrorMessage('Cannot promote students beyond 4th Year 2nd Sem.');
      return;
    }

    setPromotingCohort(true);
    try {
      const res = await fetch('/api/academic/promote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stream_name: promoteStream,
          academic_year: promoteYear,
          semester_term: promoteSemester,
        }),
      });

      const result = (await res.json()) as {
        promotedCount?: number;
        fromTerm?: string;
        toTerm?: string;
        error?: string;
      };

      if (!res.ok) {
        setErrorMessage(result.error ?? 'Failed to promote student cohort.');
        setPromotingCohort(false);
        return;
      }

      setPromoteSuccess(
        `Promoted ${result.promotedCount ?? 0} student(s) from ${result.fromTerm} to ${result.toTerm}.`
      );
      setPromotingCohort(false);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error promoting cohort.'
      );
      setPromotingCohort(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Department Header Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3 sm:gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white sm:h-11 sm:w-11 dark:bg-slate-100 dark:text-slate-900">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Head of Department · {hodName}
              </p>
              <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
                {department.department_name}
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {department.college_name} · {department.university_name}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-start gap-1 sm:items-end">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              8-Character Department ID
            </span>
            <CopyCodeButton
              code={department.dept_code}
              label="Department ID"
            />
          </div>
        </div>
      </section>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Cascading Hierarchical Record Explorer */}
      <HodRecordExplorer initialExplorer={initialExplorer} />

      {/* Pending Teacher Approval Queue */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4 dark:border-slate-800">
          <UserCheck className="h-5 w-5 text-amber-600 dark:text-amber-400" />
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Pending Teacher Approvals ({pendingTeachers.length})
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              First-time faculty in your department require approval before
              their classrooms become active.
            </p>
          </div>
        </div>

        {pendingTeachers.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No pending teacher requests right now.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {pendingTeachers.map((teacher) => {
              const isBusy = busyKey === `approve:${teacher.teacher_id}`;
              return (
                <div
                  key={teacher.teacher_id}
                  className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {teacher.full_name}
                      </span>
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200">
                        PENDING
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {teacher.email} · {teacher.phone}
                    </p>
                    {teacher.pendingClassrooms.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {teacher.pendingClassrooms.map((c) => (
                          <span
                            key={c.id}
                            className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            {c.subject_code} — {c.subject_name} (
                            {formatYearAndSemester(
                              c.academic_year,
                              c.semester_term
                            )}
                            )
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        handleTeacherApproval(teacher.teacher_id, 'APPROVE')
                      }
                      className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60 sm:min-h-0 sm:flex-none"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      <span>Approve</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        handleTeacherApproval(teacher.teacher_id, 'REJECT')
                      }
                      className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60 sm:min-h-0 sm:flex-none dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/50"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Faculty Directory */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4 dark:border-slate-800">
          <Users className="h-5 w-5 text-slate-700 dark:text-slate-300" />
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Faculty Directory ({managedTeachers.length})
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Revoke or restore a teacher&apos;s permission to create new
              classrooms in this department.
            </p>
          </div>
        </div>

        {managedTeachers.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No approved or revoked faculty members yet.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {managedTeachers.map((teacher) => {
              const isBusy = busyKey === `revoke:${teacher.teacher_id}`;
              const isRevoked = teacher.status === 'REVOKED';
              return (
                <div
                  key={teacher.teacher_id}
                  className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {teacher.full_name}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                          isRevoked
                            ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                        }`}
                      >
                        {teacher.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {teacher.email} · {teacher.totalClassrooms} classroom(s)
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      handleToggleRevoke(
                        teacher.teacher_id,
                        isRevoked ? 'APPROVED' : 'REVOKED'
                      )
                    }
                    className={`inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:opacity-60 sm:min-h-0 sm:w-auto ${
                      isRevoked
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/50'
                        : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/50'
                    }`}
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : isRevoked ? (
                      <RotateCcw className="h-3.5 w-3.5" />
                    ) : (
                      <ShieldBan className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {isRevoked ? 'Restore Access' : 'Revoke Access'}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Department Classrooms Table */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4 dark:border-slate-800">
          <BookOpen className="h-5 w-5 text-slate-700 dark:text-slate-300" />
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Department Classrooms ({classrooms.length})
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Inspect all classrooms under {department.department_name} or
              permanently remove obsolete classrooms.
            </p>
          </div>
        </div>

        {classrooms.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No classrooms created in this department yet.
          </p>
        ) : (
          <>
            {/* Mobile card layout */}
            <div className="mt-4 space-y-3 md:hidden">
              {classrooms.map((c) => {
                const isDeleting = busyKey === `delete:${c.id}`;
                const confirming = confirmDeleteId === c.id;
                return (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {c.subject_name}
                        </p>
                        <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {c.subject_code}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                          c.is_active
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200'
                        }`}
                      >
                        {c.is_active ? 'Active' : 'Pending'}
                      </span>
                    </div>

                    <div className="mt-2.5 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <p>
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {c.teacher_name}
                        </span>{' '}
                        · {c.teacher_email}
                      </p>
                      <p>
                        {formatYearAndSemester(
                          c.academic_year,
                          c.semester_term
                        )}{' '}
                        · {c.stream_name}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                      <CopyCodeButton
                        code={c.classroom_code}
                        label="Classroom ID"
                      />
                      <DeleteClassroomAction
                        classroomId={c.id}
                        confirming={confirming}
                        isDeleting={isDeleting}
                        onRequestConfirm={setConfirmDeleteId}
                        onCancelConfirm={() => setConfirmDeleteId(null)}
                        onConfirmDelete={handleDeleteClassroom}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Laptop/desktop table layout */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2.5 pr-4">Subject</th>
                    <th className="py-2.5 pr-4">Code</th>
                    <th className="py-2.5 pr-4">Teacher</th>
                    <th className="py-2.5 pr-4">Term &amp; Stream</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs text-slate-700 dark:divide-slate-800 dark:text-slate-300">
                  {classrooms.map((c) => {
                    const isDeleting = busyKey === `delete:${c.id}`;
                    const confirming = confirmDeleteId === c.id;
                    return (
                      <tr key={c.id}>
                        <td className="py-3 pr-4">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {c.subject_name}
                          </div>
                          <div className="font-mono text-slate-500 dark:text-slate-400">
                            {c.subject_code}
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <CopyCodeButton
                            code={c.classroom_code}
                            label="Classroom ID"
                          />
                        </td>
                        <td className="py-3 pr-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {c.teacher_name}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {c.teacher_email}
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <div>
                            {formatYearAndSemester(
                              c.academic_year,
                              c.semester_term
                            )}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {c.stream_name}
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                              c.is_active
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200'
                            }`}
                          >
                            {c.is_active ? 'Active' : 'Pending'}
                          </span>
                        </td>
                        <td className="py-3 text-right">
                          <DeleteClassroomAction
                            classroomId={c.id}
                            confirming={confirming}
                            isDeleting={isDeleting}
                            onRequestConfirm={setConfirmDeleteId}
                            onCancelConfirm={() => setConfirmDeleteId(null)}
                            onConfirmDelete={handleDeleteClassroom}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Targeted Notification Broadcaster & Recent Alerts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <Megaphone className="h-5 w-5 text-slate-700 dark:text-slate-300" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Targeted Notification Broadcaster
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Push announcements to the entire department, a specific stream,
                or a single classroom.
              </p>
            </div>
          </div>

          {broadcastSuccess && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{broadcastSuccess}</span>
            </div>
          )}

          <form onSubmit={handleBroadcast} className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="hod_broadcast_scope"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Target Audience
              </label>
              <select
                id="hod_broadcast_scope"
                value={broadcastScope}
                onChange={(e) =>
                  setBroadcastScope(e.target.value as NotificationTargetScope)
                }
                disabled={sendingBroadcast}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
              >
                <option value="DEPARTMENT">Entire Department</option>
                <option value="STREAM">Specific Stream</option>
                <option value="CLASSROOM">Specific Classroom</option>
              </select>
            </div>

            {broadcastScope === 'STREAM' && (
              <div>
                <label
                  htmlFor="hod_broadcast_stream"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Select Stream
                </label>
                <select
                  id="hod_broadcast_stream"
                  value={broadcastStream}
                  onChange={(e) => setBroadcastStream(e.target.value)}
                  disabled={sendingBroadcast}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
                >
                  {streamOptions.length === 0 ? (
                    <option value="">No streams available yet</option>
                  ) : (
                    streamOptions.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            {broadcastScope === 'CLASSROOM' && (
              <div>
                <label
                  htmlFor="hod_broadcast_classroom"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Select Classroom
                </label>
                <select
                  id="hod_broadcast_classroom"
                  value={broadcastClassroomId}
                  onChange={(e) => setBroadcastClassroomId(e.target.value)}
                  disabled={sendingBroadcast}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
                >
                  {classrooms.length === 0 ? (
                    <option value="">No classrooms available yet</option>
                  ) : (
                    classrooms.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.subject_code} — {c.subject_name} ({c.classroom_code})
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="hod_broadcast_title"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Title
              </label>
              <input
                id="hod_broadcast_title"
                type="text"
                required
                maxLength={150}
                value={broadcastTitle}
                onChange={(e) => setBroadcastTitle(e.target.value)}
                disabled={sendingBroadcast}
                placeholder="e.g. Internal Assessment Schedule Notice"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400"
              />
            </div>

            <div>
              <label
                htmlFor="hod_broadcast_msg"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Message
              </label>
              <textarea
                id="hod_broadcast_msg"
                rows={3}
                required
                maxLength={2000}
                value={broadcastMessage}
                onChange={(e) => setBroadcastMessage(e.target.value)}
                disabled={sendingBroadcast}
                placeholder="Write your announcement…"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400"
              />
            </div>

            <button
              type="submit"
              disabled={sendingBroadcast}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              {sendingBroadcast && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Publish Broadcast</span>
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <Bell className="h-4 w-4 text-slate-700 dark:text-slate-300" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Recent Department Alerts ({notifications.length})
            </h2>
          </div>
          {notifications.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No department alerts or broadcasts yet.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {notifications.map((note) => (
                <li key={note.id} className="py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {note.title}
                    </p>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {note.target_scope}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    {note.message}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Semester Promotion Rollover Utility */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4 dark:border-slate-800">
          <ArrowUpRight className="h-5 w-5 text-slate-700 dark:text-slate-300" />
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Promote Semester (Cohort Rollover)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Advance enrolled students from one academic term to the next
              without changing registration or roll numbers.
            </p>
          </div>
        </div>

        {promoteSuccess && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{promoteSuccess}</span>
          </div>
        )}

        <form
          onSubmit={handlePromoteCohort}
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div>
            <label
              htmlFor="hod_promote_stream"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Stream
            </label>
            <select
              id="hod_promote_stream"
              value={promoteStream}
              onChange={(e) => setPromoteStream(e.target.value)}
              disabled={promotingCohort}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-medium text-slate-900 focus:border-slate-900 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
            >
              <option value="ALL">All Streams</option>
              {streamOptions.map((streamName) => (
                <option key={streamName} value={streamName}>
                  {streamName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="hod_promote_year"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Current Year
            </label>
            <select
              id="hod_promote_year"
              value={promoteYear}
              onChange={(e) =>
                setPromoteYear(Number(e.target.value) as AcademicYear)
              }
              disabled={promotingCohort}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-medium text-slate-900 focus:border-slate-900 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
            >
              {ACADEMIC_YEAR_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="hod_promote_sem"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Current Semester
            </label>
            <select
              id="hod_promote_sem"
              value={promoteSemester}
              onChange={(e) =>
                setPromoteSemester(Number(e.target.value) as SemesterTerm)
              }
              disabled={promotingCohort}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-medium text-slate-900 focus:border-slate-900 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
            >
              {SEMESTER_TERM_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={promotingCohort || !nextCohortTerm}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              {promotingCohort ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowUpRight className="h-3.5 w-3.5" />
              )}
              <span>
                {nextCohortTerm
                  ? `Promote to ${formatYearAndSemester(
                      nextCohortTerm.academic_year,
                      nextCohortTerm.semester_term
                    )}`
                  : 'Final Term Reached'}
              </span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
