'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { startAuthentication, WebAuthnError } from '@simplewebauthn/browser';
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Fingerprint,
  Loader2,
  MapPin,
  QrCode,
  X,
} from 'lucide-react';
import { computeHardwareHash } from '@/lib/security/hardwareHash';

interface StudentScannerModalProps {
  hasPasskey: boolean;
  hasApprovedClassrooms: boolean;
}

interface ResolvedSession {
  session_id: string;
  code: string;
  classroom_id: string;
  subject_code: string;
  subject_name: string;
}

interface EphemeralCoords {
  lat: number;
  lng: number;
  accuracy: number;
}

type ScannerPhase =
  | 'closed'
  | 'locating'
  | 'scan'
  | 'resolving'
  | 'confirm'
  | 'marking'
  | 'success';

function formatWebAuthnMarkError(err: unknown): string {
  if (err instanceof WebAuthnError) {
    if (err.name === 'NotAllowedError') {
      return 'Biometric / device PIN verification was cancelled or timed out. Tap "Mark my attendance" to retry.';
    }
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'Could not verify device passkey.';
}

export function StudentScannerModal({
  hasPasskey,
  hasApprovedClassrooms,
}: StudentScannerModalProps) {
  const router = useRouter();
  const readerElementId = `attendgrid-qr-reader-${useId().replace(/:/g, '')}`;

  const [phase, setPhase] = useState<ScannerPhase>('closed');
  const [manualCode, setManualCode] = useState('');
  const [coords, setCoords] = useState<EphemeralCoords | null>(null);
  const [resolved, setResolved] = useState<ResolvedSession | null>(null);
  const [cameraWarning, setCameraWarning] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scanLockedRef = useRef(false);

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (!instance) {
      return;
    }

    try {
      if (instance.isScanning) {
        await instance.stop();
      }
    } catch {
      // Ignore stop errors if stream already closed.
    }

    try {
      instance.clear();
    } catch {
      // Ignore DOM cleanup errors on unmount.
    }
  }, []);

  const resolveCodeOnServer = useCallback(
    async (sessionId: string | undefined, code: string) => {
      setErrorMessage(null);
      setPhase('resolving');
      await stopCamera();

      try {
        const res = await fetch('/api/attendance/resolve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            session_id: sessionId,
            code: code.trim().toUpperCase(),
          }),
        });

        const data = (await res.json()) as
          | ResolvedSession
          | { error: string };

        if (!res.ok || !('session_id' in data)) {
          setErrorMessage(
            'error' in data
              ? data.error
              : 'Could not match code to an active classroom session.'
          );
          scanLockedRef.current = false;
          setPhase('scan');
          return;
        }

        setResolved(data);
        setPhase('confirm');
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Network error validating code.'
        );
        scanLockedRef.current = false;
        setPhase('scan');
      }
    },
    [stopCamera]
  );

  // Start / stop Html5Qrcode camera whenever modal enters/leaves 'scan' phase
  useEffect(() => {
    if (phase !== 'scan') {
      void stopCamera();
      return;
    }

    let cancelled = false;
    scanLockedRef.current = false;

    const startCamera = async () => {
      try {
        const scanner = new Html5Qrcode(readerElementId, { verbose: false });
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 220, height: 220 },
          },
          (decodedText) => {
            if (scanLockedRef.current || cancelled) {
              return;
            }
            scanLockedRef.current = true;

            let parsedSid: string | undefined;
            let parsedCode = decodedText.trim().toUpperCase();

            try {
              const obj = JSON.parse(decodedText) as {
                sid?: unknown;
                code?: unknown;
              };
              if (typeof obj.sid === 'string' && typeof obj.code === 'string') {
                parsedSid = obj.sid;
                parsedCode = obj.code.trim().toUpperCase();
              }
            } catch {
              // Plain 6-character string fallback
            }

            if (!/^[A-Z0-9]{6}$/.test(parsedCode)) {
              scanLockedRef.current = false;
              setErrorMessage(
                'Scanned QR code is not a valid AttendGrid attendance payload.'
              );
              return;
            }

            void resolveCodeOnServer(parsedSid, parsedCode);
          },
          () => {
            // Ignore per-frame decode misses while scanning.
          }
        );

        if (cancelled) {
          await stopCamera();
        }
      } catch {
        if (!cancelled) {
          setCameraWarning(
            'Camera unavailable or permission denied. Enter the 6-character code shown by your teacher below.'
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      void stopCamera();
    };
  }, [phase, readerElementId, resolveCodeOnServer, stopCamera]);

  function requestPreciseGps(): Promise<EphemeralCoords> {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation is not supported by your browser.'));
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          });
        },
        (geoErr) => {
          if (geoErr.code === geoErr.PERMISSION_DENIED) {
            reject(
              new Error(
                'Location permission denied. Enable precise GPS before scanning so classroom proximity can be verified.'
              )
            );
            return;
          }
          reject(
            new Error(
              'Unable to acquire GPS fix. Move near a window or enable precise location and try again.'
            )
          );
        },
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0,
        }
      );
    });
  }

  async function handleOpenScanner() {
    if (!hasPasskey || !hasApprovedClassrooms) {
      return;
    }

    setErrorMessage(null);
    setCameraWarning(null);
    setManualCode('');
    setResolved(null);
    setPhase('locating');

    try {
      // Request precise GPS BEFORE opening camera viewfinder
      const position = await requestPreciseGps();
      setCoords(position);
      setPhase('scan');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not access GPS.'
      );
      setPhase('closed');
    }
  }

  async function handleManualSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = manualCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(cleaned)) {
      setErrorMessage('Enter the 6-character uppercase alphanumeric code.');
      return;
    }

    await resolveCodeOnServer(undefined, cleaned);
  }

  async function handleMarkAttendance() {
    if (!resolved) {
      return;
    }

    setErrorMessage(null);
    setPhase('marking');

    try {
      const freshCoords = await requestPreciseGps().catch(() => coords);
      if (!freshCoords) {
        setErrorMessage('GPS coordinates are unavailable. Please retry.');
        setPhase('confirm');
        return;
      }

      const [hardwareHash, authOptsRes] = await Promise.all([
        computeHardwareHash(),
        fetch('/api/webauthn/auth-options', { method: 'POST' }),
      ]);

      const authOptsData = (await authOptsRes.json()) as
        | PublicKeyCredentialRequestOptionsJSON
        | { error: string };

      if (!authOptsRes.ok || !('challenge' in authOptsData)) {
        setErrorMessage(
          'error' in authOptsData
            ? authOptsData.error
            : 'Could not initialize passkey challenge.'
        );
        setPhase('confirm');
        return;
      }

      const assertion = await startAuthentication({
        optionsJSON: authOptsData,
      });

      const markRes = await fetch('/api/attendance/mark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: resolved.session_id,
          code: resolved.code,
          student_lat: freshCoords.lat,
          student_lng: freshCoords.lng,
          gps_accuracy: freshCoords.accuracy,
          hardware_hash: hardwareHash,
          webauthn_assertion: assertion,
        }),
      });

      const markData = (await markRes.json()) as {
        ok?: boolean;
        error?: string;
      };

      if (!markRes.ok || !markData.ok) {
        setErrorMessage(
          markData.error ?? 'Attendance verification did not pass.'
        );
        setPhase('confirm');
        return;
      }

      setPhase('success');
      router.refresh();
    } catch (err) {
      setErrorMessage(formatWebAuthnMarkError(err));
      setPhase('confirm');
    }
  }

  async function handleClose() {
    if (phase === 'marking') {
      return;
    }
    await stopCamera();
    setPhase('closed');
    setResolved(null);
    setErrorMessage(null);
    setCameraWarning(null);
  }

  const ctaDisabled = !hasPasskey || !hasApprovedClassrooms;

  return (
    <>
      <div className="rounded-2xl border border-slate-900/10 bg-slate-900 p-4 text-white shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Live Classroom Check-In
            </p>
            <h2 className="mt-1 text-lg font-bold sm:text-xl">Mark Your Attendance</h2>
            <p className="mt-1 text-xs text-slate-300">
              {!hasPasskey
                ? 'Bind your smartphone passkey below to unlock QR attendance.'
                : !hasApprovedClassrooms
                  ? 'Join a classroom and get teacher approval before scanning.'
                  : 'Requests high-accuracy GPS first, then opens your QR camera & passkey check.'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleOpenScanner}
            disabled={ctaDisabled || phase === 'locating'}
            className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2.5 rounded-xl bg-white px-5 py-3 text-sm font-bold text-slate-900 shadow-xs transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {phase === 'locating' ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Getting GPS…</span>
              </>
            ) : (
              <>
                <QrCode className="h-4 w-4" />
                <span>Scan QR Code</span>
              </>
            )}
          </button>
        </div>

        {errorMessage && phase === 'closed' && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-400/40 bg-rose-950/60 p-3 text-xs text-rose-100"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      {phase !== 'closed' && phase !== 'locating' && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4 dark:bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-scanner-title"
        >
          <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h2
                  id="student-scanner-title"
                  className="text-lg font-bold text-slate-900 dark:text-slate-100"
                >
                  {phase === 'confirm' || phase === 'marking'
                    ? 'Confirm Attendance'
                    : phase === 'success'
                      ? 'Attendance Recorded'
                      : 'Scan Classroom QR Code'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Zero-log check: GPS &amp; passkey verified ephemerally only.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                disabled={phase === 'marking'}
                aria-label="Close scanner modal"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>{errorMessage}</span>
              </div>
            )}

            {phase === 'scan' && (
              <div className="mt-4 space-y-5">
                {coords && (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      Precise GPS locked (±{Math.round(coords.accuracy)}m)
                    </span>
                  </div>
                )}

                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-slate-700">
                  <div id={readerElementId} className="min-h-[200px] w-full sm:min-h-[240px]" />
                </div>

                {cameraWarning && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200">
                    <Camera className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>{cameraWarning}</span>
                  </div>
                )}

                <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                  <label
                    htmlFor="manual_attendance_code"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Unable to scan? Enter 6-digit code manually
                  </label>
                  <form onSubmit={handleManualSubmit} className="flex gap-2">
                    <input
                      id="manual_attendance_code"
                      type="text"
                      maxLength={6}
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                      value={manualCode}
                      onChange={(e) =>
                        setManualCode(
                          e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
                        )
                      }
                      placeholder="e.g. A7K92P"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-base uppercase tracking-[0.2em] text-slate-900 placeholder:font-sans placeholder:text-sm placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400 dark:focus:ring-slate-400/20"
                    />
                    <button
                      type="submit"
                      disabled={manualCode.trim().length !== 6}
                      className="min-h-11 shrink-0 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                    >
                      Verify
                    </button>
                  </form>
                </div>
              </div>
            )}

            {phase === 'resolving' && (
              <div className="flex flex-col items-center py-10 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-slate-900 dark:text-slate-100" />
                <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
                  Verifying live session code…
                </p>
              </div>
            )}

            {(phase === 'confirm' || phase === 'marking') && resolved && (
              <div className="mt-5 space-y-5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                  <span className="rounded-md bg-white px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700">
                    {resolved.subject_code}
                  </span>
                  <h3 className="mt-2 text-lg font-bold text-slate-900 dark:text-slate-100">
                    {resolved.subject_name}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Code:{' '}
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {resolved.code}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleMarkAttendance}
                  disabled={phase === 'marking'}
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {phase === 'marking' ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Verifying passkey &amp; geofence…</span>
                    </>
                  ) : (
                    <>
                      <Fingerprint className="h-4 w-4" />
                      <span>Mark my attendance</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setResolved(null);
                    setPhase('scan');
                  }}
                  disabled={phase === 'marking'}
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  Scan or Enter a Different Code
                </button>
              </div>
            )}

            {phase === 'success' && resolved && (
              <div className="mt-5 space-y-5">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <div>
                      <h3 className="text-sm font-bold">
                        Marked Present (1)
                      </h3>
                      <p className="mt-1 text-xs">
                        Your attendance for{' '}
                        <span className="font-semibold">
                          {resolved.subject_name}
                        </span>{' '}
                        has been verified and saved.
                      </p>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                >
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
