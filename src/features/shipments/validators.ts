/**
 * Pure validators mirroring the database checks (app.is_valid_container_number,
 * app.is_valid_imo_number). The database remains the authority; these give
 * immediate, friendly feedback in forms and CSV imports.
 */

const ISO6346_LETTER_VALUES: Record<string, number> = (() => {
  const out: Record<string, number> = {};
  let v = 10;
  for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
    if (v % 11 === 0) v++;
    out[ch] = v++;
  }
  return out;
})();

/** Upper-cases and strips spaces/hyphens: "msku 123456-7" → "MSKU1234567". */
export function normalizeContainerNumber(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]/g, "");
}

/** ISO 6346: 3-letter owner code, category U/J/Z, 6-digit serial, check digit. */
export function isValidContainerNumber(value: string): boolean {
  if (!/^[A-Z]{3}[UJZ][0-9]{7}$/.test(value)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = value[i]!;
    const n = i < 4 ? ISO6346_LETTER_VALUES[ch]! : Number(ch);
    sum += n * 2 ** i;
  }
  return (sum % 11) % 10 === Number(value[10]);
}

/** IMO ship number: 7 digits; first six weighted 7..2, sum mod 10 = last digit. */
export function isValidImoNumber(value: string): boolean {
  const digits = value.replace(/^IMO\s*/i, "");
  if (!/^[0-9]{7}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 6; i++) sum += Number(digits[i]) * (7 - i);
  return sum % 10 === Number(digits[6]);
}

export function normalizeImoNumber(raw: string): string {
  return raw.trim().replace(/^IMO\s*/i, "");
}
