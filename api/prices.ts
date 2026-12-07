import type {
  DetailsProbeSample,
  EndpointDiagnostic,
  IndexStateSample,
  Item,
  ItemCategory,
  MarketDiagnostics,
  MarketEdge,
  OverviewSample,
  SnapshotSource,
  UpstreamSamplePayloads,
} from '../src/types/market';

// Lightweight structural interfaces (zero @vercel/node dependency)
export interface ApiRequest {
  method?: string;
  url?: string;
  query?: Record<string, string | string[] | undefined>;
}

export interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
  end: (body?: string) => void;
}

export interface MarketSnapshotResponse {
  source: SnapshotSource;
  league: string;
  fetchedAt: string;
  items: Item[];
  edges: MarketEdge[];
  diagnostics: MarketDiagnostics;
}

const USER_AGENT = 'ExileFlip/1.002 (PoE2 Arbitrage Radar)';
const REQUEST_TIMEOUT_MS = 8000;
const PROBE_TIMEOUT_MS = 5000;
const MAX_SAMPLE_PAYLOAD_BYTES = 3000;

export const FALLBACK_LEAGUES = [
  'Forbidden Rites',
  'HC Forbidden Rites',
  'Runes of Aldur',
  'HC Runes of Aldur',
  'Standard',
  'Hardcore',
];

export const POENINJA_CATEGORIES: Array<{
  upstream: string;
  category: ItemCategory;
}> = [
  { upstream: 'Currency', category: 'currency' },
  { upstream: 'Fragments', category: 'fragments' },
  { upstream: 'Essences', category: 'essences' },
  { upstream: 'Delirium', category: 'distilled' },
  { upstream: 'Runes', category: 'runes' },
  { upstream: 'Ritual', category: 'omens' },
  { upstream: 'Ultimatum', category: 'runes' },
  { upstream: 'Breach', category: 'catalysts' },
  { upstream: 'Expedition', category: 'currency' },
  { upstream: 'Talismans', category: 'runes' },
  { upstream: 'SoulCores', category: 'runes' },
  { upstream: 'Omens', category: 'omens' },
  { upstream: 'Catalysts', category: 'catalysts' },
];

const BASE_CURRENCY_META: Record<
  string,
  { id: string; shortName: string; defaultGoldFeePerUnit: number }
> = {
  'exalted orb': { id: 'exalted', shortName: 'Ex', defaultGoldFeePerUnit: 25 },
  'divine orb': { id: 'divine', shortName: 'Div', defaultGoldFeePerUnit: 800 },
  'chaos orb': { id: 'chaos', shortName: 'Chaos', defaultGoldFeePerUnit: 60 },
  'vaal orb': { id: 'vaal', shortName: 'Vaal', defaultGoldFeePerUnit: 35 },
  'regal orb': { id: 'regal', shortName: 'Regal', defaultGoldFeePerUnit: 15 },
  'orb of alchemy': { id: 'alchemy', shortName: 'Alch', defaultGoldFeePerUnit: 20 },
  'orb of annulment': { id: 'annul', shortName: 'Annul', defaultGoldFeePerUnit: 180 },
  'orb of chance': { id: 'chance', shortName: 'Chance', defaultGoldFeePerUnit: 75 },
  'orb of transmutation': { id: 'transmute', shortName: 'Transm', defaultGoldFeePerUnit: 5 },
  'orb of augmentation': { id: 'augment', shortName: 'Aug', defaultGoldFeePerUnit: 5 },
  'mirror of kalandra': { id: 'mirror', shortName: 'Mirror', defaultGoldFeePerUnit: 25000 },
};

const CATEGORY_DEFAULT_GOLD: Record<ItemCategory, number> = {
  currency: 40,
  essences: 160,
  omens: 800,
  catalysts: 95,
  distilled: 420,
  fragments: 350,
  runes: 220,
};

/**
 * Converts a positive decimal exchange rate (output units per 1 input unit)
 * into Alva-style integer ratio `give : get` (where `get / give ≈ rate`)
 * using continued-fraction rational approximation with <0.25% target error.
 * Never produces 0 or NaN.
 */
