export interface WebAuthnConfig {
  rpName: string;
  rpID: string;
  expectedOrigin: string | string[];
}

/**
 * Resolves WebAuthn RP settings from environment variables with request-host fallback
 * for localhost and preview deployments.
 */
export function getWebAuthnConfig(request: Request): WebAuthnConfig {
  const rpName =
    process.env.WEBAUTHN_RP_NAME?.trim() || 'College Attendance Portal';

  const requestUrl = new URL(request.url);
  const forwardedHost = request.headers.get('x-forwarded-host');
  const hostHeader = forwardedHost ?? request.headers.get('host') ?? requestUrl.host;
  const derivedRpId = hostHeader.split(':')[0] || 'localhost';

  const rpID = process.env.WEBAUTHN_RP_ID?.trim() || derivedRpId;

  const envOrigin = process.env.WEBAUTHN_ORIGIN?.trim();
  if (envOrigin) {
    const origins = envOrigin
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    return {
      rpName,
      rpID,
      expectedOrigin: origins.length === 1 ? origins[0] : origins,
    };
  }

  const originHeader = request.headers.get('origin');
  return {
    rpName,
    rpID,
    expectedOrigin: originHeader || requestUrl.origin,
  };
}
