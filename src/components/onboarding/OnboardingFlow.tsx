'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  GraduationCap,
  Loader2,
  Lock,
  Shield,
  UserCheck,
} from 'lucide-react';
import {
  ACADEMIC_YEAR_OPTIONS,
  COUNTRY_CODE_OPTIONS,
  formatYearAndSemester,
  GENDER_OPTIONS,
  SEMESTER_TERM_OPTIONS,
} from '@/lib/academic/format';
import { PasskeyBindingCard } from '@/components/onboarding/PasskeyBindingCard';
import type { AcademicYear, SemesterTerm, UserRole } from '@/types/database';

interface OnboardingFlowProps {
  email: string;
  defaultFullName?: string;
}

type StreamChoice = 'SAME_AS_DEPARTMENT' | 'OTHER';

const ROLE_CARDS: ReadonlyArray<{
  role: UserRole;
  title: string;
  description: string;
  icon: typeof GraduationCap;
}> = [
  {
    role: 'STUDENT',
    title: 'Student',
    description:
      'Join classrooms by code, mark live attendance via QR + passkey, and view sheets.',
    icon: GraduationCap,
  },
  {
    role: 'TEACHER',
    title: 'Teacher',
    description:
      'Teach across colleges/universities, run live QR sessions, and manage enrollments.',
    icon: BookOpen,
  },
  {
    role: 'HOD',
    title: 'Head of Department (HoD)',
    description:
      'Register your department, generate an 8-char Department ID, and oversee faculty.',
    icon: Shield,
  },
];

