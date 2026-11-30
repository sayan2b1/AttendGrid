import { NextResponse } from 'next/server';
import {
  verifyAuthenticationResponse,
  type AuthenticationResponseJSON,
} from '@simplewebauthn/server';
import {
  getLiveSessionFromRedis,
  hasRedisEnv,
  isDeviceUsedInSession,
  lockDeviceInSession,
} from '@/lib/attendance/redisSession';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { isWithinGeofence } from '@/lib/security/geofence';
import { verifyRotatingCode } from '@/lib/security/hmacCode';
import { hasSupabaseServiceRoleEnv } from '@/lib/supabase/env';
import { createAdminClient } from '@/lib/supabase/server';
import { markAttendanceSchema } from '@/lib/validation/attendance';
import { consumeAuthenticationChallenge } from '@/lib/webauthn/challengeStore';
import { getWebAuthnConfig } from '@/lib/webauthn/config';

/**
 * Executes the strict 6-step ephemeral anti-proxy verification pipeline before
 * writing ONLY `(session_id, student_id, 1)` to PostgreSQL `attendance_records`.
 * Never persists or logs GPS coordinates, IP addresses, or hardware hashes.
 */
export async function POST(request: Request) {
  const auth = await requireApiUser(['STUDENT']);
  if (!auth.ok) {
    return auth.response;
  }

  if (!hasRedisEnv()) {
    return NextResponse.json(
      { error: 'Upstash Redis environment variables are not configured.' },
      { status: 503 }
    );
  }

  if (!hasSupabaseServiceRoleEnv()) {
    return NextResponse.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY is required to record verified attendance.' },
      { status: 503 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = markAttendanceSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          'Invalid attendance submission payload.',
      },
      { status: 400 }
    );
  }

  const {
    session_id,
    code,
    student_lat,
    student_lng,
    gps_accuracy,
    hardware_hash,
    webauthn_assertion,
  } = parsed.data;

  const normalizedHardwareHash = hardware_hash.toLowerCase();

  // --------------------------------------------------------------------------
  // 1. Redis session exists and is live
  // --------------------------------------------------------------------------
  const liveSession = await getLiveSessionFromRedis(session_id);
  if (!liveSession) {
    return NextResponse.json(
      { error: 'Attendance window has expired or is not active.' },
      { status: 410 }
    );
  }

  // --------------------------------------------------------------------------
  // 2. Authenticated student has status = 'APPROVED' in classroom_enrollments
  //    for that exact classroom_id (and DB session is LIVE)
  // --------------------------------------------------------------------------
  const admin = createAdminClient();
  const [{ data: enrollment }, { data: dbSession }] = await Promise.all([
    admin
      .from('classroom_enrollments')
      .select('status')
      .eq('classroom_id', liveSession.classroom_id)
      .eq('student_id', auth.profile.id)
      .maybeSingle(),
    admin
      .from('class_sessions')
      .select('id, classroom_id, status')
      .eq('id', session_id)
      .maybeSingle(),
  ]);

  if (!enrollment || enrollment.status !== 'APPROVED') {
    return NextResponse.json(
      { error: 'You are not an approved student in this classroom.' },
      { status: 403 }
    );
  }

  if (
    !dbSession ||
    dbSession.status !== 'LIVE' ||
    dbSession.classroom_id !== liveSession.classroom_id
  ) {
    return NextResponse.json(
      { error: 'This attendance session is no longer live.' },
      { status: 410 }
    );
  }

  // --------------------------------------------------------------------------
  // 3. 6-digit code matches current or previous 15-second HMAC window
  // --------------------------------------------------------------------------
  if (!verifyRotatingCode(liveSession.secret_seed, code)) {
    return NextResponse.json(
      { error: 'Invalid or expired 6-character code. Scan the latest QR code.' },
      { status: 400 }
    );
  }

  // --------------------------------------------------------------------------
  // 4. Haversine distance between teacher and student is within geofence
  // --------------------------------------------------------------------------
  const geofence = isWithinGeofence({
    teacherLat: liveSession.teacher_lat,
    teacherLng: liveSession.teacher_lng,
    studentLat: student_lat,
    studentLng: student_lng,
    gpsAccuracy: gps_accuracy,
  });

  if (!geofence.allowed) {
    return NextResponse.json(
      {
        error: `You are outside the ${geofence.maxAllowedMeters}m classroom geofence (${Math.round(geofence.distanceMeters)}m away). Move closer to your instructor and retry.`,
      },
      { status: 403 }
    );
  }

  // --------------------------------------------------------------------------
  // 5. WebAuthn signature verifies against users.webauthn_public_key
  // --------------------------------------------------------------------------
  const credentialId = auth.profile.webauthn_credential_id;
  const publicKeyB64 = auth.profile.webauthn_public_key;

  if (!credentialId || !publicKeyB64) {
    return NextResponse.json(
      { error: 'No bound smartphone passkey found on your account.' },
      { status: 400 }
    );
  }

  if (webauthn_assertion.id !== credentialId) {
    return NextResponse.json(
      { error: 'Passkey does not match the device bound to your account.' },
      { status: 403 }
    );
  }

  const expectedChallenge = await consumeAuthenticationChallenge(auth.profile.id);
  if (!expectedChallenge) {
    return NextResponse.json(
      { error: 'Passkey verification challenge expired. Please try again.' },
      { status: 400 }
    );
  }

  const { rpID, expectedOrigin } = getWebAuthnConfig(request);
  const publicKeyBytes = Uint8Array.from(
    Buffer.from(publicKeyB64, 'base64url')
  );

  try {
    const verification = await verifyAuthenticationResponse({
      response: webauthn_assertion as unknown as AuthenticationResponseJSON,
      expectedChallenge,
      expectedOrigin,
      expectedRPID: rpID,
      credential: {
        id: credentialId,
        publicKey: publicKeyBytes,
        counter: 0,
      },
      requireUserVerification: true,
    });

    if (!verification.verified) {
      return NextResponse.json(
        { error: 'Biometric / device passkey signature could not be verified.' },
        { status: 403 }
      );
    }
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Passkey verification failed: ${err.message}`
            : 'Passkey verification failed.',
      },
      { status: 403 }
    );
  }

  // --------------------------------------------------------------------------
  // 6. Neither hardware_hash nor webauthn_credential_id exists in
  //    Redis Set used_devices:{session_id}
  // --------------------------------------------------------------------------
  const alreadyUsed = await isDeviceUsedInSession(
    session_id,
    normalizedHardwareHash,
    credentialId
  );

  if (alreadyUsed) {
    return NextResponse.json(
      {
        error:
          'This device has already been used to mark attendance in this live session.',
      },
      { status: 409 }
    );
  }

  // --------------------------------------------------------------------------
  // All 6 checks passed: write ONLY binary 1, lock device in Redis, discard GPS
  // --------------------------------------------------------------------------
  const { error: markError } = await admin.from('attendance_records').upsert(
    {
      session_id,
      student_id: auth.profile.id,
      status: 1,
    },
    { onConflict: 'session_id,student_id' }
  );

  if (markError) {
    return NextResponse.json(
      { error: `Failed to record attendance: ${markError.message}` },
      { status: 500 }
    );
  }

  await lockDeviceInSession(session_id, normalizedHardwareHash, credentialId);

  return NextResponse.json({
    ok: true,
    session_id,
    status: 1,
  });
}
