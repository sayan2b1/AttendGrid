'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MapPin,
  QrCode,
  Square,
  Users,
  X,
} from 'lucide-react';

interface TeacherAttendanceModalProps {
  classroomId: string;
  subjectCode: string;
  subjectName: string;
  disabled?: boolean;
}

type ModalPhase = 'idle' | 'locating' | 'live' | 'ending' | 'ended';

export function TeacherAttendanceModal({
  classroomId,
  subjectCode,
  subjectName,
  disabled = false,
}: TeacherAttendanceModalProps) {
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<ModalPhase>('idle');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [qrPayload, setQrPayload] = useState('');
  const [secondsRemaining, setSecondsRemaining] = useState(15);
  const [presentCount, setPresentCount] = useState(0);
  const [endSummary, setEndSummary] = useState<{
    presentCount: number;
    absentCount: number;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const pollTickRef = useRef(0);
  const stepRef = useRef<number>(0);

  const fetchLatestCode = useCallback(async (activeSessionId: string) => {
    try {
      const res = await fetch(
        `/api/attendance/code?session_id=${encodeURIComponent(activeSessionId)}`,
        { cache: 'no-store' }
      );
      const data = (await res.json()) as {
        code?: string;
        qrPayload?: string;
        secondsRemaining?: number;
        presentCount?: number;
        error?: string;
      };

      if (!res.ok || !data.code || !data.qrPayload) {
        setErrorMessage(data.error ?? 'Live attendance session expired.');
        return;
      }

      stepRef.current = Math.floor(Date.now() / 15000);
      setCode(data.code);
      setQrPayload(data.qrPayload);
      setSecondsRemaining(data.secondsRemaining ?? 15);
      setPresentCount(data.presentCount ?? 0);
      setErrorMessage(null);
    } catch {
      // Transient polling network errors are retried on the next tick.
    }
  }, []);

  useEffect(() => {
    if (!open || phase !== 'live' || !sessionId) {
      return;
    }

    stepRef.current = Math.floor(Date.now() / 15000);

    const timer = window.setInterval(() => {
      pollTickRef.current += 1;
      const nowMs = Date.now();
      const currentStep = Math.floor(nowMs / 15000);
      const elapsedMs = nowMs % 15000;
      const remaining = Math.ceil((15000 - elapsedMs) / 1000) || 15;

      setSecondsRemaining(remaining);

      if (currentStep !== stepRef.current || pollTickRef.current % 3 === 0) {
        stepRef.current = currentStep;
        void fetchLatestCode(sessionId);
      }
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [open, phase, sessionId, fetchLatestCode]);

  function getTeacherPosition(): Promise<GeolocationPosition> {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(
          new Error('Geolocation is not supported by your current browser.')
        );
        return;
      }

      navigator.geolocation.getCurrentPosition(resolve, (geoErr) => {
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          reject(
            new Error(
              'Location permission was denied. Allow high-accuracy GPS so students within 25m can check in.'
            )
          );
          return;
        }
        reject(
          new Error(
            'Could not determine your GPS coordinates. Ensure location services are enabled and retry.'
          )
        );
      }, {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      });
    });
  }

  async function handleStartSession() {
    setOpen(true);
    setErrorMessage(null);
    setEndSummary(null);
    setPhase('locating');

    try {
      const position = await getTeacherPosition();
      const res = await fetch('/api/attendance/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroom_id: classroomId,
          teacher_lat: position.coords.latitude,
          teacher_lng: position.coords.longitude,
        }),
      });

      const data = (await res.json()) as {
        session_id?: string;
        code?: string;
        qrPayload?: string;
        secondsRemaining?: number;
        error?: string;
      };

      if (!res.ok || !data.session_id || !data.code || !data.qrPayload) {
        setErrorMessage(
          data.error ?? 'Failed to start live attendance session.'
        );
        setPhase('idle');
        return;
      }

      pollTickRef.current = 0;
      setSessionId(data.session_id);
      setCode(data.code);
      setQrPayload(data.qrPayload);
      setSecondsRemaining(data.secondsRemaining ?? 15);
      setPresentCount(0);
      setPhase('live');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to start live attendance session.'
      );
      setPhase('idle');
    }
  }

  async function handleEndSession() {
    if (!sessionId) {
      return;
    }

    setErrorMessage(null);
    setPhase('ending');

    try {
      const res = await fetch('/api/attendance/end', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId }),
      });

      const data = (await res.json()) as {
        presentCount?: number;
        absentCount?: number;
        error?: string;
      };

      if (!res.ok) {
        setErrorMessage(data.error ?? 'Failed to end session.');
        setPhase('live');
        return;
      }

      setEndSummary({
        presentCount: data.presentCount ?? presentCount,
        absentCount: data.absentCount ?? 0,
      });
      setPhase('ended');
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error ending session.'
      );
      setPhase('live');
    }
  }

  function handleClose() {
    if (phase === 'locating' || phase === 'ending') {
      return;
    }
    setOpen(false);
    setPhase('idle');
    setSessionId(null);
    setCode('');
    setQrPayload('');
    setEndSummary(null);
    setErrorMessage(null);
  }

  const progressPct = Math.max(
    0,
    Math.min(100, (secondsRemaining / 15) * 100)
  );

  return (
    <>
      <button
        type="button"
        onClick={handleStartSession}
        disabled={disabled}
        className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
      >
        <QrCode className="h-4 w-4" />
        <span>Take Attendance</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4 dark:bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-labelledby="live-attendance-title"
        >
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {subjectCode}
                </span>
                <h2
                  id="live-attendance-title"
                  className="mt-1.5 text-xl font-bold text-slate-900 dark:text-slate-100"
                >
                  {subjectName}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleClose}
                disabled={phase === 'locating' || phase === 'ending'}
                aria-label="Close live attendance modal"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>{errorMessage}</span>
              </div>
            )}

            {phase === 'locating' && (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                  <MapPin className="h-6 w-6 animate-pulse" />
                </div>
                <p className="mt-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Capturing classroom GPS anchor…
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Stored ephemerally in Redis only for the 25m geofence check.
                </p>
              </div>
            )}

            {phase === 'idle' && (
              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={handleClose}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleStartSession}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                >
                  Retry GPS &amp; Start
                </button>
              </div>
            )}

            {(phase === 'live' || phase === 'ending') && (
              <div className="mt-5 space-y-5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                    LIVE · 15s Rotating Code
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                    <Users className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                    {presentCount} Marked Present
                  </span>
                </div>

                <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="rounded-xl bg-white p-3 shadow-xs">
                    <QRCodeSVG
                      value={qrPayload}
                      size={220}
                      level="M"
                      marginSize={2}
                    />
                  </div>

                  <p className="mt-4 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    6-Character Fallback Code
                  </p>
                  <p className="mt-1 font-mono text-3xl font-bold tracking-[0.28em] text-slate-900 dark:text-slate-100">
                    {code}
                  </p>

                  <div className="mt-4 w-full max-w-xs space-y-1.5">
                    <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Next code refresh</span>
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {secondsRemaining}s
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-slate-900 transition-all duration-700 dark:bg-slate-100"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ending closes the window and marks remaining students as 0.
                  </p>
                  <button
                    type="button"
                    onClick={handleEndSession}
                    disabled={phase === 'ending'}
                    className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-60 sm:w-auto"
                  >
                    {phase === 'ending' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Square className="h-4 w-4 fill-current" />
                    )}
                    <span>
                      {phase === 'ending' ? 'Ending…' : 'End Attendance'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {phase === 'ended' && endSummary && (
              <div className="mt-5 space-y-5">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <div>
                      <h3 className="text-sm font-semibold">
                        Session Completed &amp; Redis Purged
                      </h3>
                      <p className="mt-1 text-xs">
                        {endSummary.presentCount} student(s) marked Present (1)
                        and {endSummary.absentCount} marked Absent (0).
                      </p>
                    </div>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
