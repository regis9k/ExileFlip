import type { Item } from '../types/market';

export type TradeTagInput = Pick<Item, 'name'> & {
  id?: string;
  poeNinjaId?: string;
  detailsId?: string;
};

/**
 * Live official GGG PoE 2 static exchange tag registry synced via the browser bridge
 * (normalized item display name -> official trade2 exchange `id`).
 */
const liveStaticTradeTags = new Map<string, string>();

export function normalizeTradeTagLookupKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ');
}

export function setLiveStaticTradeTags(
  tagMap: Record<string, string> | null | undefined
): number {
  liveStaticTradeTags.clear();
  if (!tagMap || typeof tagMap !== 'object') return 0;
  for (const [key, val] of Object.entries(tagMap)) {
    if (typeof key !== 'string' || typeof val !== 'string') continue;
    const normKey = normalizeTradeTagLookupKey(key);
    const cleanVal = val.trim();
    if (normKey && cleanVal) {
      liveStaticTradeTags.set(normKey, cleanVal);
    }
  }
  return liveStaticTradeTags.size;
}

export function getLiveStaticTradeTagsCount(): number {
  return liveStaticTradeTags.size;
}

/**
 * Parses GGG `/api/trade2/data/static` payload into a normalized `text -> id` lookup table.
 * Handles both `{ result: [{ entries: [{ id, text }] }] }` and flat arrays defensively.
 */
export function parseGggStaticTagsPayload(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  const root = raw as Record<string, unknown>;
  const groups = Array.isArray(root.result)
    ? root.result
    : Array.isArray(raw)
      ? raw
      : [];

  for (const group of groups) {
    if (!group || typeof group !== 'object') continue;
    const groupObj = group as Record<string, unknown>;
    const entries = Array.isArray(groupObj.entries)
      ? groupObj.entries
      : typeof groupObj.id === 'string' && typeof groupObj.text === 'string'
        ? [groupObj]
        : [];

    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      if (typeof rec.id !== 'string' || typeof rec.text !== 'string') continue;
      const cleanId = rec.id.trim();
      const normText = normalizeTradeTagLookupKey(rec.text);
      if (cleanId && normText && !out[normText]) {
        out[normText] = cleanId;
      }
    }
  }

  return out;
}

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
  "arcanist's etcher": 'etcher',
  'scroll of wisdom': 'wisdom',
  'regal shard': 'regal-shard',
  'chance shard': 'chance-shard',
  'transmutation shard': 'transmutation-shard',
  "artificer's shard": 'artificers-shard',
  'fracturing orb': 'fracturing-orb',
  "hinekora's lock": 'hinekoras-lock',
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
 * 1. Live synced GGG `/api/trade2/data/static` official tag map (by normalized item name).
 * 2. Exact canonical base-currency / short-tag mapping (handles e.g. Orb of Alchemy -> "alch").
 * 3. `poeNinjaId` when present (aligns directly with GGG trade tags for most stackables).
 * 4. `detailsId` when present.
 * 5. Normalized kebab-case fallback from item name or canonical id.
 */
export function resolvePoe2TradeTag(item: TradeTagInput): string {
  const normName = normalizeTradeTagLookupKey(item.name);
  const normId = (item.id ?? '').trim().toLowerCase();
  const normNinja = (item.poeNinjaId ?? '').trim().toLowerCase();
  const normDetails = (item.detailsId ?? '').trim().toLowerCase();

  // 1. Live official GGG static map (synced via browser bridge)
  if (normName && liveStaticTradeTags.has(normName)) {
    return liveStaticTradeTags.get(normName)!;
  }

  // 2. Canonical overrides take precedence so base currencies always map to exact short tags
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

  // 3. poe.ninja ID matches GGG bulk exchange tag for most PoE 2 stackables
  if (normNinja) {
    return normNinja.replace(/_/g, '-');
  }

  // 4. detailsId fallback
  if (normDetails) {
    return normDetails.replace(/_/g, '-');
  }

  // 5. Normalized kebab-case item name fallback
  const fromName = slugifyKebab(item.name);
  if (fromName) return fromName;

  if (normId) return normId.replace(/_/g, '-');

  return 'exalted';
}
