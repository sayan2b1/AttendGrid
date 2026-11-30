import { randomInt } from 'node:crypto';

const ALPHANUMERIC_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/**
 * Generates a cryptographically random uppercase alphanumeric code (default 8 chars).
 */
export function generateUpperAlphanumericCode(length = 8): string {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += ALPHANUMERIC_CHARS[randomInt(0, ALPHANUMERIC_CHARS.length)];
  }
  return code;
}