export function decimalToRatio(
  rate: number,
  maxDenom = 200
): { give: number; get: number } {
  if (!Number.isFinite(rate) || rate <= 0) {
    return { give: 1, get: 1 };
  }

  const safeMaxDenom = Math.max(1, Math.min(10000, Math.floor(maxDenom)));
  const TOLERANCE = 0.0025; // 0.25%

  const approximateGeOne = (x: number): { num: number; den: number } => {
    if (x >= 1_000_000) {
      return { num: 1_000_000, den: 1 };
    }
    const rounded = Math.round(x);
    if (rounded >= 1 && Math.abs(rounded - x) / x <= TOLERANCE) {
      return { num: rounded, den: 1 };
    }

    let h1 = 1;
    let h2 = 0;
    let k1 = 0;
    let k2 = 1;
    let b = x;

    let bestNum = Math.max(1, rounded);
    let bestDen = 1;
    let bestErr = Math.abs(bestNum / bestDen - x) / x;

    for (let iter = 0; iter < 32; iter++) {
      const a = Math.floor(b);
      const h = a * h1 + h2;
      const k = a * k1 + k2;

      if (k > safeMaxDenom) {
        if (k1 > 0) {
          const maxA = Math.floor((safeMaxDenom - k2) / k1);
          if (maxA > 0) {
            const sh = maxA * h1 + h2;
            const sk = maxA * k1 + k2;
            const serr = Math.abs(sh / sk - x) / x;
            if (sh >= 1 && sk >= 1 && serr < bestErr) {
              bestNum = sh;
              bestDen = sk;
              bestErr = serr;
            }
          }
        }
        break;
      }

      if (h >= 1 && k >= 1) {
        const err = Math.abs(h / k - x) / x;
        if (err < bestErr) {
          bestNum = h;
          bestDen = k;
          bestErr = err;
        }
        if (err <= TOLERANCE) {
          break;
        }
      }

      const frac = b - a;
      if (frac < 1e-12) break;

      h2 = h1;
      h1 = h;
      k2 = k1;
      k1 = k;
      b = 1 / frac;
    }

    return {
      num: Math.max(1, Math.round(bestNum)),
      den: Math.max(1, Math.round(bestDen)),
    };
  };

  if (rate >= 1) {
    const { num, den } = approximateGeOne(rate);
    return { give: den, get: num };
  }

  const { num, den } = approximateGeOne(1 / rate);
  return { give: num, get: den };
}

export function slugifyItemId(name: string): string {
  const normalized = name.trim().toLowerCase();
  const baseMeta = BASE_CURRENCY_META[normalized];
  if (baseMeta) return baseMeta.id;

  return (
    normalized
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'item_unknown'
  );
}

export function makeShortName(name: string): string {
  const lower = name.trim().toLowerCase();
  if (BASE_CURRENCY_META[lower]) return BASE_CURRENCY_META[lower].shortName;
  if (name.startsWith('Greater Essence of ')) {
    return `G.${name.slice('Greater Essence of '.length).slice(0, 7)}`;
  }
  if (name.startsWith('Essence of ')) {
    return `E.${name.slice('Essence of '.length).slice(0, 7)}`;
  }
  if (name.startsWith('Distilled ')) {
    return `D.${name.slice('Distilled '.length).slice(0, 7)}`;
  }
  if (name.startsWith('Omen of ')) {
    return name.slice('Omen of '.length).slice(0, 10);
  }
  if (name.startsWith('Soul Core of ')) {
    return name.slice('Soul Core of '.length).slice(0, 10);
  }
  if (name.endsWith(' Catalyst')) {
    return name.slice(0, -' Catalyst'.length).slice(0, 10);
  }
  return name.length > 11 ? `${name.slice(0, 10)}.` : name;
}

export function inferCategory(
  name: string,
  fallbackCategory: ItemCategory
): ItemCategory {
  const lower = name.trim().toLowerCase();
  if (BASE_CURRENCY_META[lower]) return 'currency';
  if (lower.includes('essence')) return 'essences';
  if (lower.includes('omen')) return 'omens';
  if (lower.includes('catalyst')) return 'catalysts';
  if (lower.includes('distilled') || lower.includes('liquid emotion')) {
    return 'distilled';
  }
  if (
    lower.includes('soul core') ||
    lower.includes('rune') ||
    lower.includes('talisman') ||
    lower.includes('idol')
  ) {
    return 'runes';
  }
  if (
    lower.includes('fragment') ||
    lower.includes('breachstone') ||
    lower.includes('simulacrum') ||
    lower.includes('audience') ||
    lower.includes('tablet') ||
    lower.includes('splinter') ||
    lower.includes('logbook') ||
    lower.includes('fate') ||
    lower.includes('ultimatum')
  ) {
    return 'fragments';
  }
  return fallbackCategory;
}

function estimateGoldFee(
  name: string,
  category: ItemCategory,
  refPriceEx: number
): number {
  const lower = name.trim().toLowerCase();
  if (BASE_CURRENCY_META[lower]) {
    return BASE_CURRENCY_META[lower].defaultGoldFeePerUnit;
  }
  const base = CATEGORY_DEFAULT_GOLD[category] ?? 100;
  if (!Number.isFinite(refPriceEx) || refPriceEx <= 0) return base;
  return Math.max(
    10,
    Math.min(
      25000,
      Math.round(base * Math.max(0.5, Math.min(6, Math.sqrt(refPriceEx / 10))))
    )
  );
}

