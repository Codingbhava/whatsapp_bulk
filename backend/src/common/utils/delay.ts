export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function jitter(baseMs: number, jitterMs: number): number {
  const j = Math.floor(Math.random() * (jitterMs * 2 + 1)) - jitterMs;
  return Math.max(500, baseMs + j);
}

/** Uniformly random integer in [minMs, maxMs]. Clamps to >= 500ms. */
export function randomDelay(minMs: number, maxMs: number): number {
  const lo = Math.max(500, Math.min(minMs, maxMs));
  const hi = Math.max(lo, maxMs);
  return lo + Math.floor(Math.random() * (hi - lo + 1));
}
