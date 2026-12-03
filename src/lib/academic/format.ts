import type { AcademicYear, SemesterTerm } from '@/types/database';

export const ACADEMIC_YEAR_OPTIONS: ReadonlyArray<{
  value: AcademicYear;
  label: string;
}> = [
  { value: 1, label: '1st Year' },
  { value: 2, label: '2nd Year' },
  { value: 3, label: '3rd Year' },
  { value: 4, label: '4th Year' },
];

export const SEMESTER_TERM_OPTIONS: ReadonlyArray<{
  value: SemesterTerm;
  label: string;
}> = [
  { value: 1, label: '1st Sem' },
  { value: 2, label: '2nd Sem' },
];

export const COUNTRY_CODE_OPTIONS: ReadonlyArray<{
  code: string;
  label: string;
}> = [
  { code: '+91', label: 'India (+91)' },
  { code: '+1', label: 'US / Canada (+1)' },
  { code: '+44', label: 'United Kingdom (+44)' },
  { code: '+61', label: 'Australia (+61)' },
  { code: '+65', label: 'Singapore (+65)' },
  { code: '+971', label: 'UAE (+971)' },
  { code: '+880', label: 'Bangladesh (+880)' },
  { code: '+977', label: 'Nepal (+977)' },
];

export const GENDER_OPTIONS = [
  'Male',
  'Female',
  'Other',
  'Prefer not to say',
] as const;

/**
 * Formats academic year (1..4) and semester term (1..2) strictly as
 * "1st Year 1st Sem" through "4th Year 2nd Sem".
 */
export function formatYearAndSemester(
  year: AcademicYear,
  semester: SemesterTerm
): string {
  const yearLabel =
    ACADEMIC_YEAR_OPTIONS.find((item) => item.value === year)?.label ??
    `${year}th Year`;
  const semLabel =
    SEMESTER_TERM_OPTIONS.find((item) => item.value === semester)?.label ??
    `${semester}th Sem`;
  return `${yearLabel} ${semLabel}`;
}

/**
 * Computes the next academic year & semester in the progression:
 * (1,1) -> (1,2) -> (2,1) -> ... -> (4,2), returning null after (4,2).
 */
export function getNextAcademicTerm(
  year: AcademicYear,
  semester: SemesterTerm
): { academic_year: AcademicYear; semester_term: SemesterTerm } | null {
  if (semester === 1) {
    return { academic_year: year, semester_term: 2 };
  }
  if (year < 4) {
    return {
      academic_year: (year + 1) as AcademicYear,
      semester_term: 1,
    };
  }
  return null;
}

/**
 * Normalizes institution text via trim, lowercase, and single-space collapsing.
 */
export function normalizeInstitutionSegment(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Computes the canonical normalized department slug for matching HoD and Teacher inputs.
 */
export function buildDepartmentSlug(
  collegeName: string,
  universityName: string,
  departmentName: string
): string {
  return [
    normalizeInstitutionSegment(collegeName),
    normalizeInstitutionSegment(universityName),
    normalizeInstitutionSegment(departmentName),
  ].join('|');
}

/**
 * Normalizes a country code and numeric phone string into a compact E.164-like string.
 */
export function formatPhoneWithCountryCode(
  countryCode: string,
  localNumber: string
): string {
  const cleanedCode = countryCode.startsWith('+')
    ? `+${countryCode.slice(1).replace(/\D/g, '')}`
    : `+${countryCode.replace(/\D/g, '')}`;
  const digits = localNumber.replace(/\D/g, '');
  return `${cleanedCode}${digits}`;
}

/**
 * Splits a stored E.164-like phone string into a selectable country code and numeric local part.
 */
export function splitPhoneWithCountryCode(phone: string): {
  countryCode: string;
  phoneNumber: string;
} {
  const compact = phone.trim().replace(/[^\d+]/g, '');
  const sortedCodes = [...COUNTRY_CODE_OPTIONS].sort(
    (a, b) => b.code.length - a.code.length
  );

  for (const option of sortedCodes) {
    if (compact.startsWith(option.code)) {
      return {
        countryCode: option.code,
        phoneNumber: compact.slice(option.code.length).replace(/\D/g, ''),
      };
    }
  }

  const genericMatch = compact.match(/^(\+\d{1,3})(\d{6,15})$/);
  if (genericMatch) {
    return {
      countryCode: genericMatch[1],
      phoneNumber: genericMatch[2],
    };
  }

  return {
    countryCode: '+91',
    phoneNumber: compact.replace(/\D/g, ''),
  };
}
