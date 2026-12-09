export type RatioVariableSide = 'give' | 'get' | 'equal';

export interface NormalizedUnitRatio {
  unitGive: number;
  unitGet: number;
  variableSide: RatioVariableSide;
  valid: boolean;
}

export const RATIO_MATCH_EPS = 1e-4;

/**
 * Smart rounding matching Path of Exile 2's Ange Currency Exchange display:
 * - Values >= 1000 round to nearest integer (e.g. 1000, 1250)
 * - Values < 1000 round to up to 2 decimal places without trailing zeros (e.g. 4, 8.89, 10.33)
 */
export function roundSmart(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 1;
  if (n >= 1000) {
    return Math.round(n);
  }
  const rounded = Math.round(n * 100) / 100;
  return rounded > 0 ? rounded : 0.01;
}

/**
 * Normalizes any positive exchange ratio (`give : get`) so the smaller side is `1`
 * and the larger side is rounded with `roundSmart`, matching Ange's in-game Market Ratio.
 */
export function normalizeToUnitRatio(
  give: number,
  get: number
): NormalizedUnitRatio {
  if (
    !Number.isFinite(give) ||
    !Number.isFinite(get) ||
    give <= 0 ||
    get <= 0
  ) {
    return {
      unitGive: 1,
      unitGet: 1,
      variableSide: 'equal',
      valid: false,
    };
  }

  if (Math.abs(give - get) <= RATIO_MATCH_EPS * Math.max(give, get)) {
    return {
      unitGive: 1,
      unitGet: 1,
      variableSide: 'equal',
      valid: true,
    };
  }

  if (give > get) {
    const unitGive = roundSmart(give / get);
    return {
      unitGive,
      unitGet: 1,
      variableSide: Math.abs(unitGive - 1) <= RATIO_MATCH_EPS ? 'equal' : 'give',
      valid: true,
    };
  }

  const unitGet = roundSmart(get / give);
  return {
    unitGive: 1,
    unitGet,
    variableSide: Math.abs(unitGet - 1) <= RATIO_MATCH_EPS ? 'equal' : 'get',
    valid: true,
  };
}

/**
 * Formats a unit-normalized ratio number without unnecessary trailing zeros
 * (e.g. `4` instead of `4.00`, `10.33`, `8.89`, `1000`).
 */
export function formatUnitValue(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (n <= 0) return '0';
  const rounded = n >= 1000 ? Math.round(n) : Math.round(n * 100) / 100;
  if (Number.isInteger(rounded)) {
    return String(rounded);
  }
  return rounded.toFixed(2).replace(/\.?0+$/, '');
}

/**
 * Returns Ange's exact in-game "Market Ratio" banner string (`I WANT : I HAVE`, i.e., `Get : Give`)
 * with the smaller side normalized to `1`.
 * Example: Give 8.89 Ex : Get 1 Vaal -> "1 : 8.89"
 * Example: Give 1 Div : Get 1000 Ex -> "1000 : 1"
 */
export function formatAngeMarketRatio(give: number, get: number): string {
  const norm = normalizeToUnitRatio(give, get);
  if (!norm.valid) return '— : —';
  return `${formatUnitValue(norm.unitGet)} : ${formatUnitValue(norm.unitGive)}`;
}

/** @deprecated Use formatAngeMarketRatio */
export const formatAlvaMarketRatio = formatAngeMarketRatio;

/**
 * Parses user-typed decimal ratio input accepting both `.` and `,` separators
 * (critical for European/Polish numpads). Returns `null` for non-numeric input.
 */
export function parseDecimalInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return 0;
  // Normalize comma to dot and strip spaces
  const cleaned = trimmed.replace(/\s+/g, '').replace(/,/g, '.');
  // Allow only standard non-negative decimal syntax
  if (!/^\d*\.?\d*$/.test(cleaned) || cleaned === '.') {
    return null;
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

/**
 * Compares two exchange ratios with epsilon tolerance (`1e-4`), supporting
 * both direct side equality and normalized unit-1 equivalence.
 */
export function ratiosApproximatelyEqual(
  giveA: number,
  getA: number,
  giveB: number,
  getB: number,
  eps = RATIO_MATCH_EPS
): boolean {
  if (
    !Number.isFinite(giveA) ||
    !Number.isFinite(getA) ||
    !Number.isFinite(giveB) ||
    !Number.isFinite(getB)
  ) {
    return false;
  }
  if (Math.abs(giveA - giveB) <= eps && Math.abs(getA - getB) <= eps) {
    return true;
  }
  if (giveA <= 0 || getA <= 0 || giveB <= 0 || getB <= 0) {
    return false;
  }
  const normA = normalizeToUnitRatio(giveA, getA);
  const normB = normalizeToUnitRatio(giveB, getB);
  return (
    Math.abs(normA.unitGive - normB.unitGive) <= eps &&
    Math.abs(normA.unitGet - normB.unitGet) <= eps
  );
}

/**
 * Computes percentage change in effective exchange rate (`newGet/newGive` vs `snapGet/snapGive`).
 * Positive means the new ratio yields more output per input (better for flip profitability).
 */
export function computeRateDeltaPct(
  newGive: number,
  newGet: number,
  snapGive: number,
  snapGet: number
): number | null {
  if (
    !Number.isFinite(newGive) ||
    !Number.isFinite(newGet) ||
    !Number.isFinite(snapGive) ||
    !Number.isFinite(snapGet) ||
    newGive <= 0 ||
    newGet <= 0 ||
    snapGive <= 0 ||
    snapGet <= 0
  ) {
    return null;
  }
  const newRate = newGet / newGive;
  const snapRate = snapGet / snapGive;
  const delta = (newRate / snapRate - 1) * 100;
  return Number.isFinite(delta) ? delta : null;
}

/**
 * Returns true if both sides of a valid ratio differ meaningfully from 1
 * (e.g. `31 : 3` or `80 : 9`), indicating the user can click "Normalize to 1".
 */
export function needsUnitNormalization(give: number, get: number): boolean {
  if (!Number.isFinite(give) || !Number.isFinite(get) || give <= 0 || get <= 0) {
    return false;
  }
  return (
    Math.abs(give - 1) > RATIO_MATCH_EPS && Math.abs(get - 1) > RATIO_MATCH_EPS
  );
}
