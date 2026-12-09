import type {
  GoldFeeSource,
  Item,
  ItemCategory,
  MarketStrategy,
  MarketType,
} from '../types/market';

/**
 * Confirmed PoE 2 Currency Exchange (Ange) per-unit Gold fees from poe2db.tw/Currency_Exchange.
 * Keys are lowercase trimmed item names.
 */
export const FALLBACK_ITEM_GOLD_FEES: Record<string, number> = {
  'orb of augmentation': 20,
  'orb of transmutation': 20,
  'regal shard': 12,
  'transmutation shard': 2,
  'chance shard': 15,
  'exalted orb': 120,
  'regal orb': 120,
  'chaos orb': 160,
  'vaal orb': 160,
  'orb of alchemy': 200,
  "lesser jeweller's orb": 200,
  "greater jeweller's orb": 600,
  "perfect jeweller's orb": 1000,
  'greater exalted orb': 360,
  'greater regal orb': 360,
  'greater chaos orb': 500,
  'divine orb': 800,
  'orb of annulment': 1000,
  'perfect exalted orb': 1000,
  'perfect chaos orb': 1500,
  "hinekora's lock": 6000,
  'mirror of kalandra': 25000,
  'breach splinter': 3,
  'simulacrum splinter': 3,
  simulacrum: 1000,
  breachstone: 1500,
};

/**
 * Last-resort category Gold fee defaults used only when an item is neither in
 * live poe2db HTML, the verified fallback map, nor a known item-name pattern.
 */
export const DEFAULT_CATEGORY_GOLD_FEES: Record<ItemCategory, number> = {
  currency: 160,
  essences: 250,
  omens: 600,
  catalysts: 120,
  distilled: 250,
  fragments: 500,
  runes: 250,
};

export function normalizeMarketType(raw: unknown): MarketType {
  if (typeof raw !== 'string') return 'ANGE';
  const upper = raw.trim().toUpperCase();
  if (upper === 'TRADE') return 'TRADE';
  // Legacy 'ALVA' and current 'ANGE' both map cleanly to 'ANGE'
  return 'ANGE';
}

export function normalizeMarketStrategy(raw: unknown): MarketStrategy {
  if (typeof raw !== 'string') return 'HYBRID_MAX_1_TRADE';
  const normalized = raw.trim().toUpperCase().replace(/-/g, '_');
  if (normalized === 'ANGE_ONLY' || normalized === 'ALVA_ONLY') {
    return 'ANGE_ONLY';
  }
  if (normalized === 'ANY') {
    return 'ANY';
  }
  if (normalized === 'HYBRID_MAX_1_TRADE') {
    return 'HYBRID_MAX_1_TRADE';
  }
  return 'HYBRID_MAX_1_TRADE';
}

/**
 * Smart name-pattern fallback matching PoE 2 Ange fee tiers when an item is not
 * present in live poe2db data or the exact verified map.
 */
export function resolvePatternGoldFee(name: string): number | null {
  const lower = name.trim().toLowerCase();
  if (!lower) return null;

  if (lower.includes('regal shard')) return 12;
  if (lower.includes('splinter') || lower.includes('shard')) return 3;

  if (lower.startsWith('perfect essence')) return 1000;
  if (lower.startsWith('greater essence')) return 500;
  if (lower.startsWith('lesser essence')) return 100;
  if (lower.startsWith('essence of')) return 250;

  if (lower.startsWith('greater ') && lower.endsWith(' rune')) return 750;
  if (lower.startsWith('lesser ') && lower.endsWith(' rune')) return 100;

  return null;
}

/**
 * Returns true if the item has a verified item-specific Gold fee (from live poe2db,
 * the verified built-in map, or an item-name tier pattern).
 */
export function hasItemSpecificGoldFee(item: Item): boolean {
  if (item.goldFeeSource === 'poe2db' && item.goldFeePerUnit !== undefined) {
    return true;
  }
  const lower = item.name.trim().toLowerCase();
  if (FALLBACK_ITEM_GOLD_FEES[lower] !== undefined) return true;
  return resolvePatternGoldFee(item.name) !== null;
}

