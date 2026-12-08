/**
 * Money handling for CargoFlow Ghana.
 *
 * Supported currencies: GHS (base currency) and USD. Amounts are NEVER held as
 * JS floating-point numbers: they are decimal strings (matching PostgreSQL
 * `numeric(18,2)`) and arithmetic is done on integer minor units via BigInt.
 */

export const CURRENCIES = ["GHS", "USD"] as const;
export type Currency = (typeof CURRENCIES)[number];
export const BASE_CURRENCY: Currency = "GHS";

export function isCurrency(value: unknown): value is Currency {
  return typeof value === "string" && (CURRENCIES as readonly string[]).includes(value);
}

const DECIMAL_RE = /^-?\d+(\.\d{1,2})?$/;

/** Parses a decimal string such as "1250.5" into minor units (pesewas/cents). */
export function toMinor(amount: string): bigint {
  const trimmed = amount.trim();
  if (!DECIMAL_RE.test(trimmed)) {
    throw new RangeError(`Invalid monetary amount: "${amount}" (max 2 decimal places)`);
  }
  const negative = trimmed.startsWith("-");
  const [whole = "0", frac = ""] = trimmed.replace("-", "").split(".");
  const minor = BigInt(whole) * 100n + BigInt(frac.padEnd(2, "0"));
  return negative ? -minor : minor;
}

/** Formats minor units as a canonical 2-dp decimal string (e.g. 125050n → "1250.50"). */
export function fromMinor(minor: bigint): string {
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${frac}`;
}

export function addMoney(...amounts: string[]): string {
  return fromMinor(amounts.reduce((sum, a) => sum + toMinor(a), 0n));
}

export function subtractMoney(a: string, b: string): string {
  return fromMinor(toMinor(a) - toMinor(b));
}

/**
 * Applies a percentage rate (e.g. "15" or "2.5") to an amount, rounding half
 * away from zero to the nearest minor unit. Rate supports up to 4 decimals.
 */
export function percentOf(amount: string, ratePercent: string): string {
  if (!/^\d+(\.\d{1,4})?$/.test(ratePercent.trim())) {
    throw new RangeError(`Invalid percentage rate: "${ratePercent}"`);
  }
  const [rw, rf = ""] = ratePercent.trim().split(".");
  const rateScaled = BigInt(rw + rf.padEnd(4, "0")); // rate × 10^4
  const numerator = toMinor(amount) * rateScaled; // minor × 10^4, ÷ 100 for percent
  const divisor = 1_000_000n; // 10^4 (scale) × 100 (percent)
  const negative = numerator < 0n;
  const abs = negative ? -numerator : numerator;
  const rounded = (abs * 2n + divisor) / (divisor * 2n);
  return fromMinor(negative ? -rounded : rounded);
}

/**
 * Converts between currencies using an exchange rate expressed as
 * "units of BASE per 1 USD" captured at transaction time (up to 6 decimals).
 */
export function convert(
  amount: string,
  from: Currency,
  to: Currency,
  ghsPerUsd: string,
): string {
  if (from === to) return fromMinor(toMinor(amount));
  if (!/^\d+(\.\d{1,6})?$/.test(ghsPerUsd.trim()) || Number(ghsPerUsd) <= 0) {
    throw new RangeError(`Invalid exchange rate: "${ghsPerUsd}"`);
  }
  const [rw, rf = ""] = ghsPerUsd.trim().split(".");
  const scale = 1_000_000n;
  const rate = BigInt(rw + rf.padEnd(6, "0"));
  const minor = toMinor(amount);
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;

  let result: bigint;
  if (from === "USD" && to === "GHS") {
    result = (abs * rate * 2n + scale) / (scale * 2n);
  } else {
    result = (abs * scale * 2n + rate) / (rate * 2n);
  }
  return fromMinor(negative ? -result : result);
}

const FORMATTERS: Record<Currency, Intl.NumberFormat> = {
  GHS: new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS" }),
  USD: new Intl.NumberFormat("en-GH", { style: "currency", currency: "USD" }),
};

/** Display formatting only — never feed the result back into arithmetic. */
export function formatMoney(amount: string, currency: Currency): string {
  const minor = toMinor(amount);
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  // Format from whole + fraction parts to avoid float rounding for large values.
  const formatted = FORMATTERS[currency].format(Number(abs / 100n) + Number(abs % 100n) / 100);
  return negative ? `-${formatted}` : formatted;
}