export interface ParsedUpstreamRecord {
  id: string;
  name: string;
  upstreamId?: string;
  category: ItemCategory;
  refPriceEx: number;
  hourlyVolumeEx: number;
  /** Optional explicit dual-side rates against Exalted hub */
  buyFromExRate?: number; // Exalted -> Item (items received per 1 Ex)
  sellToExRate?: number; // Item -> Exalted (Ex received per 1 Item)
  /** Optional explicit dual-side rates against Divine hub (only if independently quoted) */
  buyFromDivRate?: number;
  sellToDivRate?: number;
}

interface RawNinjaLine {
  id?: string;
  name?: string;
  currencyTypeName?: string;
  primaryValue?: number;
  exaltedValue?: number;
  chaosEquivalent?: number;
  volumePrimaryValue?: number;
  maxVolumeCurrency?: string;
  maxVolumeRate?: number;
  receive?: { value?: number; count?: number; listing_count?: number };
  pay?: { value?: number; count?: number; listing_count?: number };
  detailsId?: string;
}

interface RawNinjaPayload {
  core?: {
    primary?: string;
    rates?: Record<string, number>;
    items?: Array<{ id?: string; name?: string }>;
  };
  items?: Array<{ id?: string; name?: string; detailsId?: string }>;
  currencyDetails?: Array<{ id?: number; name?: string; tradeId?: string }>;
  lines?: RawNinjaLine[];
}

export function parsePoeNinjaCategory(
  payload: unknown,
  fallbackCategory: ItemCategory
): ParsedUpstreamRecord[] {
  if (!payload || typeof payload !== 'object') return [];
  const data = payload as RawNinjaPayload;
  const lines = Array.isArray(data.lines) ? data.lines : [];
  if (lines.length === 0) return [];

  const nameById = new Map<string, string>();
  if (Array.isArray(data.items)) {
    for (const it of data.items) {
      if (it && typeof it.id === 'string' && typeof it.name === 'string') {
        nameById.set(it.id, it.name);
      }
    }
  }
  if (Array.isArray(data.core?.items)) {
    for (const it of data.core.items) {
      if (it && typeof it.id === 'string' && typeof it.name === 'string') {
        nameById.set(it.id, it.name);
      }
    }
  }

  // Convert primary currency into Exalted multiplier
  const primaryId = (data.core?.primary ?? 'exalted').toLowerCase();
  const rates = data.core?.rates ?? {};
  let primaryToEx = 1;
  if (primaryId === 'divine' || primaryId === 'divine-orb') {
    const exPerDiv = rates.exalted ?? rates['exalted-orb'] ?? 150;
    primaryToEx = Number.isFinite(exPerDiv) && exPerDiv > 0 ? exPerDiv : 150;
  } else if (primaryId === 'chaos' || primaryId === 'chaos-orb') {
    const exPerChaos = rates.exalted ?? rates['exalted-orb'] ?? 4;
    primaryToEx = Number.isFinite(exPerChaos) && exPerChaos > 0 ? exPerChaos : 4;
  }

  const parsed: ParsedUpstreamRecord[] = [];

  for (const line of lines) {
    if (!line || typeof line !== 'object') continue;
    const rawName =
      line.currencyTypeName ??
      line.name ??
      (line.id ? nameById.get(line.id) : undefined) ??
      line.id;

    if (!rawName || typeof rawName !== 'string') continue;

    const id = slugifyItemId(rawName);
    const category = inferCategory(rawName, fallbackCategory);

    let refPriceEx = 0;
    let buyFromExRate: number | undefined;
    let sellToExRate: number | undefined;

    const rawPrimaryVal =
      typeof line.exaltedValue === 'number' && line.exaltedValue > 0
        ? line.exaltedValue
        : typeof line.primaryValue === 'number' && line.primaryValue > 0
          ? line.primaryValue * primaryToEx
          : typeof line.chaosEquivalent === 'number' && line.chaosEquivalent > 0
            ? line.chaosEquivalent * primaryToEx
            : 0;

    const receiveVal =
      typeof line.receive?.value === 'number' && line.receive.value > 0
        ? line.receive.value
        : undefined;
    const payVal =
      typeof line.pay?.value === 'number' && line.pay.value > 0
        ? line.pay.value
        : undefined;

    if (receiveVal !== undefined && payVal !== undefined) {
      sellToExRate = receiveVal * primaryToEx;
      const directBuyCostEx = primaryToEx / payVal;
      const ratioDirect =
        Math.abs(directBuyCostEx - sellToExRate) /
        Math.max(sellToExRate, 1e-6);
      const invertedBuyCostEx = payVal * primaryToEx;
      const ratioInv =
        Math.abs(invertedBuyCostEx - sellToExRate) /
        Math.max(sellToExRate, 1e-6);

      if (ratioDirect <= ratioInv) {
        buyFromExRate = payVal / primaryToEx;
        refPriceEx = (sellToExRate + directBuyCostEx) / 2;
      } else {
        buyFromExRate = 1 / invertedBuyCostEx;
        refPriceEx = (sellToExRate + invertedBuyCostEx) / 2;
      }
    } else if (rawPrimaryVal > 0) {
      refPriceEx = rawPrimaryVal;
    }

    if (id === 'exalted') {
      refPriceEx = 1;
    }
    if (!Number.isFinite(refPriceEx) || refPriceEx <= 0) continue;

    let hourlyVolumeEx = 0;
    if (
      typeof line.volumePrimaryValue === 'number' &&
      line.volumePrimaryValue > 0
    ) {
      hourlyVolumeEx = (line.volumePrimaryValue * primaryToEx) / 24;
    } else {
      const count = (line.receive?.count ?? 0) + (line.pay?.count ?? 0);
      hourlyVolumeEx =
        count > 0
          ? Math.max(25, count * refPriceEx * 0.8)
          : Math.max(60, refPriceEx * 4);
    }

    parsed.push({
      id,
      name: rawName.trim(),
      upstreamId: line.id ?? line.detailsId,
      category,
      refPriceEx,
      hourlyVolumeEx: Math.max(1, Math.round(hourlyVolumeEx)),
      buyFromExRate,
      sellToExRate,
    });
  }

  return parsed;
}

