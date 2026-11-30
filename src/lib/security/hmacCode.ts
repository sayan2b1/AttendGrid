import { createHmac, timingSafeEqual } from 'node:crypto';

const CODE_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const ROTATING_STEP_SECONDS = 15;
export const ROTATING_CODE_LENGTH = 6;

/**
 * Returns the current 15-second TOTP time step.
 */
export function getTimeStep(nowMs = Date.now()): number {
  return Math.floor(nowMs / (ROTATING_STEP_SECONDS * 1000));
}

/**
 * Returns whole seconds remaining (1..15) before the next 15-second code rotation.
 */
export function getSecondsRemainingInStep(nowMs = Date.now()): number {
  const stepMs = ROTATING_STEP_SECONDS * 1000;
  const elapsedMs = nowMs % stepMs;
  const remainingSec = Math.ceil((stepMs - elapsedMs) / 1000);
  return remainingSec === 0 ? ROTATING_STEP_SECONDS : remainingSec;
}

/**
 * Deterministically derives a 6-character uppercase alphanumeric code
 * from a session secret seed and 15-second time step using HMAC-SHA256.
 */
export function generateRotatingCode(
  secretSeed: string,
  step = getTimeStep()
): string {
  const digest = createHmac('sha256', secretSeed)
    .update(String(step))
    .digest();

  let code = '';
  for (let i = 0; i < ROTATING_CODE_LENGTH; i += 1) {
    const value = digest.readUInt32BE(i * 4);
    code += CODE_ALPHABET[value % CODE_ALPHABET.length];
  }

  return code;
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Verifies a submitted 6-character code against both the current 15-second step
 * and the immediately preceding 15-second step (30-second total acceptance window).
 */
export function verifyRotatingCode(
  secretSeed: string,
  candidateCode: string,
  nowMs = Date.now()
): boolean {
  const normalized = candidateCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(normalized)) {
    return false;
  }

  const currentStep = getTimeStep(nowMs);
  const currentCode = generateRotatingCode(secretSeed, currentStep);
  const previousCode = generateRotatingCode(secretSeed, currentStep - 1);

  const matchesCurrent = constantTimeEquals(normalized, currentCode);
  const matchesPrevious = constantTimeEquals(normalized, previousCode);
  return matchesCurrent || matchesPrevious;
}
