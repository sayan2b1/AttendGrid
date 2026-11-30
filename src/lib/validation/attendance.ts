import { z } from 'zod';

const latitudeSchema = z
  .number()
  .finite('Latitude must be a valid number.')
  .min(-90, 'Latitude must be between -90 and 90.')
  .max(90, 'Latitude must be between -90 and 90.');

const longitudeSchema = z
  .number()
  .finite('Longitude must be a valid number.')
  .min(-180, 'Longitude must be between -180 and 180.')
  .max(180, 'Longitude must be between -180 and 180.');

export const startAttendanceSchema = z.object({
  classroom_id: z.string().uuid('Invalid classroom_id.'),
  teacher_lat: latitudeSchema,
  teacher_lng: longitudeSchema,
});

export const resolveAttendanceSchema = z.object({
  session_id: z.string().uuid('Invalid session_id.').optional(),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6}$/, 'Code must be 6 uppercase alphanumeric characters.'),
});

export const markAttendanceSchema = z.object({
  session_id: z.string().uuid('Invalid session_id.'),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6}$/, 'Code must be 6 uppercase alphanumeric characters.'),
  student_lat: latitudeSchema,
  student_lng: longitudeSchema,
  gps_accuracy: z
    .number()
    .finite('GPS accuracy must be a valid number.')
    .min(0, 'GPS accuracy cannot be negative.'),
  hardware_hash: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{64}$/i, 'Invalid hardware hash.'),
  webauthn_assertion: z.object({
    id: z.string().min(1),
    rawId: z.string().min(1),
    response: z.object({
      clientDataJSON: z.string().min(1),
      authenticatorData: z.string().min(1),
      signature: z.string().min(1),
      userHandle: z.string().optional(),
    }),
    authenticatorAttachment: z.enum(['platform', 'cross-platform']).optional(),
    clientExtensionResults: z.record(z.string(), z.unknown()).default({}),
    type: z.literal('public-key'),
  }),
});

export const endAttendanceSchema = z.object({
  session_id: z.string().uuid('Invalid session_id.'),
});