/**
 * Extracts active PoE 2 league names from poe.ninja index-state JSON.
 */
export function parsePoeNinjaIndexStateLeagues(payload: unknown): {
  leagues: string[];
  rawLeaguesSample: { topKeys: string[]; economyLeagues: unknown[] };
} {
  if (!payload || typeof payload !== 'object') {
    return {
      leagues: [],
      rawLeaguesSample: { topKeys: [], economyLeagues: [] },
    };
  }
  const obj = payload as Record<string, unknown>;
  const topKeys = Object.keys(obj).slice(0, 16);
  const rawEcon = Array.isArray(obj.economyLeagues) ? obj.economyLeagues : [];

  const names: string[] = [];
  for (const entry of rawEcon) {
    if (typeof entry === 'string') {
      const trimmed = entry.trim();
      if (trimmed.length > 0 && trimmed.length <= 64) names.push(trimmed);
    } else if (entry && typeof entry === 'object') {
      const rec = entry as { name?: unknown; displayName?: unknown };
      const rawName =
        typeof rec.name === 'string'
          ? rec.name
          : typeof rec.displayName === 'string'
            ? rec.displayName
            : '';
      const trimmed = rawName.trim();
      if (trimmed.length > 0 && trimmed.length <= 64) names.push(trimmed);
    }
  }

  return {
    leagues: Array.from(new Set(names)),
    rawLeaguesSample: {
      topKeys,
      economyLeagues: rawEcon.slice(0, 4),
    },
  };
}

/**
 * Extracts active PoE 2 league names from pathofexile.com/api/trade2/data/leagues.
 */
export function parsePoeTrade2Leagues(payload: unknown): {
  leagues: string[];
  rawLeaguesSample: { topKeys: string[]; result: unknown[] };
} {
  if (!payload || typeof payload !== 'object') {
    return {
      leagues: [],
      rawLeaguesSample: { topKeys: [], result: [] },
    };
  }
  const obj = payload as Record<string, unknown>;
  const topKeys = Object.keys(obj).slice(0, 16);
  const rawResult = Array.isArray(obj.result) ? obj.result : [];

  const names: string[] = [];
  for (const entry of rawResult) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as { id?: unknown; text?: unknown };
    let candidate = '';
    if (typeof rec.id === 'string' && rec.id.trim().length > 0) {
      candidate = rec.id.trim();
    } else if (typeof rec.text === 'string' && rec.text.trim().length > 0) {
      candidate = rec.text.trim().replace(/^PoE2\s*-\s*/i, '').trim();
    }
    if (candidate.length > 0 && candidate.length <= 64) {
      names.push(candidate);
    }
  }

  return {
    leagues: Array.from(new Set(names)),
    rawLeaguesSample: {
      topKeys,
      result: rawResult.slice(0, 4),
    },
  };
}

