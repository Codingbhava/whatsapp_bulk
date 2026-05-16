export function pickRandom<T>(items: T[]): T {
  if (!items?.length) throw new Error('pickRandom: empty array');
  return items[Math.floor(Math.random() * items.length)];
}
