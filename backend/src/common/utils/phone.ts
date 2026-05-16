export function normalizePhone(input: string): string {
  if (!input) return '';
  const digits = String(input).replace(/[^\d]/g, '');
  return digits;
}

export function toJid(phone: string): string {
  const digits = normalizePhone(phone);
  if (!digits) throw new Error('Invalid phone number');
  return `${digits}@s.whatsapp.net`;
}

export function fromJid(jid: string): string {
  if (!jid) return '';
  return jid.split('@')[0].split(':')[0];
}

/**
 * Returns every digit-string variant that could plausibly identify the same
 * person. Used to match an incoming reply's phone against stored target
 * phoneNumbers, since the stored form may or may not include the country code.
 * Example: "919876543210" => ["919876543210", "9876543210"].
 */
export function phoneMatchCandidates(input: string): string[] {
  const digits = normalizePhone(input);
  if (!digits) return [];
  const out = new Set<string>([digits]);
  if (digits.length > 10) out.add(digits.slice(-10));
  if (digits.length === 10) {
    // Common country codes prepended — caller may have stored with CC.
    out.add('1' + digits);   // US / Canada
    out.add('91' + digits);  // India
  }
  return Array.from(out);
}
