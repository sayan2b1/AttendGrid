import { NextResponse } from 'next/server';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { saveAuthenticationChallenge } from '@/lib/webauthn/challengeStore';
import { getWebAuthnConfig } from '@/lib/webauthn/config';

/**
 * Generates WebAuthn authentication assertion options scoped to the
 * authenticated student's registered passkey credential.
 */
export async function POST(request: Request) {
  const auth = await requireApiUser(['STUDENT']);
  if (!auth.ok) {
    return auth.response;
  }

  const { profile } = auth;
  if (!profile.webauthn_credential_id || !profile.webauthn_public_key) {
    return NextResponse.json(
      {
        error:
          'No bound passkey found on your account. Bind your smartphone passkey first.',
      },
      { status: 400 }
    );
  }

  const { rpID } = getWebAuthnConfig(request);

  const options = await generateAuthenticationOptions({
    rpID,
    timeout: 60000,
    allowCredentials: [
      {
        id: profile.webauthn_credential_id,
        transports: ['internal'],
      },
    ],
    userVerification: 'required',
  });

  await saveAuthenticationChallenge(profile.id, options.challenge);

  return NextResponse.json(options);
}
