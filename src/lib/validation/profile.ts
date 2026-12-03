import {
  commonProfileFieldsSchema,
  institutionFieldsShape,
  studentAcademicFieldsShape,
  validateStudentCustomStream,
} from '@/lib/validation/onboarding';
import type { AcademicYear, SemesterTerm, UserRole } from '@/types/database';

export const teacherProfileUpdateSchema = commonProfileFieldsSchema;

export const hodProfileUpdateSchema = commonProfileFieldsSchema.extend(
  institutionFieldsShape
);

export const studentProfileUpdateSchema = commonProfileFieldsSchema
  .extend(institutionFieldsShape)
  .extend(studentAcademicFieldsShape)
  .superRefine(validateStudentCustomStream);

export interface EditableDepartmentProfile {
  dept_code: string;
  college_name: string;
  university_name: string;
  department_name: string;
}

export interface EditableStudentProfile {
  college_name: string;
  university_name: string;
  department_name: string;
  stream_name: string;
  academic_year: AcademicYear;
  semester_term: SemesterTerm;
  class_roll_no: string;
  registration_no: string;
  admit_card_no: string;
}

export interface EditableUserProfile {
  id: string;
  role: UserRole;
  full_name: string;
  gender: string | null;
  email: string;
  phone: string;
  department: EditableDepartmentProfile | null;
  student_profile: EditableStudentProfile | null;
}