/**
 * Builds the live Alva graph strictly from genuinely reported upstream quotes.
 * Does NOT synthesize Item <-> Divine or Item <-> Chaos cross-edges by dividing
 * Exalted midpoints when no independent pair quote exists.
 */
export function buildLiveGraph(
  records: ParsedUpstreamRecord[],
  fetchedAt: string
): {
  items: Item[];
  edges: MarketEdge[];
  dualSideEdges: number;
  synthesizedEdges: number;
} {
  // Deduplicate overlapping category slugs by canonical ID
  const merged = new Map<string, ParsedUpstreamRecord>();
  for (const rec of records) {
    const existing = merged.get(rec.id);
    if (!existing) {
      merged.set(rec.id, { ...rec });
    } else {
      merged.set(rec.id, {
        ...existing,
        hourlyVolumeEx: Math.max(existing.hourlyVolumeEx, rec.hourlyVolumeEx),
        buyFromExRate: existing.buyFromExRate ?? rec.buyFromExRate,
        sellToExRate: existing.sellToExRate ?? rec.sellToExRate,
        buyFromDivRate: existing.buyFromDivRate ?? rec.buyFromDivRate,
        sellToDivRate: existing.sellToDivRate ?? rec.sellToDivRate,
      });
    }
  }

  // Always guarantee Exalted hub exists
  if (!merged.has('exalted')) {
    merged.set('exalted', {
      id: 'exalted',
      name: 'Exalted Orb',
      category: 'currency',
      refPriceEx: 1,
      hourlyVolumeEx: 5000,
    });
  }

  const items: Item[] = [];
  for (const rec of merged.values()) {
    const lower = rec.name.toLowerCase();
    const isBaseCurrency = Boolean(BASE_CURRENCY_META[lower]);
    items.push({
      id: rec.id,
      name: rec.name,
      shortName: makeShortName(rec.name),
      category: rec.category,
      isBaseCurrency,
      defaultGoldFeePerUnit: estimateGoldFee(
        rec.name,
        rec.category,
        rec.refPriceEx
      ),
      refPriceEx: Number(rec.refPriceEx.toFixed(4)),
    });
  }

  const edges: MarketEdge[] = [];
  let dualSideEdges = 0;
  const synthesizedEdges = 0;
  let edgeSeq = 1;

  const pushAlvaEdge = (
    from: string,
    to: string,
    rate: number,
    hourlyVolumeEx: number
  ) => {
    if (!Number.isFinite(rate) || rate <= 0 || from === to) return;
    const { give, get } = decimalToRatio(rate, 200);
    edges.push({
      id: `live_${edgeSeq++}_${from}_${to}_alva`,
      from,
      to,
      market: 'ALVA',
      instantGive: give,
      instantGet: get,
      limitGive: null,
      limitGet: null,
      hourlyVolumeEx: Math.max(1, Math.round(hourlyVolumeEx)),
      updatedAt: fetchedAt,
    });
  };

  const divineRec = merged.get('divine');
  const DEFAULT_SPREAD = 0.015; // 1.5% taker half-spread when only a single midpoint exists

  for (const rec of merged.values()) {
    if (rec.id === 'exalted') continue;

    // 1. Exalted hub edges (from genuinely reported Exalted/primary quotes)
    if (
      rec.buyFromExRate &&
      rec.sellToExRate &&
      rec.buyFromExRate > 0 &&
      rec.sellToExRate > 0
    ) {
      pushAlvaEdge('exalted', rec.id, rec.buyFromExRate, rec.hourlyVolumeEx);
      pushAlvaEdge(rec.id, 'exalted', rec.sellToExRate, rec.hourlyVolumeEx);
      dualSideEdges += 2;
    } else {
      const buyRate = (1 / rec.refPriceEx) * (1 - DEFAULT_SPREAD);
      const sellRate = rec.refPriceEx * (1 - DEFAULT_SPREAD);
      pushAlvaEdge('exalted', rec.id, buyRate, rec.hourlyVolumeEx);
      pushAlvaEdge(rec.id, 'exalted', sellRate, rec.hourlyVolumeEx);
    }

    // 2. Divine hub edges ONLY when independent pair quotes exist (never synthesized)
    if (
      divineRec &&
      rec.id !== 'divine' &&
      rec.buyFromDivRate &&
      rec.sellToDivRate &&
      rec.buyFromDivRate > 0 &&
      rec.sellToDivRate > 0
    ) {
      const volDiv = Math.min(rec.hourlyVolumeEx, divineRec.hourlyVolumeEx);
      pushAlvaEdge('divine', rec.id, rec.buyFromDivRate, volDiv);
      pushAlvaEdge(rec.id, 'divine', rec.sellToDivRate, volDiv);
      dualSideEdges += 2;
    }
  }

  return { items, edges, dualSideEdges, synthesizedEdges };
}

