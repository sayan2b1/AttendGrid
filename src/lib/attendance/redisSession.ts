import { getRedisClient } from '@/lib/redis';

export const LIVE_SESSION_TTL_SECONDS = 15 * 60;

export interface LiveSessionRedisPayload {
  classroom_id: string;
  teacher_lat: number;
  teacher_lng: number;
  secret_seed: string;
}

export function hasRedisEnv(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  );
}

export function liveSessionKey(sessionId: string): string {
  return `live_session:${sessionId}`;
}

export function usedDevicesKey(sessionId: string): string {
  return `used_devices:${sessionId}`;
}

/**
 * Stores ephemeral live session coordinates & HMAC seed in Upstash Redis with a 15-minute TTL.
 */
export async function setLiveSessionInRedis(
  sessionId: string,
  payload: LiveSessionRedisPayload
): Promise<void> {
  const redis = getRedisClient();
  await redis.set(liveSessionKey(sessionId), payload, {
    ex: LIVE_SESSION_TTL_SECONDS,
  });
}

/**
 * Retrieves an active live attendance session from Upstash Redis.
 */
export async function getLiveSessionFromRedis(
  sessionId: string
): Promise<LiveSessionRedisPayload | null> {
  const redis = getRedisClient();
  const data = await redis.get<LiveSessionRedisPayload>(
    liveSessionKey(sessionId)
  );
  return data ?? null;
}

/**
 * Checks whether either the hardware hash or WebAuthn credential ID has already
 * been used in this live session.
 */
export async function isDeviceUsedInSession(
  sessionId: string,
  hardwareHash: string,
  credentialId: string
): Promise<boolean> {
  const redis = getRedisClient();
  const key = usedDevicesKey(sessionId);

  const [hashUsed, credUsed] = await Promise.all([
    redis.sismember(key, hardwareHash),
    redis.sismember(key, credentialId),
  ]);

  return hashUsed === 1 || credUsed === 1;
}

/**
 * Locks both hardware hash and WebAuthn credential ID into the session's Redis Set
 * with a 15-minute TTL to prevent cross-browser or account-switching proxies.
 */
export async function lockDeviceInSession(
  sessionId: string,
  hardwareHash: string,
  credentialId: string
): Promise<void> {
  const redis = getRedisClient();
  const key = usedDevicesKey(sessionId);

  await redis.sadd(key, hardwareHash, credentialId);
  await redis.expire(key, LIVE_SESSION_TTL_SECONDS);
}

/**
 * Purges ephemeral live session coordinates, secret seed, and device locks from Redis.
 */
export async function purgeLiveSessionFromRedis(
  sessionId: string
): Promise<void> {
  const redis = getRedisClient();
  await redis.del(liveSessionKey(sessionId), usedDevicesKey(sessionId));
}
