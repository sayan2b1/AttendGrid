import type { ClassroomAttendanceMatrix } from '@/lib/data/attendanceMatrix';

function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = raw === null || raw === undefined ? '' : String(raw);
  // Guard against spreadsheet formula execution when opened in Excel/Sheets
  const safeStr = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safeStr)) {
    return `"${safeStr.replace(/"/g, '""')}"`;
  }
  return safeStr;
}

/**
 * Generates and downloads a formatted Excel-compatible CSV file directly
 * from the active attendance matrix state.
 */
export function exportAttendanceMatrixToCsv(
  matrix: ClassroomAttendanceMatrix,
  filenamePrefix?: string
): void {
  const headers = [
    'Class Roll No',
    'Student Name',
    ...matrix.sessions.map((s) => `${s.session_date} ${s.start_time.slice(0, 5)}`),
    'Total Present',
    'Total Sessions',
    'Attendance %',
  ];

  const csvRows = [headers.map(escapeCsvCell).join(',')];

  for (const row of matrix.rows) {
    const pctString =
      row.attendancePct !== null ? `${row.attendancePct.toFixed(2)}%` : 'N/A';

    const values = [
      row.class_roll_no,
      row.full_name,
      ...matrix.sessions.map((s) => {
        const val = row.records[s.id];
        return val === 1 || val === 0 ? val : '';
      }),
      row.totalPresent,
      row.totalRecordedSessions,
      pctString,
    ];

    csvRows.push(values.map(escapeCsvCell).join(','));
  }

  const csvContent = `\uFEFF${csvRows.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const safeCode = (filenamePrefix ?? matrix.subject_code ?? 'attendance')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .toLowerCase();
  const dateTag = new Date().toISOString().slice(0, 10);

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${safeCode}_attendance_${dateTag}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
