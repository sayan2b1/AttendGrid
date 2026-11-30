import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { resolvePostAuthDestination } from '@/lib/auth/routing';
import { hasSupabaseEnv } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';

const VALID_OTP_TYPES = new Set<EmailOtpType>([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
]);

function getRedirectOrigin(request: NextRequest, requestUrl: URL): string {
  const forwardedHost = request.headers.get('x-forwarded-host');
  const forwardedProto = request.headers.get('x-forwarded-proto') ?? 'https';

  if (process.env.NODE_ENV !== 'development' && forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }

  return requestUrl.origin;
}

function redirectToLoginWithError(origin: string, message: string): NextResponse {
  const url = new URL('/login', origin);
  url.searchParams.set('error', message);
  return NextResponse.redirect(url);
}

/**
 * Handles OAuth PKCE code exchange, email OTP verification, and post-login
 * routing based on whether the authenticated user already has a `users` profile.
 */
export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const origin = getRedirectOrigin(request, requestUrl);

  if (!hasSupabaseEnv()) {
    return redirectToLoginWithError(
      origin,
      'Supabase environment variables are not configured.'
    );
  }

  const oauthError =
    requestUrl.searchParams.get('error_description') ??
    requestUrl.searchParams.get('error');
  if (oauthError) {
    return redirectToLoginWithError(origin, oauthError);
  }

  const supabase = await createClient();
  const code = requestUrl.searchParams.get('code');
  const tokenHash = requestUrl.searchParams.get('token_hash');
  const otpType = requestUrl.searchParams.get('type');
  const nextParam = requestUrl.searchParams.get('next');

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return redirectToLoginWithError(origin, error.message);
    }
  } else if (tokenHash && otpType && VALID_OTP_TYPES.has(otpType as EmailOtpType)) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType as EmailOtpType,
    });
    if (error) {
      return redirectToLoginWithError(origin, error.message);
    }
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return redirectToLoginWithError(
      origin,
      userError?.message ?? 'Your session could not be verified. Please sign in again.'
    );
  }

  const { path, error } = await resolvePostAuthDestination(
    supabase,
    user.id,
    nextParam
  );

  if (error) {
    return redirectToLoginWithError(origin, error);
  }

  return NextResponse.redirect(new URL(path, origin));
}
