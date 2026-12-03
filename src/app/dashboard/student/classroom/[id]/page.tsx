import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { AttendanceSpreadsheet } from '@/components/AttendanceSpreadsheet';
import { DashboardHeader } from '@/components/dashboard/DashboardHeader';
import { formatYearAndSemester } from '@/lib/academic/format';
import { requirePageRole } from '@/lib/auth/session';
import { getStudentClassroomMatrixData } from '@/lib/data/dashboards';

async function StudentClassroomMatrixContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ profile, supabase }, { id }] = await Promise.all([
    requirePageRole('STUDENT'),
    params,
  ]);

  const data = await getStudentClassroomMatrixData(supabase, profile.id, id);
  if (!data) {
    notFound();
  }

  const { classroom, matrix } = data;

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950">
      <DashboardHeader
        role={profile.role}
        fullName={profile.full_name}
        email={profile.email}
        homeHref="/dashboard/student"
      />
      <main className="mx-auto max-w-7xl space-y-5 px-3.5 py-5 sm:space-y-6 sm:px-6 sm:py-8">
        <div>
          <Link
            href="/dashboard/student"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Student Dashboard</span>
          </Link>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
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
          </div>
          <h1 className="mt-2.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            {classroom.subject_name}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Instructor: {classroom.teacherName} · {classroom.collegeName}
            {classroom.departmentName ? ` · ${classroom.departmentName}` : ''}
          </p>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Class Attendance Sheet (Read-Only)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Shows binary attendance records (<code className="font-mono">1</code>/
              <code className="font-mono">0</code>), totals, and eligibility
              status for all enrolled classmates.
            </p>
          </div>
          <AttendanceSpreadsheet
            matrix={matrix}
            editable={false}
            showWhatsApp={false}
            highlightStudentId={profile.id}
          />
        </section>
      </main>
    </div>
  );
}

export default function StudentClassroomPage(
  props: PageProps<'/dashboard/student/classroom/[id]'>
) {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-slate-50 p-4 sm:p-8 dark:bg-slate-950">
          <div className="mx-auto h-48 max-w-7xl animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      }
    >
      <StudentClassroomMatrixContent params={props.params} />
    </Suspense>
  );
}
