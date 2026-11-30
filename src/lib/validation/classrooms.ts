import { z } from 'zod';

const trimmedText = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} characters.`)
    .max(max, `${label} must be at most ${max} characters.`);

export const createClassroomSchema = z
  .object({
    dept_code: z.string().trim().toUpperCase().optional().default(''),
    college_name: z.string().trim().max(150).optional().default(''),
    university_name: z.string().trim().max(150).optional().default(''),
    department_name: z.string().trim().max(120).optional().default(''),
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
    subject_code: trimmedText('Subject Code', 1, 30),
    subject_name: trimmedText('Subject / Course Name', 2, 120),
  })
  .superRefine((data, ctx) => {
    const hasDeptCode = data.dept_code.length > 0;

    if (hasDeptCode && !/^[A-Z0-9]{8}$/.test(data.dept_code)) {
      ctx.addIssue({
        code: 'custom',
        path: ['dept_code'],
        message: 'Department ID code must be 8 uppercase alphanumeric characters.',
      });
    }

    if (!hasDeptCode) {
      if (data.college_name.length < 2) {
        ctx.addIssue({
          code: 'custom',
          path: ['college_name'],
          message: 'College Name must be at least 2 characters.',
        });
      }
      if (data.university_name.length < 2) {
        ctx.addIssue({
          code: 'custom',
          path: ['university_name'],
          message: 'Affiliated University Name must be at least 2 characters.',
        });
      }
      if (data.department_name.length < 2) {
        ctx.addIssue({
          code: 'custom',
          path: ['department_name'],
          message: 'Department Name must be at least 2 characters.',
        });
      }
    }

    if (
      data.stream_choice === 'OTHER' &&
      data.custom_stream_name.trim().length < 2
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['custom_stream_name'],
        message: 'Enter a custom Stream Name (at least 2 characters).',
      });
    }
  });

export const hodTeacherApproveSchema = z.object({
  department_id: z.string().uuid('Invalid department ID.'),
  teacher_id: z.string().uuid('Invalid teacher ID.'),
  action: z.enum(['APPROVE', 'REJECT'], {
    error: 'Action must be APPROVE or REJECT.',
  }),
});

export const hodTeacherRevokeSchema = z.object({
  department_id: z.string().uuid('Invalid department ID.'),
  teacher_id: z.string().uuid('Invalid teacher ID.'),
  status: z.enum(['REVOKED', 'APPROVED']).optional().default('REVOKED'),
});

export const joinClassroomSchema = z.object({
  classroom_code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^[A-Z0-9]{8}$/,
      'Classroom ID code must be 8 alphanumeric characters.'
    ),
});

export const teacherEnrollmentActionSchema = z.object({
  classroom_id: z.string().uuid('Invalid classroom ID.'),
  student_id: z.string().uuid('Invalid student ID.'),
  action: z.enum(['APPROVE', 'REJECT'], {
    error: 'Action must be APPROVE or REJECT.',
  }),
});