function summarizeOverviewPayload(
  category: string,
  payload: unknown
): OverviewSample | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const data = payload as Record<string, unknown>;
  const coreObj =
    data.core && typeof data.core === 'object'
      ? (data.core as Record<string, unknown>)
      : undefined;

  const coreSummary = coreObj
    ? {
        primary: coreObj.primary,
        rates: coreObj.rates,
        itemsCount: Array.isArray(coreObj.items) ? coreObj.items.length : 0,
        itemsSample: Array.isArray(coreObj.items)
          ? coreObj.items.slice(0, 3)
          : undefined,
      }
    : null;

  return {
    category,
    topKeys: Object.keys(data).slice(0, 16),
    core: coreSummary,
    lines: Array.isArray(data.lines) ? data.lines.slice(0, 2) : [],
    items: Array.isArray(data.items) ? data.items.slice(0, 2) : [],
  };
}

function summarizeDetailsPayload(payload: unknown): {
  topKeys: string[];
  sample: unknown;
} {
  if (!payload || typeof payload !== 'object') {
    return { topKeys: [], sample: null };
  }
  const data = payload as Record<string, unknown>;
  const topKeys = Object.keys(data).slice(0, 20);
  const compact: Record<string, unknown> = {};

  for (const key of topKeys) {
    const val = data[key];
    if (Array.isArray(val)) {
      compact[key] = {
        length: val.length,
        sample: val.slice(0, key === 'pairs' ? 3 : 2),
      };
    } else if (val && typeof val === 'object') {
      const subObj = val as Record<string, unknown>;
      const subKeys = Object.keys(subObj).slice(0, 8);
      const subCompact: Record<string, unknown> = {};
      for (const sk of subKeys) {
        const sv = subObj[sk];
        if (Array.isArray(sv)) {
          subCompact[sk] = sv.slice(0, 2);
        } else if (typeof sv === 'string' && sv.length > 120) {
          subCompact[sk] = `${sv.slice(0, 120)}...`;
        } else {
          subCompact[sk] = sv;
        }
      }
      compact[key] = subCompact;
    } else if (typeof val === 'string' && val.length > 160) {
      compact[key] = `${val.slice(0, 160)}...`;
    } else {
      compact[key] = val;
    }
  }

  return { topKeys, sample: compact };
}

export function capSamplePayloads(
  payloads: UpstreamSamplePayloads,
  maxBytes = MAX_SAMPLE_PAYLOAD_BYTES
): UpstreamSamplePayloads {
  try {
    if (JSON.stringify(payloads).length <= maxBytes) {
      return payloads;
    }

    // Trim arrays gently first to preserve topKeys and structure under budget
    const trimmed: UpstreamSamplePayloads = {
      ...(payloads.indexStateSample
        ? {
            indexStateSample: {
              ...payloads.indexStateSample,
              economyLeagues: payloads.indexStateSample.economyLeagues.slice(0, 3),
            },
          }
        : {}),
      ...(payloads.overviewSample
        ? {
            overviewSample: {
              ...payloads.overviewSample,
              lines: payloads.overviewSample.lines.slice(0, 1),
              items: payloads.overviewSample.items.slice(0, 1),
            },
          }
        : {}),
      ...(payloads.detailsProbe ? { detailsProbe: { ...payloads.detailsProbe } } : {}),
    };

    if (JSON.stringify(trimmed).length <= maxBytes) {
      return trimmed;
    }

    // Final safety cap on detailsProbe.sample stringified preview
    if (trimmed.detailsProbe && trimmed.detailsProbe.sample !== undefined) {
      const rawStr = JSON.stringify(trimmed.detailsProbe.sample);
      if (rawStr.length > 1200) {
        trimmed.detailsProbe = {
          ...trimmed.detailsProbe,
          sample: `${rawStr.slice(0, 1200)}…[truncated]`,
        };
      }
    }

    return trimmed;
  } catch {
    return {};
  }
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<{
  status: number | 'timeout' | 'error';
  data?: unknown;
  error?: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        status: response.status,
        error: `HTTP ${response.status} ${response.statusText}`,
      };
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (
      !contentType.includes('application/json') &&
      !contentType.includes('text/plain')
    ) {
      return {
        status: response.status,
        error: `Unexpected content-type: ${contentType || 'unknown'}`,
      };
    }

    const data = await response.json();
    return { status: response.status, data };
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'));
    return {
      status: isAbort ? 'timeout' : 'error',
      error: isAbort
        ? `Timed out after ${timeoutMs}ms`
        : err instanceof Error
          ? err.message
          : 'Network error',
    };
  } finally {
    clearTimeout(timer);
  }
}