/**
 * Resolves the baseline per-item Gold fee and its provenance ('poe2db' | 'fallback').
 */
export function resolveDefaultItemGoldFee(
  name: string,
  category: ItemCategory,
  livePoe2dbFees?: Record<string, number> | null
): { goldFeePerUnit: number; goldFeeSource: GoldFeeSource } {
  const lower = name.trim().toLowerCase();

  if (livePoe2dbFees && livePoe2dbFees[lower] !== undefined) {
    const liveFee = livePoe2dbFees[lower];
    if (Number.isFinite(liveFee) && liveFee >= 0) {
      return { goldFeePerUnit: Math.round(liveFee), goldFeeSource: 'poe2db' };
    }
  }

  if (FALLBACK_ITEM_GOLD_FEES[lower] !== undefined) {
    return {
      goldFeePerUnit: FALLBACK_ITEM_GOLD_FEES[lower],
      goldFeeSource: 'fallback',
    };
  }

  const patternFee = resolvePatternGoldFee(name);
  if (patternFee !== null) {
    return { goldFeePerUnit: patternFee, goldFeeSource: 'fallback' };
  }

  return {
    goldFeePerUnit: DEFAULT_CATEGORY_GOLD_FEES[category] ?? 160,
    goldFeeSource: 'fallback',
  };
}

/**
 * Resolves the active Gold fee per unit received for an ANGE step using the
 * exact 4-level priority chain:
 *   1. Manual step override in Chain Calculator (`stepOverrideFee`)
 *   2. User per-item override in Gold Fees modal (`userItemGoldFees[item.id]`)
 *   3. Synced per-item `item.goldFeePerUnit` from poe2db / verified item map / pattern
 *   4. User category fallback in Gold Fees modal (`categoryGoldFees[item.category]`)
 */
export function resolveEffectiveGoldFee(
  item: Item | undefined,
  options?: {
    stepOverrideFee?: number;
    userItemGoldFees?: Record<string, number>;
    categoryGoldFees?: Partial<Record<ItemCategory, number>>;
  }
): number {
  if (!item) return 0;

  // 1. Manual step override in Chain Calculator
  if (
    options?.stepOverrideFee !== undefined &&
    Number.isFinite(options.stepOverrideFee) &&
    options.stepOverrideFee >= 0
  ) {
    return options.stepOverrideFee;
  }

  // 2. User per-item override saved in Gold Fees modal
  const itemOverride = options?.userItemGoldFees?.[item.id];
  if (
    itemOverride !== undefined &&
    Number.isFinite(itemOverride) &&
    itemOverride >= 0
  ) {
    return Math.round(itemOverride);
  }

  // 3. Synced per-item goldFeePerUnit from poe2db / verified item map / pattern
  if (hasItemSpecificGoldFee(item)) {
    const synced = item.goldFeePerUnit ?? item.defaultGoldFeePerUnit;
    if (Number.isFinite(synced) && synced >= 0) {
      return Math.round(synced);
    }
  }

  // 4. User category fallback in Gold Fees modal (for items falling back to category defaults)
  const catOverride = options?.categoryGoldFees?.[item.category];
  if (
    catOverride !== undefined &&
    Number.isFinite(catOverride) &&
    catOverride >= 0
  ) {
    return Math.round(catOverride);
  }

  // Baseline fallback on item / category default
  const fallback =
    item.goldFeePerUnit ??
    item.defaultGoldFeePerUnit ??
    DEFAULT_CATEGORY_GOLD_FEES[item.category] ??
    160;
  return Number.isFinite(fallback) && fallback >= 0 ? Math.round(fallback) : 160;
}

/**
 * Resolves the baseline (non-step-override) Gold fee for an item given global
 * user per-item and category overrides — used for pruning matching step overrides
 * and displaying the effective baseline in GoldFeeModal.
 */
export function resolveBaselineItemGoldFee(
  item: Item,
  userItemGoldFees?: Record<string, number>,
  categoryGoldFees?: Partial<Record<ItemCategory, number>>
): number {
  return resolveEffectiveGoldFee(item, {
    userItemGoldFees,
    categoryGoldFees,
  });
}
