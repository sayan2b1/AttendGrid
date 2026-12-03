'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  browserSupportsWebAuthn,
  startRegistration,
  WebAuthnError,
} from '@simplewebauthn/browser';
import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/browser';
import {
  AlertCircle,
  CheckCircle2,
  Fingerprint,
  Loader2,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';

interface PasskeyBindingCardProps {
  studentName: string;
  email: string;
  redirectOnSuccess?: boolean;
}

function formatWebAuthnClientError(err: unknown): string {
  if (err instanceof WebAuthnError) {
    if (err.name === 'NotAllowedError') {
      return 'Device verification was cancelled or timed out. Tap "Bind This Device" to try again using your fingerprint, face unlock, or screen lock PIN.';
    }
    if (err.name === 'InvalidStateError') {
      return 'A passkey for this account already exists on this authenticator.';
    }
    if (err.name === 'NotSupportedError' || err.name === 'SecurityError') {
      return 'This browser or device does not support platform passkeys here. Use a modern mobile browser over HTTPS (or localhost) with a screen lock enabled.';
    }
    return err.message;
  }

  if (err instanceof Error) {
    return err.message;
  }

  return 'Could not complete device binding. Please try again.';
}

export function PasskeyBindingCard({
  studentName,
  email,
  redirectOnSuccess = true,
}: PasskeyBindingCardProps) {
  const router = useRouter();
  const [binding, setBinding] = useState(false);
  const [bound, setBound] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleBindDevice() {
    setErrorMessage(null);

    if (!browserSupportsWebAuthn()) {
      setErrorMessage(
        'WebAuthn passkeys are not supported in this browser. Open AttendGrid in Chrome, Safari, or Edge on your phone over HTTPS.'
      );
      return;
    }

    setBinding(true);

    try {
      const optionsRes = await fetch('/api/webauthn/register-options', {
        method: 'POST',
      });

      const optionsData = (await optionsRes.json()) as
        | PublicKeyCredentialCreationOptionsJSON
        | { error: string };

      if (!optionsRes.ok || !('challenge' in optionsData)) {
        const message =
          'error' in optionsData
            ? optionsData.error
            : 'Failed to prepare WebAuthn device registration.';
        setErrorMessage(message);
        setBinding(false);
        return;
      }

      const attestation = await startRegistration({
        optionsJSON: optionsData,
      });

      const verifyRes = await fetch('/api/webauthn/register-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ response: attestation }),
      });

      const verifyData = (await verifyRes.json()) as {
        verified?: boolean;
        redirectTo?: string;
        error?: string;
      };

      if (!verifyRes.ok || !verifyData.verified) {
        setErrorMessage(
          verifyData.error ?? 'Device verification failed on server.'
        );
        setBinding(false);
        return;
      }

      setBound(true);
      setBinding(false);

      if (redirectOnSuccess) {
        router.replace(verifyData.redirectTo ?? '/dashboard/student');
        router.refresh();
      } else {
        router.refresh();
      }
    } catch (err) {
      setErrorMessage(formatWebAuthnClientError(err));
      setBinding(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Bind Your Physical Smartphone
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Register a hardware-backed passkey using your phone&apos;s{' '}
              <span className="font-medium text-slate-800 dark:text-slate-200">
                fingerprint sensor, face unlock, or screen lock PIN
              </span>{' '}
              for <span className="font-medium text-slate-800 dark:text-slate-200">{studentName}</span>{' '}
              ({email}).
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span>
          Zero-log privacy: only your WebAuthn credential ID and public key are
          saved. Biometric data never leaves your phone.
        </span>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {bound ? (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          <div className="flex items-center gap-2.5 font-medium">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            <span>Device passkey verified! Redirecting to Student Dashboard…</span>
          </div>
          <Loader2 className="h-4 w-4 animate-spin text-emerald-700 dark:text-emerald-300" />
        </div>
      ) : (
        <button
          type="button"
          onClick={handleBindDevice}
          disabled={binding}
          className="flex min-h-11 w-full items-center justify-center gap-2.5 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white dark:focus:ring-slate-400/20"
        >
          {binding ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Waiting for biometric or device PIN…</span>
            </>
          ) : (
            <>
              <Fingerprint className="h-4 w-4" />
              <span>Bind This Device with Passkey</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
