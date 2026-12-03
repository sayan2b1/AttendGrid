'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Loader2,
  Megaphone,
  Plus,
  Smartphone,
  Users,
} from 'lucide-react';
import { CopyCodeButton } from '@/components/CopyCodeButton';
import { TeacherAttendanceModal } from '@/components/TeacherAttendanceModal';
import { CreateClassroomModal } from '@/components/teacher/CreateClassroomModal';
import { formatYearAndSemester } from '@/lib/academic/format';
import type {
  TeacherClassroomCardData,
  TeacherDeviceResetItem,
} from '@/lib/data/dashboards';

interface TeacherDashboardClientProps {
  teacherName: string;
  classrooms: TeacherClassroomCardData[];
  deviceResetRequests: TeacherDeviceResetItem[];
}

export function TeacherDashboardClient({
  teacherName,
  classrooms,
  deviceResetRequests,
}: TeacherDashboardClientProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);

  const activeClassrooms = classrooms.filter((c) => c.is_active);
  const [selectedClassroomId, setSelectedClassroomId] = useState<string>(
    activeClassrooms[0]?.id ?? ''
  );
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [sendingAnn, setSendingAnn] = useState(false);
  const [annSuccess, setAnnSuccess] = useState<string | null>(null);

  const [busyResetStudentId, setBusyResetStudentId] = useState<string | null>(
    null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleApproveDeviceReset(studentId: string) {
    setErrorMessage(null);
    setBusyResetStudentId(studentId);

    try {
      const res = await fetch('/api/webauthn/reset-request', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ student_id: studentId }),
      });

      const result = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMessage(
          result.error ?? 'Failed to approve student device reset.'
        );
        setBusyResetStudentId(null);
        return;
      }

      setBusyResetStudentId(null);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error approving reset.'
      );
      setBusyResetStudentId(null);
    }
  }

  async function handleSendAnnouncement(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setErrorMessage(null);
    setAnnSuccess(null);

    const targetClassroomId =
      selectedClassroomId || activeClassrooms[0]?.id || '';
    if (!targetClassroomId) {
      setErrorMessage('Select an active classroom first.');
      return;
    }

    if (annTitle.trim().length < 2 || annMessage.trim().length < 2) {
      setErrorMessage('Enter both a notification title and message.');
      return;
    }

    setSendingAnn(true);
    try {
      const res = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target_scope: 'CLASSROOM',
          classroom_id: targetClassroomId,
          title: annTitle.trim(),
          message: annMessage.trim(),
        }),
      });

      const result = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMessage(result.error ?? 'Failed to send notification.');
        setSendingAnn(false);
        return;
      }

      setAnnSuccess('Notification sent to all approved students in classroom.');
      setAnnTitle('');
      setAnnMessage('');
      setSendingAnn(false);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error sending notification.'
      );
      setSendingAnn(false);
    }
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            Welcome, {teacherName}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Create classrooms across departments, manage student enrollment
            requests, and track attendance.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 sm:w-auto dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
        >
          <Plus className="h-4 w-4" />
          <span>Create a Classroom</span>
        </button>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Pending Student Device Reset Requests */}
      {deviceResetRequests.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-white p-6 shadow-xs dark:border-amber-800/60 dark:bg-slate-900">
          <div className="flex items-center gap-2.5 border-b border-amber-100 pb-4 dark:border-amber-900/40">
            <Smartphone className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Device Reset Requests ({deviceResetRequests.length})
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Students below reported losing or replacing their phone.
                Approving clears their passkey so they can bind their new phone.
              </p>
            </div>
          </div>

          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {deviceResetRequests.map((req) => {
              const isBusy = busyResetStudentId === req.student_id;
              return (
                <div
                  key={req.student_id}
                  className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {req.full_name}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        Roll {req.class_roll_no}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {req.email} · {req.phone}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleApproveDeviceReset(req.student_id)}
                    className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60 sm:w-auto"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    <span>Approve Device Reset</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {classrooms.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <BookOpen className="mx-auto h-10 w-10 text-slate-400 dark:text-slate-500" />
          <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
            No classrooms created yet
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Click &ldquo;Create a Classroom&rdquo; and enter your HoD&apos;s
            8-character Department ID or institution details to get started.
          </p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
          >
            <Plus className="h-4 w-4" />
            <span>Create Your First Classroom</span>
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {classrooms.map((classroom) => (
              <div
                key={classroom.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {classroom.subject_code}
                    </span>
                    {classroom.is_active ? (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300">
                        Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200">
                        <Clock className="h-3 w-3" />
                        Pending HoD Approval
                      </span>
                    )}
                  </div>

                  <h2 className="mt-3 text-lg font-bold text-slate-900 dark:text-slate-100">
                    {classroom.subject_name}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    {classroom.department?.college_name ?? 'Institution'} ·{' '}
                    {classroom.department?.department_name ?? ''}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {formatYearAndSemester(
                        classroom.academic_year,
                        classroom.semester_term
                      )}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {classroom.stream_name}
                    </span>
                  </div>
                </div>

                <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Classroom ID</span>
                    <CopyCodeButton
                      code={classroom.classroom_code}
                      label="Classroom ID"
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                      <span>{classroom.approvedCount} Approved</span>
                    </span>
                    {classroom.pendingCount > 0 && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-200">
                        {classroom.pendingCount} Pending
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {classroom.is_active && (
                      <TeacherAttendanceModal
                        classroomId={classroom.id}
                        subjectCode={classroom.subject_code}
                        subjectName={classroom.subject_name}
                      />
                    )}
                    <Link
                      href={`/dashboard/teacher/classroom/${classroom.id}`}
                      className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <span>Manage</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {activeClassrooms.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4 dark:border-slate-800">
                <Megaphone className="h-5 w-5 text-slate-700 dark:text-slate-300" />
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    Send Classroom Notification
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Push an announcement to all approved students in a specific
                    classroom.
                  </p>
                </div>
              </div>

              {annSuccess && (
                <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{annSuccess}</span>
                </div>
              )}

              <form onSubmit={handleSendAnnouncement} className="mt-4 space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="teacher_ann_classroom"
                      className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Classroom
                    </label>
                    <select
                      id="teacher_ann_classroom"
                      value={selectedClassroomId || activeClassrooms[0]?.id}
                      onChange={(e) => setSelectedClassroomId(e.target.value)}
                      disabled={sendingAnn}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
                    >
                      {activeClassrooms.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.subject_code} — {c.subject_name} ({c.classroom_code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="teacher_ann_title"
                      className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Title
                    </label>
                    <input
                      id="teacher_ann_title"
                      type="text"
                      required
                      maxLength={150}
                      value={annTitle}
                      onChange={(e) => setAnnTitle(e.target.value)}
                      disabled={sendingAnn}
                      placeholder="e.g. Lab Assessment Tomorrow"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="teacher_ann_message"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Message
                  </label>
                  <textarea
                    id="teacher_ann_message"
                    rows={2}
                    required
                    maxLength={2000}
                    value={annMessage}
                    onChange={(e) => setAnnMessage(e.target.value)}
                    disabled={sendingAnn}
                    placeholder="Write your announcement for students…"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={sendingAnn}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 sm:w-auto dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                  >
                    {sendingAnn && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>Push Classroom Notification</span>
                  </button>
                </div>
              </form>
            </section>
          )}
        </>
      )}

      <CreateClassroomModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
      />
    </div>
  );
}
