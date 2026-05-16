/**
 * Baileys' Signal-protocol layer (libsignal) prints harmless decryption /
 * session-rotation messages straight to console.log and console.error,
 * bypassing the Baileys pino logger. They flood the terminal during normal
 * operation (e.g. when a contact resets a session or sends a fresh prekey
 * bundle). Filter them out here.
 *
 * Imported for side-effects at the top of main.ts so the patch is installed
 * before any Baileys code runs.
 */

const NOISE_PATTERNS: RegExp[] = [
  /^Failed to decrypt message with any known session/i,
  /^Session error:?\s*Error: Bad MAC/i,
  /^Bad MAC/i,
  /^Closing open session in favor of incoming prekey bundle/i,
  /^Closing session:/i,
  /^No matching sessions found for message/i,
  /^Removing invalid session/i,
  /^SessionEntry\s/,
];

function isNoise(args: unknown[]): boolean {
  const first = args[0];
  if (typeof first !== 'string') return false;
  return NOISE_PATTERNS.some((re) => re.test(first));
}

const originalLog = console.log.bind(console);
const originalError = console.error.bind(console);
const originalWarn = console.warn.bind(console);

console.log = (...args: unknown[]) => {
  if (isNoise(args)) return;
  originalLog(...(args as any[]));
};
console.error = (...args: unknown[]) => {
  if (isNoise(args)) return;
  originalError(...(args as any[]));
};
console.warn = (...args: unknown[]) => {
  if (isNoise(args)) return;
  originalWarn(...(args as any[]));
};
