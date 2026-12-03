'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Search,
  Unlock,
  X,
} from 'lucide-react';
import {
  ACADEMIC_YEAR_OPTIONS,
  formatYearAndSemester,
  SEMESTER_TERM_OPTIONS,
} from '@/lib/academic/format';
import type {
  AcademicYear,
  SemesterTerm,
  TeacherDepartmentStatus,
} from '@/types/database';

interface CreateClassroomModalProps {
  open: boolean;
  onClose: () => void;
}

interface LookedUpDepartment {
  id: string;
  dept_code: string;
  college_name: string;
  university_name: string;
  department_name: string;
}

export function CreateClassroomModal({
  open,
  onClose,
}: CreateClassroomModalProps) {
  const router = useRouter();

  const [deptCode, setDeptCode] = useState('');
  const [lockedDept, setLockedDept] = useState<LookedUpDepartment | null>(null);
  const [teacherDeptStatus, setTeacherDeptStatus] =
    useState<TeacherDepartmentStatus | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const [collegeName, setCollegeName] = useState('');
  const [universityName, setUniversityName] = useState('');
  const [departmentName, setDepartmentName] = useState('');

  const [streamChoice, setStreamChoice] = useState<
    'SAME_AS_DEPARTMENT' | 'OTHER'
  >('SAME_AS_DEPARTMENT');
  const [customStreamName, setCustomStreamName] = useState('');
  const [academicYear, setAcademicYear] = useState<AcademicYear>(1);
  const [semesterTerm, setSemesterTerm] = useState<SemesterTerm>(1);
  const [subjectCode, setSubjectCode] = useState('');
  const [subjectName, setSubjectName] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    classroomCode: string;
    isActive: boolean;
  } | null>(null);

  if (!open) {
    return null;
  }

  function resetForm() {
    setDeptCode('');
    setLockedDept(null);
    setTeacherDeptStatus(null);
    setCollegeName('');
    setUniversityName('');
    setDepartmentName('');
    setStreamChoice('SAME_AS_DEPARTMENT');
    setCustomStreamName('');
    setAcademicYear(1);
    setSemesterTerm(1);
    setSubjectCode('');
    setSubjectName('');
    setErrorMessage(null);
    setCreatedResult(null);
  }

  function handleClose() {
    if (submitting) {
      return;
    }
    resetForm();
    onClose();
  }

  function handleUnlockDepartment() {
    setLockedDept(null);
    setTeacherDeptStatus(null);
    setDeptCode('');
    setCollegeName('');
    setUniversityName('');
    setDepartmentName('');
    setErrorMessage(null);
  }

  async function handleLookupDeptCode() {
    const cleaned = deptCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{8}$/.test(cleaned)) {
      setErrorMessage(
        'Enter the 8-character uppercase alphanumeric HoD Department ID code.'
      );
      return;
    }

    setErrorMessage(null);
    setLookingUp(true);

    try {
      const res = await fetch(
        `/api/departments/lookup?dept_code=${encodeURIComponent(cleaned)}`
      );
      const data = (await res.json()) as {
        department?: LookedUpDepartment;
        teacherStatus?: TeacherDepartmentStatus | null;
        error?: string;
      };

      if (!res.ok || !data.department) {
        setErrorMessage(
          data.error ?? 'Could not find a department with that code.'
        );
        setLookingUp(false);
        return;
      }

      setLockedDept(data.department);
      setTeacherDeptStatus(data.teacherStatus ?? null);
      setCollegeName(data.department.college_name);
      setUniversityName(data.department.university_name);
      setDepartmentName(data.department.department_name);
      setLookingUp(false);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Department lookup failed.'
      );
      setLookingUp(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    if (
      !lockedDept &&
      deptCode.trim().length > 0 &&
      !/^[A-Z0-9]{8}$/.test(deptCode.trim().toUpperCase())
    ) {
      setErrorMessage(
        'Either clear the Department ID box or enter a valid 8-character Department ID code.'
      );
      return;
    }

    if (!lockedDept && deptCode.trim().length === 0) {
      if (
        collegeName.trim().length < 2 ||
        universityName.trim().length < 2 ||
        departmentName.trim().length < 2
      ) {
        setErrorMessage(
          'Enter College Name, Affiliated University Name, and Department Name (or look up an 8-character HoD Department ID).'
        );
        return;
      }
    }

    if (streamChoice === 'OTHER' && customStreamName.trim().length < 2) {
      setErrorMessage('Enter a custom Stream Name (at least 2 characters).');
      return;
    }

    if (!subjectCode.trim() || subjectName.trim().length < 2) {
      setErrorMessage('Enter both Subject Code and Subject / Course Name.');
      return;
    }

    setSubmitting(true);

    try {
      const res = await fetch('/api/classrooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dept_code: lockedDept
            ? lockedDept.dept_code
            : deptCode.trim().toUpperCase(),
          college_name: collegeName.trim(),
          university_name: universityName.trim(),
          department_name: departmentName.trim(),
          stream_choice: streamChoice,
          custom_stream_name:
            streamChoice === 'OTHER' ? customStreamName.trim() : '',
          academic_year: academicYear,
          semester_term: semesterTerm,
          subject_code: subjectCode.trim(),
          subject_name: subjectName.trim(),
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        classroom?: { classroom_code: string; is_active: boolean };
        error?: string;
      };

      if (!res.ok || !data.classroom) {
        setErrorMessage(data.error ?? 'Failed to create classroom.');
        setSubmitting(false);
        return;
      }

      setCreatedResult({
        classroomCode: data.classroom.classroom_code,
        isActive: data.classroom.is_active,
      });
      setSubmitting(false);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error creating classroom.'
      );
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4 dark:bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-classroom-title"
    >
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-7 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h2
              id="create-classroom-title"
              className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100"
            >
              Create a Classroom
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Link via the HoD&apos;s 8-character Department ID or enter
              institution details manually.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {createdResult ? (
          <div className="mt-5 space-y-5">
            <div
              className={`rounded-xl border p-4 ${
                createdResult.isActive
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200'
                  : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200'
              }`}
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <h3 className="text-sm font-semibold">
                    {createdResult.isActive
                      ? 'Classroom Created & Active Immediately'
                      : 'Classroom Created — Pending HoD Approval'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed">
                    {createdResult.isActive
                      ? 'Because you are already approved in this department, students can join immediately using the Classroom ID below.'
                      : 'This is your first classroom in this department. An approval alert has been sent to the HoD; once approved, this classroom will activate automatically.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center dark:border-slate-800 dark:bg-slate-950/60">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                8-Character Classroom ID Code
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold tracking-[0.25em] text-slate-900 dark:text-slate-100">
                {createdResult.classroomCode}
              </p>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleClose}
                className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-5" noValidate>
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Fast Path: 8-char HoD Department ID */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="dept_code"
                  className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-200"
                >
                  <KeyRound className="h-4 w-4 text-slate-600 dark:text-slate-400" />
                  <span>HoD Department ID (Fast Path)</span>
                </label>
                {lockedDept && (
                  <button
                    type="button"
                    onClick={handleUnlockDepartment}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    <span>Clear &amp; Enter Manually</span>
                  </button>
                )}
              </div>

              <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                <input
                  id="dept_code"
                  type="text"
                  maxLength={8}
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  value={deptCode}
                  onChange={(e) =>
                    setDeptCode(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
                    )
                  }
                  readOnly={Boolean(lockedDept)}
                  placeholder="e.g. CSE84K2P"
                  className={`w-full rounded-xl border px-3.5 py-2 font-mono text-base uppercase tracking-wider focus:outline-none sm:text-sm ${
                    lockedDept
                      ? 'cursor-not-allowed border-emerald-300 bg-emerald-50/70 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200'
                      : 'border-slate-300 bg-white text-slate-900 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20'
                  }`}
                />
                {!lockedDept && (
                  <button
                    type="button"
                    onClick={handleLookupDeptCode}
                    disabled={lookingUp || deptCode.trim().length !== 8}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                  >
                    {lookingUp ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Search className="h-4 w-4" />
                    )}
                    <span>Lookup</span>
                  </button>
                )}
              </div>

              {lockedDept && (
                <div className="mt-2.5 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Institution fields auto-filled and locked.{' '}
                    {teacherDeptStatus === 'APPROVED'
                      ? 'You are already approved in this department.'
                      : teacherDeptStatus === 'REVOKED'
                        ? 'Your access in this department is currently revoked.'
                        : 'First classroom here — HoD approval will be requested.'}
                  </span>
                </div>
              )}
            </div>

            {/* Institution Fields (Locked when dept_code looked up; manual fallback otherwise) */}
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="classroom_college"
                  className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  College Name
                </label>
                <input
                  id="classroom_college"
                  type="text"
                  required
                  maxLength={150}
                  value={collegeName}
                  onChange={(e) => setCollegeName(e.target.value)}
                  readOnly={Boolean(lockedDept)}
                  disabled={submitting}
                  placeholder="Enter exact College Name"
                  className={`w-full rounded-xl border px-3.5 py-2 text-base focus:outline-none sm:text-sm ${
                    lockedDept
                      ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400'
                      : 'border-slate-300 bg-white text-slate-900 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20'
                  }`}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="classroom_university"
                    className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Affiliated University Name
                  </label>
                  <input
                    id="classroom_university"
                    type="text"
                    required
                    maxLength={150}
                    value={universityName}
                    onChange={(e) => setUniversityName(e.target.value)}
                    readOnly={Boolean(lockedDept)}
                    disabled={submitting}
                    placeholder="Enter Affiliated University"
                    className={`w-full rounded-xl border px-3.5 py-2 text-base focus:outline-none sm:text-sm ${
                      lockedDept
                        ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400'
                        : 'border-slate-300 bg-white text-slate-900 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20'
                    }`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="classroom_department"
                    className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Department Name
                  </label>
                  <input
                    id="classroom_department"
                    type="text"
                    required
                    maxLength={120}
                    value={departmentName}
                    onChange={(e) => setDepartmentName(e.target.value)}
                    readOnly={Boolean(lockedDept)}
                    disabled={submitting}
                    placeholder="Enter Department Name"
                    className={`w-full rounded-xl border px-3.5 py-2 text-base focus:outline-none sm:text-sm ${
                      lockedDept
                        ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400'
                        : 'border-slate-300 bg-white text-slate-900 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20'
                    }`}
                  />
                </div>
              </div>
            </div>

            {/* Course Metadata */}
            <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div>
                <label
                  htmlFor="classroom_stream_choice"
                  className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Stream Name
                </label>
                <select
                  id="classroom_stream_choice"
                  value={streamChoice}
                  onChange={(e) =>
                    setStreamChoice(
                      e.target.value as 'SAME_AS_DEPARTMENT' | 'OTHER'
                    )
                  }
                  disabled={submitting}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
                >
                  <option value="SAME_AS_DEPARTMENT">Same as department</option>
                  <option value="OTHER">Other</option>
                </select>
                {streamChoice === 'SAME_AS_DEPARTMENT' &&
                  departmentName.trim() && (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Stream will be stored as:{' '}
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {departmentName.trim()}
                      </span>
                    </p>
                  )}
              </div>

              {streamChoice === 'OTHER' && (
                <div>
                  <label
                    htmlFor="classroom_custom_stream"
                    className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Custom Stream Name
                  </label>
                  <input
                    id="classroom_custom_stream"
                    type="text"
                    required
                    maxLength={120}
                    value={customStreamName}
                    onChange={(e) => setCustomStreamName(e.target.value)}
                    disabled={submitting}
                    placeholder="e.g. Data Science"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="classroom_year"
                    className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Academic Year
                  </label>
                  <select
                    id="classroom_year"
                    value={academicYear}
                    onChange={(e) =>
                      setAcademicYear(Number(e.target.value) as AcademicYear)
                    }
                    disabled={submitting}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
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
                    htmlFor="classroom_sem"
                    className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Semester
                  </label>
                  <select
                    id="classroom_sem"
                    value={semesterTerm}
                    onChange={(e) =>
                      setSemesterTerm(Number(e.target.value) as SemesterTerm)
                    }
                    disabled={submitting}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
                  >
                    {SEMESTER_TERM_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                Formatted Term:{' '}
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {formatYearAndSemester(academicYear, semesterTerm)}
                </span>
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="subject_code"
                    className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Subject Code
                  </label>
                  <input
                    id="subject_code"
                    type="text"
                    required
                    maxLength={30}
                    value={subjectCode}
                    onChange={(e) => setSubjectCode(e.target.value)}
                    disabled={submitting}
                    placeholder="e.g. CS501"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="subject_name"
                    className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Subject / Course Name
                  </label>
                  <input
                    id="subject_name"
                    type="text"
                    required
                    maxLength={120}
                    value={subjectName}
                    onChange={(e) => setSubjectName(e.target.value)}
                    disabled={submitting}
                    placeholder="e.g. Operating Systems"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2.5 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-end sm:gap-3 dark:border-slate-800">
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 sm:w-auto dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{submitting ? 'Creating…' : 'Create Classroom'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
