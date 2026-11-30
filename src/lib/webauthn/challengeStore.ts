import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { getRedisClient } from '@/lib/redis';

const CHALLENGE_TTL_SECONDS = 300;

interface SignedChallengePayload {
  userId: string;
  challenge: string;
  exp: number;
}

function hasRedisEnv(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  );
}

function getChallengeSecret(): string {
  const secret =
    process.env.WEBAUTHN_CHALLENGE_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!secret) {
    throw new Error('Missing server secret for WebAuthn challenge signing.');
  }

  return secret;
}

function signPayload(payload: SignedChallengePayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const signature = createHmac('sha256', getChallengeSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

function verifySignedPayload(token: string): SignedChallengePayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }

  const [encoded, signature] = parts;
  const expectedSig = createHmac('sha256', getChallengeSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SignedChallengePayload;

    if (
      typeof parsed.userId !== 'string' ||
      typeof parsed.challenge !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }

    if (Date.now() > parsed.exp) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

const CHALLENGE_CONFIG = {
  registration: {
    cookieName: 'ag_webauthn_reg',
    redisPrefix: 'webauthn_reg_challenge',
  },
  authentication: {
    cookieName: 'ag_webauthn_auth',
    redisPrefix: 'webauthn_auth_challenge',
  },
} as const;

type ChallengeKind = keyof typeof CHALLENGE_CONFIG;

async function saveChallenge(
  kind: ChallengeKind,
  userId: string,
  challenge: string
): Promise<void> {
  const { cookieName, redisPrefix } = CHALLENGE_CONFIG[kind];

  if (hasRedisEnv()) {
    const redis = getRedisClient();
    await redis.set(`${redisPrefix}:${userId}`, challenge, {
      ex: CHALLENGE_TTL_SECONDS,
    });
  }

  const cookieStore = await cookies();
  const signedToken = signPayload({
    userId,
    challenge,
    exp: Date.now() + CHALLENGE_TTL_SECONDS * 1000,
  });

  cookieStore.set(cookieName, signedToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: CHALLENGE_TTL_SECONDS,
  });
}

async function consumeChallenge(
  kind: ChallengeKind,
  userId: string
): Promise<string | null> {
  const { cookieName, redisPrefix } = CHALLENGE_CONFIG[kind];

  const cookieStore = await cookies();
  const cookieValue = cookieStore.get(cookieName)?.value;
  cookieStore.delete(cookieName);

  if (hasRedisEnv()) {
    const redis = getRedisClient();
    const key = `${redisPrefix}:${userId}`;
    const challenge = await redis.get<string>(key);
    await redis.del(key);
    return challenge ?? null;
  }

  if (!cookieValue) {
    return null;
  }

  const parsed = verifySignedPayload(cookieValue);
  if (!parsed || parsed.userId !== userId) {
    return null;
  }

  return parsed.challenge;
}

/**
 * Saves an ephemeral WebAuthn registration challenge (TTL 5 minutes).
 */
export function saveRegistrationChallenge(
  userId: string,
  challenge: string
): Promise<void> {
  return saveChallenge('registration', userId, challenge);
}

/**
 * Retrieves and invalidates the single-use registration challenge for a user.
 */
export function consumeRegistrationChallenge(
  userId: string
): Promise<string | null> {
  return consumeChallenge('registration', userId);
}

/**
 * Saves an ephemeral WebAuthn authentication assertion challenge (TTL 5 minutes).
 */
export function saveAuthenticationChallenge(
  userId: string,
  challenge: string
): Promise<void> {
  return saveChallenge('authentication', userId, challenge);
}

/**
 * Retrieves and invalidates the single-use authentication challenge for a user.
 */
export function consumeAuthenticationChallenge(
  userId: string
): Promise<string | null> {
  return consumeChallenge('authentication', userId);
}
