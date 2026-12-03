'use client';

import { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  createColumnHelper,
  createSortedRowModel,
  flexRender,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import {
  AlertCircle,
  ArrowUpDown,
  Check,
  Download,
  Loader2,
  MessageCircle,
  Save,
} from 'lucide-react';
import { exportAttendanceMatrixToCsv } from '@/lib/csvExport';
import type {
  ClassroomAttendanceMatrix,
  MatrixStudentRow,
} from '@/lib/data/attendanceMatrix';
import type { AttendanceStatusBit } from '@/types/database';

interface AttendanceSpreadsheetProps {
  matrix: ClassroomAttendanceMatrix;
  editable?: boolean;
  showWhatsApp?: boolean;
  highlightStudentId?: string;
}

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns,
});

const columnHelper = createColumnHelper<typeof features, MatrixStudentRow>();

function sanitizeWhatsAppPhone(phone: string): string {
  return phone.replace(/\D/g, '');
}

function buildWhatsAppUrl(
  phone: string,
  studentName: string,
  subjectCode: string,
  subjectName: string,
  attendancePct: number | null
): string {
  const sanitized = sanitizeWhatsAppPhone(phone);
  const pctLabel =
    attendancePct !== null ? `${attendancePct.toFixed(1)}%` : 'N/A';
  const text = `Hello ${studentName}, this is regarding your attendance in ${subjectCode} (${subjectName}). Your current attendance is ${pctLabel}.`;
  return `https://wa.me/${sanitized}?text=${encodeURIComponent(text)}`;
}

function getStickyColumnClass(
  columnId: string,
  isHeader: boolean,
  isHighlighted = false
): string {
  if (columnId === 'class_roll_no') {
    const bg = isHeader
      ? 'bg-slate-100 dark:bg-slate-800'
      : isHighlighted
        ? 'bg-sky-50 dark:bg-sky-950'
        : 'bg-white dark:bg-slate-900';
    return `sticky left-0 z-10 w-[84px] min-w-[84px] max-w-[84px] sm:w-24 sm:min-w-24 sm:max-w-24 ${bg} shadow-[2px_0_6px_-2px_rgba(15,23,42,0.08)] sm:shadow-none dark:shadow-[2px_0_6px_-2px_rgba(0,0,0,0.45)]`;
  }
  if (columnId === 'full_name') {
    const bg = isHeader
      ? 'sm:bg-slate-100 dark:sm:bg-slate-800'
      : isHighlighted
        ? 'sm:bg-sky-50 dark:sm:bg-sky-950'
        : 'sm:bg-white dark:sm:bg-slate-900';
    return `sm:sticky sm:left-24 sm:z-10 ${bg} sm:shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)] dark:sm:shadow-[4px_0_8px_-4px_rgba(0,0,0,0.5)]`;
  }
  return '';
}

