import { NextResponse } from 'next/server';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import { hasSupabaseEnv } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { saveRegistrationChallenge } from '@/lib/webauthn/challengeStore';
import { getWebAuthnConfig } from '@/lib/webauthn/config';

/**
 * Generates WebAuthn registration options for an onboarded Student to bind
 * their current physical device's platform authenticator (fingerprint/face/PIN).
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
    .select('id, role, full_name, email, webauthn_credential_id')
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
      { error: 'Complete onboarding profile creation before binding a device.' },
      { status: 400 }
    );
  }

  if (profile.role !== 'STUDENT') {
    return NextResponse.json(
      { error: 'WebAuthn device binding is only required for Student accounts.' },
      { status: 403 }
    );
  }

  if (profile.webauthn_credential_id) {
    return NextResponse.json(
      {
        error:
          'A passkey is already bound to this account. Request a device reset from a classroom teacher before binding a new device.',
      },
      { status: 409 }
    );
  }

  const { rpName, rpID } = getWebAuthnConfig(request);

  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: profile.email,
    userID: new TextEncoder().encode(profile.id),
    userDisplayName: profile.full_name,
    attestationType: 'none',
    timeout: 60000,
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      residentKey: 'preferred',
      userVerification: 'required',
    },
    preferredAuthenticatorType: 'localDevice',
  });

  await saveRegistrationChallenge(profile.id, options.challenge);

  return NextResponse.json(options);
}