export function OnboardingFlow({
  email,
  defaultFullName = '',
}: OnboardingFlowProps) {
  const router = useRouter();

  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Common fields (Step 1)
  const [role, setRole] = useState<UserRole>('STUDENT');
  const [fullName, setFullName] = useState(defaultFullName);
  const [gender, setGender] = useState<(typeof GENDER_OPTIONS)[number]>('Male');
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneNumber, setPhoneNumber] = useState('');

  // Institution fields (HoD & Student)
  const [collegeName, setCollegeName] = useState('');
  const [universityName, setUniversityName] = useState('');
  const [departmentName, setDepartmentName] = useState('');

  // Student-only fields
  const [streamChoice, setStreamChoice] = useState<StreamChoice>(
    'SAME_AS_DEPARTMENT'
  );
  const [customStreamName, setCustomStreamName] = useState('');
  const [academicYear, setAcademicYear] = useState<AcademicYear>(1);
  const [semesterTerm, setSemesterTerm] = useState<SemesterTerm>(1);
  const [classRollNo, setClassRollNo] = useState('');
  const [registrationNo, setRegistrationNo] = useState('');
  const [admitCardNo, setAdmitCardNo] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const totalSteps = role === 'STUDENT' ? 3 : 2;
  const formattedAcademicTerm = formatYearAndSemester(
    academicYear,
    semesterTerm
  );

  function validateStep1(): string | null {
    if (fullName.trim().length < 2) {
      return 'Full Name must be at least 2 characters.';
    }
    const digits = phoneNumber.replace(/\D/g, '');
    if (digits.length < 6 || digits.length > 15) {
      return 'Enter a valid phone number containing 6 to 15 digits.';
    }
    return null;
  }

  function handleNextFromStep1() {
    const err = validateStep1();
    if (err) {
      setErrorMessage(err);
      return;
    }
    setErrorMessage(null);
    setStep(2);
  }

  function validateStep2(): string | null {
    if (role === 'TEACHER') {
      return null;
    }

    if (collegeName.trim().length < 2) {
      return 'College Name must be at least 2 characters.';
    }
    if (universityName.trim().length < 2) {
      return 'Affiliated University Name must be at least 2 characters.';
    }
    if (departmentName.trim().length < 2) {
      return 'Department Name must be at least 2 characters.';
    }

    if (role === 'STUDENT') {
      if (streamChoice === 'OTHER' && customStreamName.trim().length < 2) {
        return 'Enter your custom Stream Name (at least 2 characters).';
      }
      if (!classRollNo.trim()) {
        return 'Class Roll Number is required.';
      }
      if (!registrationNo.trim()) {
        return 'College Registration Number is required.';
      }
      if (!admitCardNo.trim()) {
        return 'Student ID / Admit Card Roll Number is required.';
      }
    }

    return null;
  }

  async function handleSubmitProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const step1Error = validateStep1();
    if (step1Error) {
      setErrorMessage(step1Error);
      setStep(1);
      return;
    }

    const step2Error = validateStep2();
    if (step2Error) {
      setErrorMessage(step2Error);
      return;
    }

    setErrorMessage(null);
    setSubmitting(true);

    const cleanedDigits = phoneNumber.replace(/\D/g, '');

    const payload =
      role === 'TEACHER'
        ? {
            role: 'TEACHER' as const,
            full_name: fullName.trim(),
            gender,
            country_code: countryCode,
            phone_number: cleanedDigits,
          }
        : role === 'HOD'
          ? {
              role: 'HOD' as const,
              full_name: fullName.trim(),
              gender,
              country_code: countryCode,
              phone_number: cleanedDigits,
              college_name: collegeName.trim(),
              university_name: universityName.trim(),
              department_name: departmentName.trim(),
            }
          : {
              role: 'STUDENT' as const,
              full_name: fullName.trim(),
              gender,
              country_code: countryCode,
              phone_number: cleanedDigits,
              college_name: collegeName.trim(),
              university_name: universityName.trim(),
              department_name: departmentName.trim(),
              stream_choice: streamChoice,
              custom_stream_name:
                streamChoice === 'OTHER' ? customStreamName.trim() : '',
              academic_year: academicYear,
              semester_term: semesterTerm,
              class_roll_no: classRollNo.trim(),
              registration_no: registrationNo.trim(),
              admit_card_no: admitCardNo.trim(),
            };

    try {
      const response = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const result = (await response.json()) as {
        ok?: boolean;
        error?: string;
        requiresPasskey?: boolean;
        redirectTo?: string;
      };

      if (!response.ok) {
        if (response.status === 409 && result.redirectTo) {
          router.replace(result.redirectTo);
          router.refresh();
          return;
        }
        setErrorMessage(result.error ?? 'Failed to save your onboarding profile.');
        setSubmitting(false);
        return;
      }

      if (role === 'STUDENT' && result.requiresPasskey) {
        setSubmitting(false);
        setStep(3);
        return;
      }

      router.replace(result.redirectTo ?? '/dashboard/teacher');
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Network error while saving onboarding profile.'
      );
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-6">
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            <UserCheck className="h-3.5 w-3.5" />
            <span>
              Step {step} of {totalSteps}
            </span>
          </span>

          <div className="flex items-center gap-1.5" aria-hidden="true">
            {Array.from({ length: totalSteps }, (_, idx) => {
              const stepNum = idx + 1;
              const isActive = stepNum === step;
              const isDone = stepNum < step;
              return (
                <span
                  key={stepNum}
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold transition ${
                    isDone
                      ? 'bg-emerald-600 text-white'
                      : isActive
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {isDone ? <Check className="h-3.5 w-3.5" /> : stepNum}
                </span>
              );
            })}
          </div>
        </div>

        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {step === 1
            ? 'Set up your AttendGrid profile'
            : step === 2
              ? role === 'HOD'
                ? 'Department & Institution Details'
                : role === 'TEACHER'
                  ? 'Confirm Teacher Profile'
                  : 'Academic & Enrollment Details'
              : 'Bind Smartphone Passkey'}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {step === 1
            ? 'Select your role and confirm your contact details.'
            : step === 2
              ? role === 'HOD'
                ? 'Register the department you head to generate a unique 8-character Department ID.'
                : role === 'TEACHER'
                  ? 'Review your faculty details before opening your dashboard.'
                  : 'Provide your college academic details and roll numbers.'
              : 'Final step: lock your student account to your physical smartphone.'}
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-5">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Select Your Role
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {ROLE_CARDS.map((card) => {
                const Icon = card.icon;
                const selected = role === card.role;
                return (
                  <button
                    key={card.role}
                    type="button"
                    onClick={() => setRole(card.role)}
                    className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                      selected
                        ? 'border-slate-900 bg-slate-900 text-white shadow-xs dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon
                      className={`h-5 w-5 ${
                        selected
                          ? 'text-white dark:text-slate-900'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    />
                    <span className="mt-2.5 text-sm font-semibold">
                      {card.title}
                    </span>
                    <span
                      className={`mt-1 text-xs leading-relaxed ${
                        selected
                          ? 'text-slate-300 dark:text-slate-600'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {card.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="full_name"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Full Name
              </label>
              <input
                id="full_name"
                type="text"
                required
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
              />
            </div>

            <div>
              <label
                htmlFor="gender"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Gender
              </label>
              <select
                id="gender"
                value={gender}
                onChange={(e) =>
                  setGender(e.target.value as (typeof GENDER_OPTIONS)[number])
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
              >
                {GENDER_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="email"
              className="mb-1.5 flex items-center justify-between text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              <span>Email ID</span>
              <span className="inline-flex items-center gap-1 text-xs font-normal text-slate-500 dark:text-slate-400">
                <Lock className="h-3 w-3" />
                Locked to signed-in account
              </span>
            </label>
            <input
              id="email"
              type="email"
              value={email}
              readOnly
              aria-readonly="true"
              className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-sm text-slate-600 focus:outline-none dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400"
            />
          </div>

          <div>
            <label
              htmlFor="phone_number"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Phone Number (WhatsApp)
            </label>
            <div className="flex gap-2">
              <select
                aria-label="Country code"
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="w-28 shrink-0 rounded-xl border border-slate-300 bg-white px-2.5 py-2.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:w-36 sm:px-3 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
              >
                {COUNTRY_CODE_OPTIONS.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </select>
              <input
                id="phone_number"
                type="tel"
                inputMode="numeric"
                required
                maxLength={15}
                value={phoneNumber}
                onChange={(e) =>
                  setPhoneNumber(e.target.value.replace(/\D/g, ''))
                }
                placeholder="9876543210"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
              />
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Used for direct WhatsApp contact links from attendance sheets.
            </p>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={handleNextFromStep1}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20 sm:w-auto dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white dark:focus:ring-slate-400/20"
            >
              <span>Continue</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <form onSubmit={handleSubmitProfile} className="space-y-5" noValidate>
          {role === 'TEACHER' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/50 dark:text-sky-200">
                <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-sky-700 dark:text-sky-400" />
                <div>
                  <p className="font-semibold">
                    Multi-Institution Faculty Flexibility
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-sky-800 dark:text-sky-300">
                    No college or university fields are required for Teacher
                    accounts. Guest and visiting faculty can link to any HoD&apos;s
                    department per classroom from the Teacher Dashboard.
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/60">
                <div>
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Full Name
                  </dt>
                  <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {fullName.trim()}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Gender</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {gender}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Email ID
                  </dt>
                  <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {email}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Phone</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {countryCode}
                    {phoneNumber.replace(/\D/g, '')}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {(role === 'HOD' || role === 'STUDENT') && (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="college_name"
                  className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  College Name
                </label>
                <input
                  id="college_name"
                  type="text"
                  required
                  maxLength={150}
                  value={collegeName}
                  onChange={(e) => setCollegeName(e.target.value)}
                  disabled={submitting}
                  placeholder="e.g. St. Xavier's Institute of Technology"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
                />
              </div>

              <div>
                <label
                  htmlFor="university_name"
                  className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Affiliated University Name
                </label>
                <input
                  id="university_name"
                  type="text"
                  required
                  maxLength={150}
                  value={universityName}
                  onChange={(e) => setUniversityName(e.target.value)}
                  disabled={submitting}
                  placeholder="e.g. Maulana Abul Kalam Azad University of Technology"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
                />
              </div>

              <div>
                <label
                  htmlFor="department_name"
                  className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  {role === 'HOD'
                    ? 'Department Name (Department You Head)'
                    : 'Department Name'}
                </label>
                <input
                  id="department_name"
                  type="text"
                  required
                  maxLength={120}
                  value={departmentName}
                  onChange={(e) => setDepartmentName(e.target.value)}
                  disabled={submitting}
                  placeholder="e.g. Computer Science and Engineering"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
                />
              </div>
            </div>
          )}

          {role === 'STUDENT' && (
            <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div>
                <label
                  htmlFor="stream_choice"
                  className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Stream Name
                </label>
                <select
                  id="stream_choice"
                  value={streamChoice}
                  onChange={(e) =>
                    setStreamChoice(e.target.value as StreamChoice)
                  }
                  disabled={submitting}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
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
                    htmlFor="custom_stream_name"
                    className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Enter Custom Stream Name
                  </label>
                  <input
                    id="custom_stream_name"
                    type="text"
                    required
                    maxLength={120}
                    value={customStreamName}
                    onChange={(e) => setCustomStreamName(e.target.value)}
                    disabled={submitting}
                    placeholder="e.g. Artificial Intelligence & Machine Learning"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="academic_year"
                    className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Academic Year
                  </label>
                  <select
                    id="academic_year"
                    value={academicYear}
                    onChange={(e) =>
                      setAcademicYear(Number(e.target.value) as AcademicYear)
                    }
                    disabled={submitting}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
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
                    htmlFor="semester_term"
                    className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Semester
                  </label>
                  <select
                    id="semester_term"
                    value={semesterTerm}
                    onChange={(e) =>
                      setSemesterTerm(Number(e.target.value) as SemesterTerm)
                    }
                    disabled={submitting}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
                  >
                    {SEMESTER_TERM_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                Current Academic Term:{' '}
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {formattedAcademicTerm}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="class_roll_no"
                    className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Class Roll Number
                  </label>
                  <input
                    id="class_roll_no"
                    type="text"
                    required
                    maxLength={50}
                    value={classRollNo}
                    onChange={(e) => setClassRollNo(e.target.value)}
                    disabled={submitting}
                    placeholder="e.g. 24"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="registration_no"
                    className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    College Registration No.
                  </label>
                  <input
                    id="registration_no"
                    type="text"
                    required
                    maxLength={80}
                    value={registrationNo}
                    onChange={(e) => setRegistrationNo(e.target.value)}
                    disabled={submitting}
                    placeholder="e.g. REG20260042"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admit_card_no"
                    className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Student ID / Admit Card No.
                  </label>
                  <input
                    id="admit_card_no"
                    type="text"
                    required
                    maxLength={80}
                    value={admitCardNo}
                    onChange={(e) => setAdmitCardNo(e.target.value)}
                    disabled={submitting}
                    placeholder="e.g. ADM882190"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={() => {
                setErrorMessage(null);
                setStep(1);
              }}
              disabled={submitting}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 sm:w-auto dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white dark:focus:ring-slate-400/20"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {submitting
                  ? 'Saving profile…'
                  : role === 'STUDENT'
                    ? 'Save & Continue to Device Binding'
                    : role === 'HOD'
                      ? 'Create Department & Finish'
                      : 'Complete Teacher Setup'}
              </span>
            </button>
          </div>
        </form>
      )}

      {step === 3 && (
        <PasskeyBindingCard
          studentName={fullName.trim() || 'Student'}
          email={email}
        />
      )}
    </div>
  );
}
