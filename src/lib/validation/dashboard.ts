import { z } from 'zod';

export const overrideAttendanceSchema = z.object({
  session_id: z.string().uuid('Invalid session_id.'),
  student_id: z.string().uuid('Invalid student_id.'),
  status: z.union([z.literal(0), z.literal(1)]),
});

export const updateClassroomThresholdSchema = z.object({
  min_attendance_pct: z
    .number()
    .finite('Minimum attendance percentage must be a valid number.')
    .min(0, 'Minimum attendance percentage must be at least 0.')
    .max(100, 'Minimum attendance percentage cannot exceed 100.'),
});

export const createScheduleSchema = z
  .object({
    classroom_id: z.string().uuid('Invalid classroom_id.'),
    scheduled_date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format.'),
    start_time: z
      .string()
      .trim()
      .regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Start time must be in HH:MM format.'),
    end_time: z
      .string()
      .trim()
      .regex(/^\d{2}:\d{2}(:\d{2})?$/, 'End time must be in HH:MM format.')
      .optional()
      .or(z.literal('')),
    topic: z
      .string()
      .trim()
      .max(200, 'Topic cannot exceed 200 characters.')
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.end_time &&
      data.end_time.slice(0, 5) <= data.start_time.slice(0, 5)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['end_time'],
        message: 'End time must be after start time.',
      });
    }
  });

export const approveDeviceResetSchema = z.object({
  student_id: z.string().uuid('Invalid student_id.'),
});

export const hodPromoteSemesterSchema = z.object({
  stream_name: z.string().trim().max(120).optional().default('ALL'),
  academic_year: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
  ]),
  semester_term: z.union([z.literal(1), z.literal(2)]),
});

export const createNotificationSchema = z
  .object({
    target_scope: z.enum(['DEPARTMENT', 'STREAM', 'CLASSROOM']),
    department_id: z.string().uuid('Invalid department_id.').optional(),
    stream_name: z.string().trim().max(120).optional(),
    classroom_id: z.string().uuid('Invalid classroom_id.').optional(),
    title: z
      .string()
      .trim()
      .min(2, 'Title must be at least 2 characters.')
      .max(150, 'Title cannot exceed 150 characters.'),
    message: z
      .string()
      .trim()
      .min(2, 'Message must be at least 2 characters.')
      .max(2000, 'Message cannot exceed 2000 characters.'),
  })
  .superRefine((data, ctx) => {
    if (data.target_scope === 'DEPARTMENT' && !data.department_id) {
      ctx.addIssue({
        code: 'custom',
        path: ['department_id'],
        message: 'department_id is required for DEPARTMENT broadcasts.',
      });
    }
    if (
      data.target_scope === 'STREAM' &&
      (!data.department_id || !data.stream_name?.trim())
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['stream_name'],
        message: 'department_id and stream_name are required for STREAM broadcasts.',
      });
    }
    if (data.target_scope === 'CLASSROOM' && !data.classroom_id) {
      ctx.addIssue({
        code: 'custom',
        path: ['classroom_id'],
        message: 'classroom_id is required for CLASSROOM announcements.',
      });
    }
  });

export const accountActionSchema = z
  .object({
    action: z.enum(['CLEAR_DATA', 'DELETE_ACCOUNT']),
    confirmation: z.string().trim().min(1, 'Confirmation text is required.'),
  })
  .superRefine((data, ctx) => {
    const expected = data.action === 'DELETE_ACCOUNT' ? 'DELETE' : 'CLEAR';
    if (data.confirmation.toUpperCase() !== expected) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmation'],
        message: `Type "${expected}" to confirm this action.`,
      });
    }
  });
