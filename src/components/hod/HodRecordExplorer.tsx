'use client';

import { useRef, useState } from 'react';
import { Filter, Loader2 } from 'lucide-react';
import { AttendanceSpreadsheet } from '@/components/AttendanceSpreadsheet';
import {
  ACADEMIC_YEAR_OPTIONS,
  formatYearAndSemester,
  SEMESTER_TERM_OPTIONS,
} from '@/lib/academic/format';
import type { HodExplorerResponse } from '@/lib/data/hodExplorer';

interface HodRecordExplorerProps {
  initialExplorer: HodExplorerResponse;
}

export function HodRecordExplorer({ initialExplorer }: HodRecordExplorerProps) {
  const [explorer, setExplorer] =
    useState<HodExplorerResponse>(initialExplorer);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  async function fetchExplorer(nextFilters: {
    stream: string;
    student_id: string;
    year: string;
    semester: string;
    classroom_id: string;
  }) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setErrorMessage(null);

    const params = new URLSearchParams();
    params.set('stream', nextFilters.stream);
    params.set('student_id', nextFilters.student_id);
    params.set('year', nextFilters.year);
    params.set('semester', nextFilters.semester);
    if (nextFilters.classroom_id) {
      params.set('classroom_id', nextFilters.classroom_id);
    }

    try {
      const res = await fetch(`/api/hod/explorer?${params.toString()}`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      const data = (await res.json()) as HodExplorerResponse | { error: string };

      if (!res.ok || !('options' in data)) {
        setErrorMessage(
          'error' in data ? data.error : 'Failed to load filtered attendance.'
        );
        setLoading(false);
        return;
      }

      setExplorer(data);
      setLoading(false);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error loading explorer.'
      );
      setLoading(false);
    }
  }

  const { options, selected, matrix } = explorer;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <Filter className="h-5 w-5 text-slate-700 dark:text-slate-300" />
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Hierarchical Record Explorer
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Drill down strictly by Stream → Student Name → Year → Semester →
              Subject.
            </p>
          </div>
        </div>
        {loading && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Updating sheet…</span>
          </span>
        )}
      </div>

      {/* Strict 5-Step Cascading Filters */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {/* 1. Stream */}
        <div>
          <label
            htmlFor="hod_filter_stream"
            className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            1. Stream
          </label>
          <select
            id="hod_filter_stream"
            value={selected.stream}
            onChange={(e) =>
              fetchExplorer({
                stream: e.target.value,
                student_id: 'ALL',
                year: 'ALL',
                semester: 'ALL',
                classroom_id: '',
              })
            }
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-medium text-slate-900 focus:border-slate-900 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
          >
            <option value="ALL">All Streams</option>
            {options.streams.map((streamName) => (
              <option key={streamName} value={streamName}>
                {streamName}
              </option>
            ))}
          </select>
        </div>

        {/* 2. Student Name (or All) */}
        <div>
          <label
            htmlFor="hod_filter_student"
            className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            2. Student Name
          </label>
          <select
            id="hod_filter_student"
            value={selected.student_id}
            onChange={(e) =>
              fetchExplorer({
                stream: selected.stream,
                student_id: e.target.value,
                year: 'ALL',
                semester: 'ALL',
                classroom_id: '',
              })
            }
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-medium text-slate-900 focus:border-slate-900 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
          >
            <option value="ALL">All Students</option>
            {options.students.map((student) => (
              <option key={student.id} value={student.id}>
                {student.full_name} (Roll {student.class_roll_no})
              </option>
            ))}
          </select>
        </div>

        {/* 3. Year */}
        <div>
          <label
            htmlFor="hod_filter_year"
            className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            3. Year
          </label>
          <select
            id="hod_filter_year"
            value={selected.year}
            onChange={(e) =>
              fetchExplorer({
                stream: selected.stream,
                student_id: selected.student_id,
                year: e.target.value,
                semester: 'ALL',
                classroom_id: '',
              })
            }
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-medium text-slate-900 focus:border-slate-900 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
          >
            <option value="ALL">All Years</option>
            {options.years.map((y) => {
              const label =
                ACADEMIC_YEAR_OPTIONS.find((opt) => opt.value === y)?.label ??
                `${y}th Year`;
              return (
                <option key={y} value={String(y)}>
                  {label}
                </option>
              );
            })}
          </select>
        </div>

        {/* 4. Semester */}
        <div>
          <label
            htmlFor="hod_filter_semester"
            className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            4. Semester
          </label>
          <select
            id="hod_filter_semester"
            value={selected.semester}
            onChange={(e) =>
              fetchExplorer({
                stream: selected.stream,
                student_id: selected.student_id,
                year: selected.year,
                semester: e.target.value,
                classroom_id: '',
              })
            }
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-medium text-slate-900 focus:border-slate-900 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
          >
            <option value="ALL">All Semesters</option>
            {options.semesters.map((s) => {
              const label =
                SEMESTER_TERM_OPTIONS.find((opt) => opt.value === s)?.label ??
                `${s}th Sem`;
              return (
                <option key={s} value={String(s)}>
                  {label}
                </option>
              );
            })}
          </select>
        </div>

        {/* 5. Subject */}
        <div className="sm:col-span-2 lg:col-span-1">
          <label
            htmlFor="hod_filter_subject"
            className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            5. Subject
          </label>
          <select
            id="hod_filter_subject"
            value={selected.classroom_id}
            onChange={(e) =>
              fetchExplorer({
                stream: selected.stream,
                student_id: selected.student_id,
                year: selected.year,
                semester: selected.semester,
                classroom_id: e.target.value,
              })
            }
            disabled={options.subjects.length === 0}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-medium text-slate-900 focus:border-slate-900 focus:outline-none disabled:bg-slate-100 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:disabled:bg-slate-800"
          >
            {options.subjects.length === 0 ? (
              <option value="">No matching subjects</option>
            ) : (
              options.subjects.map((subj) => (
                <option key={subj.id} value={subj.id}>
                  {subj.subject_code} — {subj.subject_name} (
                  {formatYearAndSemester(
                    subj.academic_year,
                    subj.semester_term
                  )}
                  )
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {errorMessage && (
        <p className="mt-4 text-xs font-medium text-rose-700 dark:text-rose-400">{errorMessage}</p>
      )}

      <div className="mt-5">
        {matrix ? (
          <AttendanceSpreadsheet
            key={`${matrix.classroom_id}:${selected.student_id}`}
            matrix={matrix}
            editable={false}
            showWhatsApp={false}
          />
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-400">
            No classrooms or attendance sheets match the selected filters yet.
          </div>
        )}
      </div>
    </section>
  );
}
