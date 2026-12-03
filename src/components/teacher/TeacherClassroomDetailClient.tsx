'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Megaphone,
  Table2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { AttendanceSpreadsheet } from '@/components/AttendanceSpreadsheet';
import { CopyCodeButton } from '@/components/CopyCodeButton';
import { TeacherAttendanceModal } from '@/components/TeacherAttendanceModal';
import { formatYearAndSemester } from '@/lib/academic/format';
import type { TeacherClassroomDetailData } from '@/lib/data/dashboards';

interface TeacherClassroomDetailClientProps {
  data: TeacherClassroomDetailData;
}

type DetailTab = 'attendance' | 'requests' | 'schedule';

export function TeacherClassroomDetailClient({
  data,
}: TeacherClassroomDetailClientProps) {
  const router = useRouter();
  const { classroom, department, enrollments, matrix, schedules, announcements } =
    data;

  const pendingEnrollments = enrollments.filter((e) => e.status === 'PENDING');
  const approvedEnrollments = enrollments.filter(
    (e) => e.status === 'APPROVED'
  );
  const rejectedEnrollments = enrollments.filter(
    (e) => e.status === 'REJECTED'
  );

  const [activeTab, setActiveTab] = useState<DetailTab>('attendance');
  const [busyStudentId, setBusyStudentId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Schedule form state
  const [scheduledDate, setScheduledDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [topic, setTopic] = useState('');
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [scheduleSuccess, setScheduleSuccess] = useState<string | null>(null);

  // Announcement form state
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [sendingAnn, setSendingAnn] = useState(false);
  const [annSuccess, setAnnSuccess] = useState<string | null>(null);

  async function handleEnrollmentAction(
    studentId: string,
    action: 'APPROVE' | 'REJECT'
  ) {
    setErrorMessage(null);
    setBusyStudentId(studentId);

    try {
      const res = await fetch('/api/teacher/enrollments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroom_id: classroom.id,
          student_id: studentId,
          action,
        }),
      });

      const result = (await res.json()) as { ok?: boolean; error?: string };

      if (!res.ok) {
        setErrorMessage(result.error ?? 'Could not update student enrollment.');
        setBusyStudentId(null);
        return;
      }

      setBusyStudentId(null);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error updating request.'
      );
      setBusyStudentId(null);
    }
  }

  async function handleCreateSchedule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setScheduleSuccess(null);

    if (!scheduledDate || !startTime) {
      setErrorMessage('Schedule Date and Start Time are required.');
      return;
    }

    setSavingSchedule(true);
    try {
      const res = await fetch('/api/schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroom_id: classroom.id,
          scheduled_date: scheduledDate,
          start_time: startTime,
          end_time: endTime,
          topic: topic.trim(),
        }),
      });

      const result = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMessage(result.error ?? 'Failed to schedule class.');
        setSavingSchedule(false);
        return;
      }

      setScheduleSuccess(
        'Class scheduled and enrolled students have been notified.'
      );
      setScheduledDate('');
      setStartTime('');
      setEndTime('');
      setTopic('');
      setSavingSchedule(false);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error creating schedule.'
      );
      setSavingSchedule(false);
    }
  }

  async function handlePostAnnouncement(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setErrorMessage(null);
    setAnnSuccess(null);

    if (annTitle.trim().length < 2 || annMessage.trim().length < 2) {
      setErrorMessage('Enter both an announcement title and message.');
      return;
    }

    setSendingAnn(true);
    try {
      const res = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target_scope: 'CLASSROOM',
          classroom_id: classroom.id,
          title: annTitle.trim(),
          message: annMessage.trim(),
        }),
      });

      const result = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMessage(result.error ?? 'Failed to send announcement.');
        setSendingAnn(false);
        return;
      }

      setAnnSuccess('Announcement broadcast to all enrolled students.');
      setAnnTitle('');
      setAnnMessage('');
      setSendingAnn(false);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error posting announcement.'
      );
      setSendingAnn(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href="/dashboard/teacher"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Teacher Dashboard</span>
        </Link>
      </div>

      {/* Classroom Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {classroom.subject_code}
              </span>
              <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {formatYearAndSemester(
                  classroom.academic_year,
                  classroom.semester_term
                )}
              </span>
              <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {classroom.stream_name}
              </span>
              {classroom.is_active ? (
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300">
                  Active
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200">
                  <Clock className="h-3 w-3" />
                  Awaiting HoD Approval
                </span>
              )}
            </div>
            <h1 className="mt-2.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
              {classroom.subject_name}
            </h1>
            {department && (
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {department.college_name} · {department.university_name} ·{' '}
                {department.department_name}
              </p>
            )}
          </div>

          <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:items-end">
            <TeacherAttendanceModal
              classroomId={classroom.id}
              subjectCode={classroom.subject_code}
              subjectName={classroom.subject_name}
              disabled={!classroom.is_active}
            />
            <div className="flex flex-col items-start gap-1 sm:items-end">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Share Classroom ID
              </span>
              <CopyCodeButton
                code={classroom.classroom_code}
                label="Classroom ID"
              />
            </div>
          </div>
        </div>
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

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Classroom sections"
        className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs sm:flex-wrap sm:gap-2 dark:border-slate-800 dark:bg-slate-900"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'attendance'}
          onClick={() => setActiveTab('attendance')}
          className={`inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-semibold transition sm:min-h-0 sm:px-4 ${
            activeTab === 'attendance'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
          }`}
        >
          <Table2 className="h-4 w-4" />
          <span>Attendance Sheet</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'requests'}
          onClick={() => setActiveTab('requests')}
          className={`inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-semibold transition sm:min-h-0 sm:px-4 ${
            activeTab === 'requests'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
          }`}
        >
          <UserCheck className="h-4 w-4" />
          <span>Pending Student Approvals</span>
          {pendingEnrollments.length > 0 && (
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                activeTab === 'requests'
                  ? 'bg-amber-400 text-slate-900'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200'
              }`}
            >
              {pendingEnrollments.length}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'schedule'}
          onClick={() => setActiveTab('schedule')}
          className={`inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-semibold transition sm:min-h-0 sm:px-4 ${
            activeTab === 'schedule'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
          }`}
        >
          <CalendarPlus className="h-4 w-4" />
          <span>Schedules &amp; Announcements</span>
        </button>
      </div>

      {/* Tab 1: Excel-Style Attendance Grid */}
      {activeTab === 'attendance' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Classroom Attendance Sheet
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Adjust the minimum attendance threshold, toggle individual{' '}
              <code className="font-mono">1</code>/<code className="font-mono">0</code>{' '}
              records, chat via WhatsApp, or export{' '}
              <code className="font-mono">.csv</code>.
            </p>
          </div>
          <AttendanceSpreadsheet matrix={matrix} editable showWhatsApp />
        </section>
      )}

      {/* Tab 2: Pending Student Approvals & Approved Roster */}
      {activeTab === 'requests' && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4 dark:border-slate-800">
              <UserCheck className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Pending Student Requests ({pendingEnrollments.length})
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Verify each student&apos;s Roll Number, Registration Number,
                  and Admit Card before approving individually.
                </p>
              </div>
            </div>

            {pendingEnrollments.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No pending student join requests right now.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {pendingEnrollments.map((item) => {
                  const isBusy = busyStudentId === item.student_id;
                  const sp = item.student_profile;
                  return (
                    <div
                      key={item.student_id}
                      className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {item.full_name}
                          </span>
                          {sp && (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              {formatYearAndSemester(
                                sp.academic_year,
                                sp.semester_term
                              )}
                            </span>
                          )}
                          {sp && (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              {sp.stream_name}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                          <span>
                            Roll No:{' '}
                            <strong className="text-slate-800 dark:text-slate-200">
                              {sp?.class_roll_no ?? 'N/A'}
                            </strong>
                          </span>
                          <span>
                            Reg No:{' '}
                            <strong className="text-slate-800 dark:text-slate-200">
                              {sp?.registration_no ?? 'N/A'}
                            </strong>
                          </span>
                          <span>
                            Admit Card:{' '}
                            <strong className="text-slate-800 dark:text-slate-200">
                              {sp?.admit_card_no ?? 'N/A'}
                            </strong>
                          </span>
                        </div>

                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {item.email} · {item.phone}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy || !classroom.is_active}
                          onClick={() =>
                            handleEnrollmentAction(item.student_id, 'APPROVE')
                          }
                          className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-0 sm:flex-none"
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
                          disabled={isBusy || !classroom.is_active}
                          onClick={() =>
                            handleEnrollmentAction(item.student_id, 'REJECT')
                          }
                          className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-0 sm:flex-none dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/50"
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

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4 dark:border-slate-800">
              <Users className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Approved Students ({approvedEnrollments.length})
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Only approved students appear in the attendance grid and can
                  mark live attendance.
                </p>
              </div>
            </div>

            {approvedEnrollments.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No approved students enrolled yet.
              </p>
            ) : (
              <>
                {/* Mobile card layout */}
                <div className="mt-4 space-y-2.5 md:hidden">
                  {approvedEnrollments.map((item) => (
                    <div
                      key={item.student_id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {item.full_name}
                        </span>
                        <span className="rounded-md bg-slate-200/80 px-2 py-0.5 font-mono font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                          Roll {item.student_profile?.class_roll_no ?? '—'}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-slate-600 dark:text-slate-400">
                        <span>
                          Reg:{' '}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {item.student_profile?.registration_no ?? '—'}
                          </strong>
                        </span>
                        <span>
                          Admit:{' '}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {item.student_profile?.admit_card_no ?? '—'}
                          </strong>
                        </span>
                        <span>
                          {item.student_profile
                            ? formatYearAndSemester(
                                item.student_profile.academic_year,
                                item.student_profile.semester_term
                              )
                            : '—'}
                        </span>
                        <span className="truncate">
                          {item.student_profile?.stream_name ?? '—'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Laptop/desktop table layout */}
                <div className="mt-4 hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="py-2.5 pr-4">Roll No</th>
                        <th className="py-2.5 pr-4">Student Name</th>
                        <th className="py-2.5 pr-4">Reg No</th>
                        <th className="py-2.5 pr-4">Admit Card</th>
                        <th className="py-2.5 pr-4">Term</th>
                        <th className="py-2.5">Stream</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs text-slate-700 dark:divide-slate-800 dark:text-slate-300">
                      {approvedEnrollments.map((item) => (
                        <tr key={item.student_id}>
                          <td className="py-3 pr-4 font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {item.student_profile?.class_roll_no ?? '—'}
                          </td>
                          <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">
                            {item.full_name}
                          </td>
                          <td className="py-3 pr-4">
                            {item.student_profile?.registration_no ?? '—'}
                          </td>
                          <td className="py-3 pr-4">
                            {item.student_profile?.admit_card_no ?? '—'}
                          </td>
                          <td className="py-3 pr-4">
                            {item.student_profile
                              ? formatYearAndSemester(
                                  item.student_profile.academic_year,
                                  item.student_profile.semester_term
                                )
                              : '—'}
                          </td>
                          <td className="py-3">
                            {item.student_profile?.stream_name ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {rejectedEnrollments.length > 0 && (
              <p className="mt-4 text-xs text-slate-400 dark:text-slate-500">
                {rejectedEnrollments.length} rejected request(s) archived.
              </p>
            )}
          </section>
        </div>
      )}

      {/* Tab 3: Schedule Creator & Classroom Announcements */}
      {activeTab === 'schedule' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Class Schedule Creator */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <CalendarPlus className="h-5 w-5 text-slate-700 dark:text-slate-300" />
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Schedule Class
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Automatically notifies all approved students in this
                  classroom.
                </p>
              </div>
            </div>

            {scheduleSuccess && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{scheduleSuccess}</span>
              </div>
            )}

            <form onSubmit={handleCreateSchedule} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="scheduled_date"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Date
                </label>
                <input
                  id="scheduled_date"
                  type="date"
                  required
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  disabled={savingSchedule || !classroom.is_active}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="start_time"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Start Time
                  </label>
                  <input
                    id="start_time"
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    disabled={savingSchedule || !classroom.is_active}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
                  />
                </div>
                <div>
                  <label
                    htmlFor="end_time"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    End Time (Optional)
                  </label>
                  <input
                    id="end_time"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    disabled={savingSchedule || !classroom.is_active}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="schedule_topic"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Topic (Optional)
                </label>
                <input
                  id="schedule_topic"
                  type="text"
                  maxLength={200}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  disabled={savingSchedule || !classroom.is_active}
                  placeholder="e.g. Deadlock Prevention & Banker's Algorithm"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400"
                />
              </div>

              <button
                type="submit"
                disabled={savingSchedule || !classroom.is_active}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
              >
                {savingSchedule && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Create Class Schedule</span>
              </button>
            </form>

            {schedules.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Upcoming Scheduled Sessions
                </h3>
                <ul className="mt-2 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                  {schedules.map((s) => (
                    <li key={s.id} className="py-2">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {s.scheduled_date} · {s.start_time.slice(0, 5)}
                        {s.end_time ? `–${s.end_time.slice(0, 5)}` : ''}
                      </span>
                      {s.topic && (
                        <p className="mt-0.5 text-slate-600 dark:text-slate-400">{s.topic}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Classroom Announcements */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <Megaphone className="h-5 w-5 text-slate-700 dark:text-slate-300" />
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Classroom Announcement
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Push custom updates to all students in{' '}
                  {classroom.subject_code}.
                </p>
              </div>
            </div>

            {annSuccess && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{annSuccess}</span>
              </div>
            )}

            <form onSubmit={handlePostAnnouncement} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="ann_title"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Title
                </label>
                <input
                  id="ann_title"
                  type="text"
                  required
                  maxLength={150}
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  disabled={sendingAnn || !classroom.is_active}
                  placeholder="e.g. Lab Assignment Deadline Extended"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400"
                />
              </div>

              <div>
                <label
                  htmlFor="ann_message"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Message
                </label>
                <textarea
                  id="ann_message"
                  rows={3}
                  required
                  maxLength={2000}
                  value={annMessage}
                  onChange={(e) => setAnnMessage(e.target.value)}
                  disabled={sendingAnn || !classroom.is_active}
                  placeholder="Write your announcement for the class…"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400"
                />
              </div>

              <button
                type="submit"
                disabled={sendingAnn || !classroom.is_active}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
              >
                {sendingAnn && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Send Announcement</span>
              </button>
            </form>

            {announcements.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Recent Classroom Announcements
                </h3>
                <ul className="mt-2 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                  {announcements.map((a) => (
                    <li key={a.id} className="py-2">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{a.title}</p>
                      <p className="mt-0.5 text-slate-600 dark:text-slate-400">{a.message}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