export function AttendanceSpreadsheet({
  matrix,
  editable = false,
  showWhatsApp = false,
  highlightStudentId,
}: AttendanceSpreadsheetProps) {
  const router = useRouter();

  const [overrideMap, setOverrideMap] = useState<
    Record<string, AttendanceStatusBit>
  >({});
  const [busyCellKey, setBusyCellKey] = useState<string | null>(null);

  const [thresholdInput, setThresholdInput] = useState<string>(() =>
    String(matrix.min_attendance_pct)
  );
  const [savedThreshold, setSavedThreshold] = useState<number>(
    matrix.min_attendance_pct
  );
  const [savingThreshold, setSavingThreshold] = useState(false);
  const [thresholdSavedMsg, setThresholdSavedMsg] = useState<string | null>(
    null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const parsedInputThreshold = Number(thresholdInput);
  const liveThreshold =
    editable &&
    thresholdInput.trim() !== '' &&
    Number.isFinite(parsedInputThreshold) &&
    parsedInputThreshold >= 0 &&
    parsedInputThreshold <= 100
      ? parsedInputThreshold
      : savedThreshold;

  const computedRows = useMemo<MatrixStudentRow[]>(() => {
    return matrix.rows.map((row) => {
      const mergedRecords: Record<string, AttendanceStatusBit | null> = {};
      let totalPresent = 0;
      let totalRecorded = 0;

      for (const session of matrix.sessions) {
        const key = `${row.student_id}:${session.id}`;
        const value =
          key in overrideMap ? overrideMap[key] : row.records[session.id];
        mergedRecords[session.id] = value ?? null;

        if (value === 1 || value === 0) {
          totalRecorded += 1;
          if (value === 1) {
            totalPresent += 1;
          }
        }
      }

      const attendancePct =
        totalRecorded > 0
          ? Number(((totalPresent / totalRecorded) * 100).toFixed(2))
          : null;

      return {
        ...row,
        records: mergedRecords,
        totalPresent,
        totalRecordedSessions: totalRecorded,
        attendancePct,
      };
    });
  }, [matrix.rows, matrix.sessions, overrideMap]);

  const liveMatrix = useMemo<ClassroomAttendanceMatrix>(
    () => ({
      ...matrix,
      min_attendance_pct: liveThreshold,
      rows: computedRows,
    }),
    [matrix, liveThreshold, computedRows]
  );

  const handleToggleCell = useCallback(
    async (
      sessionId: string,
      studentId: string,
      currentStatus: AttendanceStatusBit | null
    ) => {
      if (!editable) {
        return;
      }

      const nextStatus: AttendanceStatusBit = currentStatus === 1 ? 0 : 1;
      const cellKey = `${studentId}:${sessionId}`;

      setErrorMessage(null);
      setBusyCellKey(cellKey);
      setOverrideMap((prev) => ({ ...prev, [cellKey]: nextStatus }));

      try {
        const res = await fetch('/api/attendance/override', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            session_id: sessionId,
            student_id: studentId,
            status: nextStatus,
          }),
        });

        const data = (await res.json()) as { ok?: boolean; error?: string };

        if (!res.ok) {
          setOverrideMap((prev) => {
            const copy = { ...prev };
            if (currentStatus === 0 || currentStatus === 1) {
              copy[cellKey] = currentStatus;
            } else {
              delete copy[cellKey];
            }
            return copy;
          });
          setErrorMessage(data.error ?? 'Failed to override attendance.');
        }
      } catch (err) {
        setOverrideMap((prev) => {
          const copy = { ...prev };
          delete copy[cellKey];
          return copy;
        });
        setErrorMessage(
          err instanceof Error ? err.message : 'Network error updating record.'
        );
      } finally {
        setBusyCellKey(null);
      }
    },
    [editable]
  );

  async function handleSaveThreshold() {
    if (!editable) {
      return;
    }

    const parsed = Number(thresholdInput);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      setErrorMessage('Minimum attendance % must be between 0 and 100.');
      return;
    }

    setErrorMessage(null);
    setThresholdSavedMsg(null);
    setSavingThreshold(true);

    try {
      const res = await fetch(`/api/classrooms/${matrix.classroom_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ min_attendance_pct: parsed }),
      });

      const data = (await res.json()) as {
        min_attendance_pct?: number;
        error?: string;
      };

      if (!res.ok) {
        setErrorMessage(data.error ?? 'Failed to save attendance threshold.');
        setSavingThreshold(false);
        return;
      }

      const persisted = data.min_attendance_pct ?? parsed;
      setSavedThreshold(persisted);
      setThresholdInput(String(persisted));
      setThresholdSavedMsg('Saved');
      setSavingThreshold(false);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error saving threshold.'
      );
      setSavingThreshold(false);
    }
  }

  const columns = useMemo(() => {
    const baseCols = [
      columnHelper.accessor('class_roll_no', {
        id: 'class_roll_no',
        header: ({ column }) => (
          <button
            type="button"
            onClick={column.getToggleSortingHandler()}
            className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          >
            <span>Class Roll No</span>
            <ArrowUpDown className="h-3 w-3 text-slate-400 dark:text-slate-500" />
          </button>
        ),
        cell: (info) => (
          <span
            title={info.getValue()}
            className="block truncate font-mono font-semibold text-slate-900 dark:text-slate-100"
          >
            {info.getValue()}
          </span>
        ),
        sortFn: 'alphanumeric',
      }),
      columnHelper.accessor('full_name', {
        id: 'full_name',
        header: ({ column }) => (
          <button
            type="button"
            onClick={column.getToggleSortingHandler()}
            className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          >
            <span>Student Name</span>
            <ArrowUpDown className="h-3 w-3 text-slate-400 dark:text-slate-500" />
          </button>
        ),
        cell: (info) => {
          const isSelf =
            highlightStudentId &&
            info.row.original.student_id === highlightStudentId;
          return (
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {info.getValue()}
              </span>
              {isSelf && (
                <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
                  You
                </span>
              )}
            </div>
          );
        },
        sortFn: 'text',
      }),
    ];

    const sessionCols = matrix.sessions.map((session) =>
      columnHelper.accessor((row) => row.records[session.id] ?? null, {
        id: `session_${session.id}`,
        header: () => (
          <div className="text-center leading-tight">
            <div className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              {session.session_date}
            </div>
            <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
              {session.start_time.slice(0, 5)}
              {session.status === 'LIVE' ? ' · LIVE' : ''}
            </div>
          </div>
        ),
        enableSorting: false,
        cell: (info) => {
          const value = info.getValue();
          const studentId = info.row.original.student_id;
          const cellKey = `${studentId}:${session.id}`;
          const isBusy = busyCellKey === cellKey;

          if (!editable) {
            return (
              <div className="text-center font-mono text-xs font-semibold tabular-nums">
                {value === 1 ? (
                  <span className="inline-block min-w-6 rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    1
                  </span>
                ) : value === 0 ? (
                  <span className="inline-block min-w-6 rounded bg-rose-50 px-1.5 py-0.5 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                    0
                  </span>
                ) : (
                  <span className="text-slate-400 dark:text-slate-500">—</span>
                )}
              </div>
            );
          }

          return (
            <div className="flex justify-center">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleToggleCell(session.id, studentId, value)}
                title={`Click to toggle to ${value === 1 ? 0 : 1}`}
                className={`inline-flex min-h-8 min-w-8 items-center justify-center rounded border px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums transition sm:min-h-7 sm:min-w-7 ${
                  value === 1
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60'
                    : value === 0
                      ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-900/60'
                      : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700'
                }`}
              >
                {isBusy ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : value === 1 || value === 0 ? (
                  value
                ) : (
                  '—'
                )}
              </button>
            </div>
          );
        },
      })
    );

    const summaryCols = [
      columnHelper.accessor('totalPresent', {
        id: 'total_present',
        header: () => <div className="text-center">Total Present</div>,
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="text-center font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
              {row.totalPresent} / {row.totalRecordedSessions}
            </div>
          );
        },
        sortFn: 'basic',
      }),
      columnHelper.accessor('attendancePct', {
        id: 'attendance_pct',
        header: ({ column }) => (
          <button
            type="button"
            onClick={column.getToggleSortingHandler()}
            className="mx-auto inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          >
            <span>Attendance %</span>
            <ArrowUpDown className="h-3 w-3 text-slate-400 dark:text-slate-500" />
          </button>
        ),
        cell: (info) => {
          const pct = info.getValue();
          if (pct === null) {
            return (
              <div className="text-center text-xs text-slate-400 dark:text-slate-500">—</div>
            );
          }

          const isBelowThreshold = pct < liveThreshold;
          return (
            <div className="flex justify-center">
              <span
                className={`inline-block min-w-16 rounded-md border px-2 py-0.5 text-center font-mono text-xs font-bold tabular-nums ${
                  isBelowThreshold
                    ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300'
                }`}
              >
                {pct.toFixed(1)}%
              </span>
            </div>
          );
        },
        sortFn: 'basic',
      }),
    ];

    const contactCols = showWhatsApp
      ? [
          columnHelper.display({
            id: 'whatsapp',
            header: () => <div className="text-center">WhatsApp</div>,
            cell: (info) => {
              const row = info.row.original;
              const sanitized = row.phone
                ? sanitizeWhatsAppPhone(row.phone)
                : '';
              if (!sanitized) {
                return (
                  <div className="text-center text-xs text-slate-400 dark:text-slate-500">—</div>
                );
              }
              const href = buildWhatsAppUrl(
                row.phone ?? '',
                row.full_name,
                matrix.subject_code,
                matrix.subject_name,
                row.attendancePct
              );
              return (
                <div className="flex justify-center">
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Chat</span>
                  </a>
                </div>
              );
            },
          }),
        ]
      : [];

    return columnHelper.columns([
      ...baseCols,
      ...sessionCols,
      ...summaryCols,
      ...contactCols,
    ]);
  }, [
    matrix.sessions,
    matrix.subject_code,
    matrix.subject_name,
    editable,
    showWhatsApp,
    highlightStudentId,
    liveThreshold,
    busyCellKey,
    handleToggleCell,
  ]);

  const table = useTable({
    features,
    data: computedRows,
    columns,
  });

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4 dark:border-slate-800 dark:bg-slate-950/60">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 sm:gap-3 dark:text-slate-400">
          <span>
            <strong className="text-slate-900 dark:text-slate-100">{computedRows.length}</strong>{' '}
            student(s)
          </span>
          <span>·</span>
          <span>
            <strong className="text-slate-900 dark:text-slate-100">{matrix.sessions.length}</strong>{' '}
            session(s)
          </span>
          {editable && (
            <>
              <span className="hidden sm:inline">·</span>
              <span className="text-slate-500 dark:text-slate-400">
                Tap any <code className="font-mono">1</code>/
                <code className="font-mono">0</code> cell to override
              </span>
            </>
          )}
        </div>

        <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
          {editable ? (
            <div className="flex flex-1 items-center justify-between gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 sm:flex-none sm:justify-start dark:border-slate-700 dark:bg-slate-900">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor={`threshold-${matrix.classroom_id}`}
                  className="text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Min %:
                </label>
                <input
                  id={`threshold-${matrix.classroom_id}`}
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={thresholdInput}
                  onChange={(e) => {
                    setThresholdSavedMsg(null);
                    setThresholdInput(e.target.value);
                  }}
                  className="w-16 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-center font-mono text-base font-semibold text-slate-900 focus:border-slate-900 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
                />
              </div>
              <button
                type="button"
                onClick={handleSaveThreshold}
                disabled={savingThreshold}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
              >
                {savingThreshold ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : thresholdSavedMsg ? (
                  <Check className="h-3 w-3 text-emerald-400 dark:text-emerald-600" />
                ) : (
                  <Save className="h-3 w-3" />
                )}
                <span>{thresholdSavedMsg ?? 'Save'}</span>
              </button>
            </div>
          ) : (
            <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
              Min Eligibility: <strong>{liveThreshold}%</strong>
            </span>
          )}

          <button
            type="button"
            onClick={() => exportAttendanceMatrixToCsv(liveMatrix)}
            disabled={computedRows.length === 0}
            className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 shadow-xs transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export .CSV</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Excel-Style Matrix Table */}
      {computedRows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
          No approved students in this selection yet.
        </div>
      ) : (
        <div className="overflow-x-auto overscroll-x-contain rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-slate-100 dark:bg-slate-800">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id} className="border-b border-slate-200 dark:border-slate-700">
                  {headerGroup.headers.map((header) => {
                    const stickyCls = getStickyColumnClass(header.column.id, true);
                    return (
                      <th
                        key={header.id}
                        className={`whitespace-nowrap border-r border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-700 last:border-r-0 dark:border-slate-700 dark:text-slate-300 ${stickyCls}`}
                      >
                        {header.isPlaceholder
                          ? null
                          : flexRender(
                              header.column.columnDef.header,
                              header.getContext()
                            )}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {table.getRowModel().rows.map((row) => {
                const isHighlighted = Boolean(
                  highlightStudentId &&
                    row.original.student_id === highlightStudentId
                );
                return (
                  <tr
                    key={row.id}
                    className={
                      isHighlighted
                        ? 'bg-sky-50/70 hover:bg-sky-50 dark:bg-sky-950/50 dark:hover:bg-sky-950/70'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/60'
                    }
                  >
                    {row.getAllCells().map((cell) => {
                      const stickyCls = getStickyColumnClass(
                        cell.column.id,
                        false,
                        isHighlighted
                      );
                      return (
                        <td
                          key={cell.id}
                          className={`whitespace-nowrap border-r border-slate-200 px-3 py-2 last:border-r-0 dark:border-slate-800 ${stickyCls}`}
                        >
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext()
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
