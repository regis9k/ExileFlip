import type { Item } from '../types/market';

export type TradeTagInput = Pick<Item, 'name'> & {
  id?: string;
  poeNinjaId?: string;
  detailsId?: string;
};

/**
 * Canonical PoE 2 Bulk Exchange tag overrides for base currencies and common items
 * whose GGG trade2 tag differs from their full kebab-case name.
 */
const CANONICAL_TRADE_TAGS: Record<string, string> = {
  'exalted orb': 'exalted',
  exalted: 'exalted',
  'exalted-orb': 'exalted',
  'divine orb': 'divine',
  divine: 'divine',
  'divine-orb': 'divine',
  'chaos orb': 'chaos',
  chaos: 'chaos',
  'chaos-orb': 'chaos',
  'orb of alchemy': 'alch',
  alchemy: 'alch',
  alch: 'alch',
  'orb-of-alchemy': 'alch',
  'vaal orb': 'vaal',
  vaal: 'vaal',
  'vaal-orb': 'vaal',
  'regal orb': 'regal',
  regal: 'regal',
  'regal-orb': 'regal',
  'orb of annulment': 'annul',
  annul: 'annul',
  'orb-of-annulment': 'annul',
  'orb of chance': 'chance',
  chance: 'chance',
  'orb-of-chance': 'chance',
  'orb of transmutation': 'transmute',
  transmute: 'transmute',
  'orb-of-transmutation': 'transmute',
  'orb of augmentation': 'aug',
  augment: 'aug',
  aug: 'aug',
  'orb-of-augmentation': 'aug',
  'mirror of kalandra': 'mirror',
  mirror: 'mirror',
  'mirror-of-kalandra': 'mirror',
  "jeweller's orb": 'jewellers-orb',
  "lesser jeweller's orb": 'lesser-jewellers-orb',
  "greater jeweller's orb": 'greater-jewellers-orb',
  "perfect jeweller's orb": 'perfect-jewellers-orb',
  "gemcutter's prism": 'gcp',
  "glassblower's bauble": 'bauble',
  "artificer's orb": 'artificers-orb',
  "armourer's scrap": 'scrap',
  "blacksmith's whetstone": 'whetstone',
  'arcanist\'s etcher': 'etcher',
  'scroll of wisdom': 'wisdom',
  'regal shard': 'regal-shard',
  'chance shard': 'chance-shard',
  'transmutation shard': 'transmutation-shard',
  'artificer\'s shard': 'artificers-shard',
  'fracturing orb': 'fracturing-orb',
  'hinekora\'s lock': 'hinekoras-lock',
};

function slugifyKebab(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Resolves a PoE 2 exchange item to its official pathofexile.com/trade2/exchange tag.
 * Priority:
 * 1. Exact canonical base-currency / short-tag mapping (handles e.g. Orb of Alchemy -> "alch").
 * 2. `poeNinjaId` when present (poe.ninja exchange IDs align directly with GGG trade tags for
 *    almost all essences, omens, catalysts, distilled emotions, soul cores, runes, and fragments).
 * 3. `detailsId` when present.
 * 4. Normalized kebab-case fallback from item name or canonical id.
 */
export function resolvePoe2TradeTag(item: TradeTagInput): string {
  const normName = item.name.trim().toLowerCase();
  const normId = (item.id ?? '').trim().toLowerCase();
  const normNinja = (item.poeNinjaId ?? '').trim().toLowerCase();
  const normDetails = (item.detailsId ?? '').trim().toLowerCase();

  // 1. Canonical overrides take precedence so base currencies always map to exact short tags
  if (normName && CANONICAL_TRADE_TAGS[normName]) {
    return CANONICAL_TRADE_TAGS[normName];
  }
  if (normId && CANONICAL_TRADE_TAGS[normId]) {
    return CANONICAL_TRADE_TAGS[normId];
  }
  if (normNinja && CANONICAL_TRADE_TAGS[normNinja]) {
    return CANONICAL_TRADE_TAGS[normNinja];
  }
  if (normDetails && CANONICAL_TRADE_TAGS[normDetails]) {
    return CANONICAL_TRADE_TAGS[normDetails];
  }

  // 2. poe.ninja ID matches GGG bulk exchange tag for most PoE 2 stackables
  if (normNinja) {
    return normNinja.replace(/_/g, '-');
  }

  // 3. detailsId fallback
  if (normDetails) {
    return normDetails.replace(/_/g, '-');
  }

  // 4. Normalized kebab-case item name fallback
  const fromName = slugifyKebab(item.name);
  if (fromName) return fromName;

  if (normId) return normId.replace(/_/g, '-');

  return 'exalted';
}
