import { NextResponse } from 'next/server';
import {
  verifyRegistrationResponse,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { z } from 'zod';
import { hasSupabaseEnv } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { consumeRegistrationChallenge } from '@/lib/webauthn/challengeStore';
import { getWebAuthnConfig } from '@/lib/webauthn/config';

const registrationPayloadSchema = z.object({
  response: z.object({
    id: z.string().min(1),
    rawId: z.string().min(1),
    response: z.object({
      clientDataJSON: z.string().min(1),
      attestationObject: z.string().min(1),
      authenticatorData: z.string().optional(),
      transports: z.array(z.string()).optional(),
      publicKeyAlgorithm: z.number().optional(),
      publicKey: z.string().optional(),
    }),
    authenticatorAttachment: z.enum(['platform', 'cross-platform']).optional(),
    clientExtensionResults: z.record(z.string(), z.unknown()).default({}),
    type: z.literal('public-key'),
  }),
});

/**
 * Verifies the WebAuthn attestation response from the student's device and stores
 * only `webauthn_credential_id` and `webauthn_public_key` in the `users` table.
 */
export async function POST(request: Request) {
  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: 'Supabase environment variables are not configured.' },
      { status: 503 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user: authUser },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !authUser) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401 }
    );
  }

  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select('id, role, webauthn_credential_id')
    .eq('id', authUser.id)
    .maybeSingle();

  if (profileError) {
    return NextResponse.json(
      { error: `Could not load user profile: ${profileError.message}` },
      { status: 500 }
    );
  }

  if (!profile) {
    return NextResponse.json(
      { error: 'Student profile must exist before device verification.' },
      { status: 400 }
    );
  }

  if (profile.role !== 'STUDENT') {
    return NextResponse.json(
      { error: 'Only Student accounts bind a WebAuthn passkey.' },
      { status: 403 }
    );
  }

  if (profile.webauthn_credential_id) {
    return NextResponse.json(
      { error: 'A passkey is already registered for this account.' },
      { status: 409 }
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

  const parsed = registrationPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          'Invalid WebAuthn registration payload.',
      },
      { status: 400 }
    );
  }

  const expectedChallenge = await consumeRegistrationChallenge(profile.id);
  if (!expectedChallenge) {
    return NextResponse.json(
      {
        error:
          'Registration challenge expired or missing. Please tap Bind Device again.',
      },
      { status: 400 }
    );
  }

  const { rpID, expectedOrigin } = getWebAuthnConfig(request);

  try {
    const verification = await verifyRegistrationResponse({
      response: parsed.data.response as unknown as RegistrationResponseJSON,
      expectedChallenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserPresence: true,
      requireUserVerification: true,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json(
        { error: 'Passkey verification failed. Please try again.' },
        { status: 400 }
      );
    }

    const { credential } = verification.registrationInfo;
    const publicKeyBase64Url = Buffer.from(credential.publicKey).toString(
      'base64url'
    );

    const { error: updateError } = await supabase
      .from('users')
      .update({
        webauthn_credential_id: credential.id,
        webauthn_public_key: publicKeyBase64Url,
      })
      .eq('id', profile.id);

    if (updateError) {
      return NextResponse.json(
        { error: `Failed to save passkey credential: ${updateError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      verified: true,
      redirectTo: '/dashboard/student',
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'WebAuthn registration verification failed.',
      },
      { status: 400 }
    );
  }
}
