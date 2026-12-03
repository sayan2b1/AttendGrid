import { z } from 'zod';
import { GENDER_OPTIONS } from '@/lib/academic/format';

export const trimmedText = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} characters.`)
    .max(max, `${label} must be at most ${max} characters.`);

export const commonProfileFieldsSchema = z.object({
  full_name: trimmedText('Full Name', 2, 120),
  gender: z.enum(GENDER_OPTIONS, {
    error: 'Select a valid gender option.',
  }),
  country_code: z
    .string()
    .trim()
    .regex(/^\+\d{1,4}$/, 'Select a valid country code.'),
  phone_number: z
    .string()
    .trim()
    .regex(/^\d{6,15}$/, 'Phone number must contain 6 to 15 digits.'),
});

export const institutionFieldsShape = {
  college_name: trimmedText('College Name', 2, 150),
  university_name: trimmedText('Affiliated University Name', 2, 150),
  department_name: trimmedText('Department Name', 2, 120),
};

export const studentAcademicFieldsShape = {
  stream_choice: z.enum(['SAME_AS_DEPARTMENT', 'OTHER'], {
    error: 'Select a valid Stream Name option.',
  }),
  custom_stream_name: z.string().trim().max(120).optional().default(''),
  academic_year: z
    .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
    .refine((v) => v >= 1 && v <= 4, 'Select a valid Academic Year.'),
  semester_term: z
    .union([z.literal(1), z.literal(2)])
    .refine((v) => v === 1 || v === 2, 'Select a valid Semester.'),
  class_roll_no: trimmedText('Class Roll Number', 1, 50),
  registration_no: trimmedText('College Registration Number', 1, 80),
  admit_card_no: trimmedText('Student ID / Admit Card Roll Number', 1, 80),
};

export function validateStudentCustomStream(
  data: { stream_choice: 'SAME_AS_DEPARTMENT' | 'OTHER'; custom_stream_name: string },
  ctx: z.RefinementCtx
) {
  if (
    data.stream_choice === 'OTHER' &&
    data.custom_stream_name.trim().length < 2
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['custom_stream_name'],
      message: 'Enter your custom Stream Name (at least 2 characters).',
    });
  }
}

export const hodOnboardingSchema = commonProfileFieldsSchema.extend({
  role: z.literal('HOD'),
  ...institutionFieldsShape,
});

export const teacherOnboardingSchema = commonProfileFieldsSchema.extend({
  role: z.literal('TEACHER'),
});

export const studentOnboardingSchema = commonProfileFieldsSchema
  .extend({
    role: z.literal('STUDENT'),
    ...institutionFieldsShape,
    ...studentAcademicFieldsShape,
  })
  .superRefine(validateStudentCustomStream);

export const onboardingPayloadSchema = z.discriminatedUnion('role', [
  hodOnboardingSchema,
  teacherOnboardingSchema,
  studentOnboardingSchema,
]);

export type OnboardingPayload = z.infer<typeof onboardingPayloadSchema>;