function getQueryParam(req: ApiRequest, key: string): string | undefined {
  const fromQuery = req.query?.[key];
  if (typeof fromQuery === 'string') return fromQuery;
  if (Array.isArray(fromQuery) && typeof fromQuery[0] === 'string') {
    return fromQuery[0];
  }
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      const val = parsed.searchParams.get(key);
      if (val !== null) return val;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

async function handleLeaguesAction(res: ApiResponse): Promise<void> {
  res.setHeader(
    'Cache-Control',
    'public, s-maxage=900, stale-while-revalidate=1800'
  );

  const errors: string[] = [];

  // 1. Primary: poe.ninja index-state
  const ninjaUrl = 'https://poe.ninja/poe2/api/data/index-state';
  const ninjaRes = await fetchJsonWithTimeout(ninjaUrl, 6000);
  if (ninjaRes.data) {
    const parsed = parsePoeNinjaIndexStateLeagues(ninjaRes.data);
    if (parsed.leagues.length > 0) {
      res.status(200).json({
        leagues: parsed.leagues,
        defaultLeague: parsed.leagues[0],
        source: 'poe.ninja',
        rawLeaguesSample: parsed.rawLeaguesSample,
      });
      return;
    }
    errors.push('poe.ninja index-state returned 0 economyLeagues');
  } else {
    errors.push(`poe.ninja: ${ninjaRes.error ?? String(ninjaRes.status)}`);
  }

  // 2. Secondary: official pathofexile.com trade2 leagues
  const trade2Url = 'https://www.pathofexile.com/api/trade2/data/leagues';
  const trade2Res = await fetchJsonWithTimeout(trade2Url, 6000);
  if (trade2Res.data) {
    const parsed = parsePoeTrade2Leagues(trade2Res.data);
    if (parsed.leagues.length > 0) {
      res.status(200).json({
        leagues: parsed.leagues,
        defaultLeague: parsed.leagues[0],
        source: 'pathofexile.com',
        rawLeaguesSample: parsed.rawLeaguesSample,
      });
      return;
    }
    errors.push('pathofexile.com trade2 leagues returned 0 entries');
  } else {
    errors.push(
      `pathofexile.com: ${trade2Res.error ?? String(trade2Res.status)}`
    );
  }

  // 3. Updated fallback ONLY if both live sources fail
  res.status(200).json({
    leagues: FALLBACK_LEAGUES,
    defaultLeague: FALLBACK_LEAGUES[0],
    source: 'fallback',
    rawLeaguesSample: { errors },
  });
}

async function fetchFromPoeNinja(
  league: string,
  endpointResults: EndpointDiagnostic[]
): Promise<{
  records: ParsedUpstreamRecord[];
  overviewSample?: OverviewSample;
  probeItemId: string;
}> {
  let overviewSample: OverviewSample | undefined;
  let probeItemId = 'divine';

  const settled = await Promise.allSettled(
    POENINJA_CATEGORIES.map(async ({ upstream, category }) => {
      const url = `https://poe.ninja/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(
        league
      )}&type=${encodeURIComponent(upstream)}`;
      const res = await fetchJsonWithTimeout(url);
      if (!res.data) {
        endpointResults.push({
          url,
          category: `poeninja:${upstream}`,
          status: res.status,
          itemCount: 0,
          error: res.error,
        });
        return [] as ParsedUpstreamRecord[];
      }

      if (upstream === 'Currency') {
        overviewSample = summarizeOverviewPayload('Currency', res.data);
        const rawLines = Array.isArray((res.data as RawNinjaPayload).lines)
          ? (res.data as RawNinjaPayload).lines!
          : [];
        const hasDivine = rawLines.find(
          (l) =>
            l?.id === 'divine' ||
            l?.detailsId === 'divine-orb' ||
            l?.currencyTypeName?.toLowerCase() === 'divine orb'
        );
        if (hasDivine?.id) {
          probeItemId = hasDivine.id;
        } else if (rawLines[0]?.id) {
          probeItemId = rawLines[0].id;
        }
      }

      const records = parsePoeNinjaCategory(res.data, category);
      endpointResults.push({
        url,
        category: `poeninja:${upstream}`,
        status: res.status,
        itemCount: records.length,
      });
      return records;
    })
  );

  const all: ParsedUpstreamRecord[] = [];
  for (const item of settled) {
    if (item.status === 'fulfilled') {
      all.push(...item.value);
    }
  }
  return { records: all, overviewSample, probeItemId };
}

async function runDiagnosticProbes(
  league: string,
  probeItemId: string
): Promise<{
  detailsProbe?: DetailsProbeSample;
  indexStateSample?: IndexStateSample;
}> {
  const detailsUrl = `https://poe.ninja/poe2/api/economy/exchange/current/details?league=${encodeURIComponent(
    league
  )}&type=Currency&id=${encodeURIComponent(probeItemId)}`;
  const indexUrl = 'https://poe.ninja/poe2/api/data/index-state';

  const [detailsSettled, indexSettled] = await Promise.allSettled([
    fetchJsonWithTimeout(detailsUrl, PROBE_TIMEOUT_MS),
    fetchJsonWithTimeout(indexUrl, PROBE_TIMEOUT_MS),
  ]);

  let detailsProbe: DetailsProbeSample | undefined;
  if (detailsSettled.status === 'fulfilled') {
    const res = detailsSettled.value;
    if (res.data) {
      const { topKeys, sample } = summarizeDetailsPayload(res.data);
      detailsProbe = {
        url: detailsUrl,
        status: res.status,
        topKeys,
        sample,
      };
    } else {
      detailsProbe = {
        url: detailsUrl,
        status: res.status,
        topKeys: [],
        sample: null,
        error: res.error,
      };
    }
  } else {
    detailsProbe = {
      url: detailsUrl,
      status: 'error',
      topKeys: [],
      sample: null,
      error: 'Details probe failed',
    };
  }

  let indexStateSample: IndexStateSample | undefined;
  if (indexSettled.status === 'fulfilled') {
    const res = indexSettled.value;
    if (res.data) {
      const parsed = parsePoeNinjaIndexStateLeagues(res.data);
      indexStateSample = {
        url: indexUrl,
        status: res.status,
        topKeys: parsed.rawLeaguesSample.topKeys,
        economyLeagues: parsed.rawLeaguesSample.economyLeagues,
      };
    } else {
      indexStateSample = {
        url: indexUrl,
        status: res.status,
        topKeys: [],
        economyLeagues: [],
        error: res.error,
      };
    }
  }

  return { detailsProbe, indexStateSample };
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader(
    'Cache-Control',
    'public, s-maxage=300, stale-while-revalidate=600'
  );
  res.setHeader('Access-Control-Allow-Origin', '*');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const action = (getQueryParam(req, 'action') ?? '').trim().toLowerCase();
  if (action === 'leagues') {
    await handleLeaguesAction(res);
    return;
  }

  const startedAt = Date.now();
  const rawLeague = (getQueryParam(req, 'league') ?? FALLBACK_LEAGUES[0]).trim();
  const league = rawLeague.slice(0, 64) || FALLBACK_LEAGUES[0];

  const providerTried: string[] = ['poeninja'];
  const endpointResults: EndpointDiagnostic[] = [];

  const { records, overviewSample, probeItemId } = await fetchFromPoeNinja(
    league,
    endpointResults
  );

  // Lightweight non-blocking diagnostic probes (capped & wrapped in try/catch)
  let samplePayloads: UpstreamSamplePayloads | undefined;
  try {
    const { detailsProbe, indexStateSample } = await runDiagnosticProbes(
      league,
      probeItemId
    );
    samplePayloads = capSamplePayloads({
      indexStateSample,
      overviewSample,
      detailsProbe,
    });
  } catch {
    samplePayloads = overviewSample
      ? capSamplePayloads({ overviewSample })
      : undefined;
  }

  const fetchedAt = new Date().toISOString();

  if (records.length === 0) {
    res.status(502).json({
      error: 'poe.ninja returned empty market data for the selected league.',
      league,
      fetchedAt,
      diagnostics: {
        providerTried,
        endpointResults,
        totalRawItems: 0,
        mappedItems: 0,
        generatedEdges: 0,
        dualSideEdges: 0,
        synthesizedEdges: 0,
        elapsedMs: Date.now() - startedAt,
        samplePayloads,
      },
    });
    return;
  }

  const { items, edges, dualSideEdges, synthesizedEdges } = buildLiveGraph(
    records,
    fetchedAt
  );

  const responseBody: MarketSnapshotResponse = {
    source: 'live-poeninja',
    league,
    fetchedAt,
    items,
    edges,
    diagnostics: {
      providerTried,
      endpointResults,
      totalRawItems: records.length,
      mappedItems: items.length,
      generatedEdges: edges.length,
      dualSideEdges,
      synthesizedEdges,
      elapsedMs: Date.now() - startedAt,
      samplePayloads,
    },
  };

  res.status(200).json(responseBody);
}
