'use client';

import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  Save,
} from 'lucide-react';
import {
  ACADEMIC_YEAR_OPTIONS,
  COUNTRY_CODE_OPTIONS,
  formatYearAndSemester,
  GENDER_OPTIONS,
  SEMESTER_TERM_OPTIONS,
  splitPhoneWithCountryCode,
} from '@/lib/academic/format';
import type { EditableUserProfile } from '@/lib/validation/profile';
import type { AcademicYear, SemesterTerm } from '@/types/database';

type StreamChoice = 'SAME_AS_DEPARTMENT' | 'OTHER';

interface ProfileEditorFormProps {
  profile: EditableUserProfile;
  onSaved: (updated: EditableUserProfile, message: string) => void;
  onBusyChange?: (busy: boolean) => void;
}

const INPUT_CLASS =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400 dark:focus:ring-slate-400/20';

function getInitialGender(
  stored: string | null
): (typeof GENDER_OPTIONS)[number] {
  if (
    stored &&
    (GENDER_OPTIONS as readonly string[]).includes(stored)
  ) {
    return stored as (typeof GENDER_OPTIONS)[number];
  }
  return 'Prefer not to say';
}

export function ProfileEditorForm({
  profile,
  onSaved,
  onBusyChange,
}: ProfileEditorFormProps) {
  const initialPhone = splitPhoneWithCountryCode(profile.phone);
  const initialCollege =
    profile.role === 'HOD'
      ? (profile.department?.college_name ?? '')
      : (profile.student_profile?.college_name ?? '');
  const initialUniversity =
    profile.role === 'HOD'
      ? (profile.department?.university_name ?? '')
      : (profile.student_profile?.university_name ?? '');
  const initialDepartment =
    profile.role === 'HOD'
      ? (profile.department?.department_name ?? '')
      : (profile.student_profile?.department_name ?? '');

  const existingStream = profile.student_profile?.stream_name ?? '';
  const initialSameStream =
    existingStream.trim().length === 0 ||
    existingStream.trim().toLowerCase() ===
      initialDepartment.trim().toLowerCase();

  const [fullName, setFullName] = useState(profile.full_name);
  const [gender, setGender] = useState<(typeof GENDER_OPTIONS)[number]>(() =>
    getInitialGender(profile.gender)
  );
  const [countryCode, setCountryCode] = useState(initialPhone.countryCode);
  const [phoneNumber, setPhoneNumber] = useState(initialPhone.phoneNumber);

  // HoD & Student shared institution fields
  const [collegeName, setCollegeName] = useState(initialCollege);
  const [universityName, setUniversityName] = useState(initialUniversity);
  const [departmentName, setDepartmentName] = useState(initialDepartment);

  // Student-only academic fields
  const [streamChoice, setStreamChoice] = useState<StreamChoice>(
    initialSameStream ? 'SAME_AS_DEPARTMENT' : 'OTHER'
  );
  const [customStreamName, setCustomStreamName] = useState(
    initialSameStream ? '' : existingStream
  );
  const [academicYear, setAcademicYear] = useState<AcademicYear>(
    profile.student_profile?.academic_year ?? 1
  );
  const [semesterTerm, setSemesterTerm] = useState<SemesterTerm>(
    profile.student_profile?.semester_term ?? 1
  );
  const [classRollNo, setClassRollNo] = useState(
    profile.student_profile?.class_roll_no ?? ''
  );
  const [registrationNo, setRegistrationNo] = useState(
    profile.student_profile?.registration_no ?? ''
  );
  const [admitCardNo, setAdmitCardNo] = useState(
    profile.student_profile?.admit_card_no ?? ''
  );

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const hasKnownCountryCode = COUNTRY_CODE_OPTIONS.some(
    (item) => item.code === countryCode
  );

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (fullName.trim().length < 2) {
      setErrorMessage('Full Name must be at least 2 characters.');
      return;
    }

    const digits = phoneNumber.replace(/\D/g, '');
    if (digits.length < 6 || digits.length > 15) {
      setErrorMessage('Phone number must contain 6 to 15 digits.');
      return;
    }

    const payload: Record<string, unknown> = {
      full_name: fullName.trim(),
      gender,
      country_code: countryCode,
      phone_number: digits,
    };

    if (profile.role === 'HOD' || profile.role === 'STUDENT') {
      if (collegeName.trim().length < 2) {
        setErrorMessage('College Name must be at least 2 characters.');
        return;
      }
      if (universityName.trim().length < 2) {
        setErrorMessage('Affiliated University Name must be at least 2 characters.');
        return;
      }
      if (departmentName.trim().length < 2) {
        setErrorMessage('Department Name must be at least 2 characters.');
        return;
      }

      payload.college_name = collegeName.trim();
      payload.university_name = universityName.trim();
      payload.department_name = departmentName.trim();
    }

    if (profile.role === 'STUDENT') {
      if (streamChoice === 'OTHER' && customStreamName.trim().length < 2) {
        setErrorMessage('Enter your custom Stream Name (at least 2 characters).');
        return;
      }
      if (!classRollNo.trim()) {
        setErrorMessage('Class Roll Number is required.');
        return;
      }
      if (!registrationNo.trim()) {
        setErrorMessage('College Registration Number is required.');
        return;
      }
      if (!admitCardNo.trim()) {
        setErrorMessage('Student ID / Admit Card No. is required.');
        return;
      }

      payload.stream_choice = streamChoice;
      payload.custom_stream_name =
        streamChoice === 'OTHER' ? customStreamName.trim() : '';
      payload.academic_year = academicYear;
      payload.semester_term = semesterTerm;
      payload.class_roll_no = classRollNo.trim();
      payload.registration_no = registrationNo.trim();
      payload.admit_card_no = admitCardNo.trim();
    }

    setSaving(true);
    onBusyChange?.(true);

    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        profile?: EditableUserProfile;
        message?: string;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.profile) {
        setErrorMessage(data.error ?? 'Failed to update profile details.');
        return;
      }

      const msg = data.message ?? 'Profile details updated successfully.';
      setSuccessMessage(msg);
      onSaved(data.profile, msg);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error updating profile.'
      );
    } finally {
      setSaving(false);
      onBusyChange?.(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 space-y-4">
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{successMessage}</span>
        </div>
      )}

      <div>
        <label
          htmlFor="edit_profile_email"
          className="mb-1 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
        >
          <span>Email ID</span>
          <span className="inline-flex items-center gap-1 text-[11px] font-normal text-slate-500 dark:text-slate-400">
            <Lock className="h-3 w-3" />
            Managed by sign-in account
          </span>
        </label>
        <input
          id="edit_profile_email"
          type="email"
          value={profile.email}
          readOnly
          aria-readonly="true"
          className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-sm text-slate-600 focus:outline-none dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400"
        />
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <label
            htmlFor="edit_profile_name"
            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Full Name
          </label>
          <input
            id="edit_profile_name"
            type="text"
            required
            maxLength={120}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            disabled={saving}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label
            htmlFor="edit_profile_gender"
            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Gender
          </label>
          <select
            id="edit_profile_gender"
            value={gender}
            onChange={(e) =>
              setGender(e.target.value as (typeof GENDER_OPTIONS)[number])
            }
            disabled={saving}
            className={INPUT_CLASS}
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
          htmlFor="edit_profile_phone"
          className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
        >
          Phone Number (WhatsApp)
        </label>
        <div className="flex gap-2">
          <select
            aria-label="Country code"
            value={countryCode}
            onChange={(e) => setCountryCode(e.target.value)}
            disabled={saving}
            className="w-28 shrink-0 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:w-36 sm:px-3 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
          >
            {!hasKnownCountryCode && (
              <option value={countryCode}>{countryCode}</option>
            )}
            {COUNTRY_CODE_OPTIONS.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </select>
          <input
            id="edit_profile_phone"
            type="tel"
            inputMode="numeric"
            required
            maxLength={15}
            value={phoneNumber}
            onChange={(e) =>
              setPhoneNumber(e.target.value.replace(/\D/g, ''))
            }
            disabled={saving}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      {(profile.role === 'HOD' || profile.role === 'STUDENT') && (
        <div className="space-y-3.5 border-t border-slate-100 pt-3.5 dark:border-slate-800">
          <div>
            <label
              htmlFor="edit_profile_college"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              College Name
            </label>
            <input
              id="edit_profile_college"
              type="text"
              required
              maxLength={150}
              value={collegeName}
              onChange={(e) => setCollegeName(e.target.value)}
              disabled={saving}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label
              htmlFor="edit_profile_university"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Affiliated University Name
            </label>
            <input
              id="edit_profile_university"
              type="text"
              required
              maxLength={150}
              value={universityName}
              onChange={(e) => setUniversityName(e.target.value)}
              disabled={saving}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label
              htmlFor="edit_profile_department"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Department Name
            </label>
            <input
              id="edit_profile_department"
              type="text"
              required
              maxLength={120}
              value={departmentName}
              onChange={(e) => setDepartmentName(e.target.value)}
              disabled={saving}
              className={INPUT_CLASS}
            />
            {profile.role === 'HOD' && profile.department && (
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Your 8-character Department ID (
                <code className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                  {profile.department.dept_code}
                </code>
                ) remains unchanged.
              </p>
            )}
          </div>
        </div>
      )}

      {profile.role === 'STUDENT' && (
        <div className="space-y-3.5 border-t border-slate-100 pt-3.5 dark:border-slate-800">
          <div>
            <label
              htmlFor="edit_profile_stream_choice"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Stream Name
            </label>
            <select
              id="edit_profile_stream_choice"
              value={streamChoice}
              onChange={(e) => setStreamChoice(e.target.value as StreamChoice)}
              disabled={saving}
              className={INPUT_CLASS}
            >
              <option value="SAME_AS_DEPARTMENT">Same as department</option>
              <option value="OTHER">Other</option>
            </select>
            {streamChoice === 'SAME_AS_DEPARTMENT' && departmentName.trim() && (
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Stream stored as:{' '}
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {departmentName.trim()}
                </span>
              </p>
            )}
          </div>

          {streamChoice === 'OTHER' && (
            <div>
              <label
                htmlFor="edit_profile_custom_stream"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Custom Stream Name
              </label>
              <input
                id="edit_profile_custom_stream"
                type="text"
                required
                maxLength={120}
                value={customStreamName}
                onChange={(e) => setCustomStreamName(e.target.value)}
                disabled={saving}
                className={INPUT_CLASS}
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit_profile_year"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Academic Year
              </label>
              <select
                id="edit_profile_year"
                value={academicYear}
                onChange={(e) =>
                  setAcademicYear(Number(e.target.value) as AcademicYear)
                }
                disabled={saving}
                className={INPUT_CLASS}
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
                htmlFor="edit_profile_semester"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Semester
              </label>
              <select
                id="edit_profile_semester"
                value={semesterTerm}
                onChange={(e) =>
                  setSemesterTerm(Number(e.target.value) as SemesterTerm)
                }
                disabled={saving}
                className={INPUT_CLASS}
              >
                {SEMESTER_TERM_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
            Academic Term:{' '}
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {formatYearAndSemester(academicYear, semesterTerm)}
            </span>
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="edit_profile_roll"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Class Roll No.
              </label>
              <input
                id="edit_profile_roll"
                type="text"
                required
                maxLength={50}
                value={classRollNo}
                onChange={(e) => setClassRollNo(e.target.value)}
                disabled={saving}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="edit_profile_reg"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Registration No.
              </label>
              <input
                id="edit_profile_reg"
                type="text"
                required
                maxLength={80}
                value={registrationNo}
                onChange={(e) => setRegistrationNo(e.target.value)}
                disabled={saving}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="edit_profile_admit"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Admit Card No.
              </label>
              <input
                id="edit_profile_admit"
                type="text"
                required
                maxLength={80}
                value={admitCardNo}
                onChange={(e) => setAdmitCardNo(e.target.value)}
                disabled={saving}
                className={INPUT_CLASS}
              />
            </div>
          </div>
        </div>
      )}

      <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          <span>{saving ? 'Saving Changes…' : 'Save Profile Details'}</span>
        </button>
      </div>
    </form>
  );
}
