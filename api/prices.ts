// Self-contained types & helpers (ZERO imports from ../src for isolated Vercel Node ESM serverless runtime)
export type MarketType = 'ANGE' | 'TRADE';

export type GoldFeeSource = 'poe2db' | 'fallback';

export type ItemCategory =
  | 'currency'
  | 'essences'
  | 'omens'
  | 'catalysts'
  | 'distilled'
  | 'fragments'
  | 'runes';

export type SnapshotSource = 'live-poeninja' | 'live-poe2scout' | 'mock';

export interface Item {
  id: string;
  name: string;
  shortName: string;
  category: ItemCategory;
  isBaseCurrency: boolean;
  defaultGoldFeePerUnit: number;
  goldFeePerUnit?: number;
  goldFeeSource?: GoldFeeSource;
  refPriceEx: number;
  poeNinjaId?: string;
  detailsId?: string;
  overviewType?: string;
  image?: string;
}

export interface MarketEdge {
  id: string;
  from: string;
  to: string;
  market: MarketType;
  instantGive: number;
  instantGet: number;
  limitGive: number | null;
  limitGet: number | null;
  hourlyVolumeEx: number;
  minBulkStock?: number;
  updatedAt: string;
}

export interface EndpointDiagnostic {
  url: string;
  category: string;
  status: number | 'timeout' | 'error';
  itemCount: number;
  error?: string;
}

export interface DetailsProbeSample {
  url: string;
  status: number | 'timeout' | 'error';
  topKeys: string[];
  sample: unknown;
  error?: string;
}

export interface IndexStateSample {
  url: string;
  status: number | 'timeout' | 'error';
  topKeys: string[];
  economyLeagues: unknown[];
  error?: string;
}

export interface OverviewSample {
  category: string;
  topKeys: string[];
  core: unknown;
  lines: unknown[];
  items: unknown[];
}

export interface UpstreamSamplePayloads {
  indexStateSample?: IndexStateSample;
  overviewSample?: OverviewSample;
  detailsProbe?: DetailsProbeSample;
}

export interface GoldFeesMeta {
  source: 'poe2db-live' | 'fallback';
  parsedCount: number;
  matchedItemsCount: number;
  totalItems: number;
  fetchedAt: string;
  error?: string;
}

export interface MarketDiagnostics {
  providerTried: string[];
  endpointResults: EndpointDiagnostic[];
  totalRawItems: number;
  mappedItems: number;
  generatedEdges: number;
  dualSideEdges: number;
  realPairEdges?: number;
  overviewFallbackEdges?: number;
  detailsFetchedCount?: number;
  detailsSucceededCount?: number;
  stalePairsSkipped?: number;
  outlierPairsSkipped?: number;
  synthesizedEdges?: number;
  elapsedMs: number;
  samplePayloads?: UpstreamSamplePayloads;
  goldFeesMeta?: GoldFeesMeta;
}

export type RatioVariableSide = 'give' | 'get' | 'equal';

export interface NormalizedUnitRatio {
  unitGive: number;
  unitGet: number;
  variableSide: RatioVariableSide;
  valid: boolean;
}

const RATIO_MATCH_EPS = 1e-4;

function roundSmart(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 1;
  if (n >= 1000) {
    return Math.round(n);
  }
  const rounded = Math.round(n * 100) / 100;
  return rounded > 0 ? rounded : 0.01;
}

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
      variableSide:
        Math.abs(unitGive - 1) <= RATIO_MATCH_EPS ? 'equal' : 'give',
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

const USER_AGENT = 'ExileFlip/1.012 (PoE2 Arbitrage Radar)';
const REQUEST_TIMEOUT_MS = 8000;
const DETAILS_TIMEOUT_MS = 4000;
const PROBE_TIMEOUT_MS = 5000;
const POE2DB_TIMEOUT_MS = 6000;
const POE2DB_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const POE2DB_CURRENCY_EXCHANGE_URL = 'https://poe2db.tw/Currency_Exchange';
const DETAILS_BATCH_SIZE = 15;
const DETAILS_TARGET_LIMIT = 45;
const MAX_SAMPLE_PAYLOAD_BYTES = 2500;
const MAX_OUTLIER_LOG_RATIO = Math.log(3.5);
const STALE_PAIR_MAX_AGE_MS = 72 * 60 * 60 * 1000; // 72 hours

export const FALLBACK_LEAGUES = [
  'Forbidden Rites',
  'HC Forbidden Rites',
  'Runes of Aldur',
  'HC Runes of Aldur',
  'Standard',
  'Hardcore',
];

// Only the 9 confirmed working poe.ninja PoE 2 exchange overview slugs
export const POENINJA_CATEGORIES: Array<{
  upstream: string;
  category: ItemCategory;
}> = [
  { upstream: 'Currency', category: 'currency' },
  { upstream: 'Expedition', category: 'fragments' },
  { upstream: 'Fragments', category: 'fragments' },
  { upstream: 'Breach', category: 'catalysts' },
  { upstream: 'Delirium', category: 'distilled' },
  { upstream: 'SoulCores', category: 'runes' },
  { upstream: 'Essences', category: 'essences' },
  { upstream: 'Ritual', category: 'omens' },
  { upstream: 'Runes', category: 'runes' },
];

const BASE_CURRENCY_META: Record<
  string,
  { id: string; shortName: string; defaultGoldFeePerUnit: number }
> = {
  'exalted orb': { id: 'exalted', shortName: 'Ex', defaultGoldFeePerUnit: 120 },
  'divine orb': { id: 'divine', shortName: 'Div', defaultGoldFeePerUnit: 800 },
  'chaos orb': { id: 'chaos', shortName: 'Chaos', defaultGoldFeePerUnit: 160 },
  'vaal orb': { id: 'vaal', shortName: 'Vaal', defaultGoldFeePerUnit: 160 },
  'regal orb': { id: 'regal', shortName: 'Regal', defaultGoldFeePerUnit: 120 },
  'orb of alchemy': { id: 'alchemy', shortName: 'Alch', defaultGoldFeePerUnit: 200 },
  'orb of annulment': { id: 'annul', shortName: 'Annul', defaultGoldFeePerUnit: 1000 },
  'orb of chance': { id: 'chance', shortName: 'Chance', defaultGoldFeePerUnit: 160 },
  'orb of transmutation': { id: 'transmute', shortName: 'Transm', defaultGoldFeePerUnit: 20 },
  'orb of augmentation': { id: 'augment', shortName: 'Aug', defaultGoldFeePerUnit: 20 },
  'mirror of kalandra': { id: 'mirror', shortName: 'Mirror', defaultGoldFeePerUnit: 25000 },
};

// Verified PoE 2 Ange Currency Exchange per-unit Gold fees from poe2db.tw/Currency_Exchange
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

const CATEGORY_DEFAULT_GOLD: Record<ItemCategory, number> = {
  currency: 160,
  essences: 250,
  omens: 600,
  catalysts: 120,
  distilled: 250,
  fragments: 500,
  runes: 250,
};

/**
 * Converts a positive decimal exchange rate (output units per 1 input unit)
 * into Ange-style integer ratio `give : get` (where `get / give ≈ rate`).
 * Supports extreme PoE 2 ratios (e.g. 1 Div ≈ 365 Ex / 0.002737) without
 * clamping distortions and enforces a strict <= 2% max rounding error.
 * Returns `null` if input is invalid or cannot be represented within 2% accuracy.
 */
export function decimalToRatio(
  rate: number,
  maxDenom = 2000
): { give: number; get: number } | null {
  if (!Number.isFinite(rate) || rate <= 0) {
    return null;
  }

  const safeMaxDenom = Math.max(1, Math.min(100_000, Math.floor(maxDenom)));
  const CF_TOLERANCE = 0.0025; // 0.25% continued-fraction stop target
  const WHOLE_TOLERANCE = 0.005; // 0.5% clean whole-number threshold for >=20 or <=0.05
  const MAX_REL_ERROR = 0.02; // 2% hard sanity cap

  const approximateGeOne = (
    x: number,
    denomCap: number
  ): { num: number; den: number } => {
    if (x >= 10_000_000) {
      return { num: Math.round(x), den: 1 };
    }
    const rounded = Math.round(x);
    if (rounded >= 1 && Math.abs(rounded - x) / x <= CF_TOLERANCE) {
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

    for (let iter = 0; iter < 40; iter++) {
      const a = Math.floor(b);
      const h = a * h1 + h2;
      const k = a * k1 + k2;

      if (k > denomCap) {
        if (k1 > 0) {
          const maxA = Math.floor((denomCap - k2) / k1);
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
        if (err <= CF_TOLERANCE) {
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

  let give = 1;
  let get = 1;

  if (rate >= 20) {
    const rounded = Math.round(rate);
    if (rounded >= 1 && Math.abs(rounded / rate - 1) <= WHOLE_TOLERANCE) {
      give = 1;
      get = rounded;
    } else {
      const { num, den } = approximateGeOne(rate, safeMaxDenom);
      give = den;
      get = num;
    }
  } else if (rate <= 0.05) {
    const inv = 1 / rate;
    const roundedInv = Math.round(inv);
    if (roundedInv >= 1 && Math.abs(roundedInv / inv - 1) <= WHOLE_TOLERANCE) {
      give = roundedInv;
      get = 1;
    } else {
      const { num, den } = approximateGeOne(inv, safeMaxDenom);
      give = num;
      get = den;
    }
  } else if (rate >= 1) {
    const { num, den } = approximateGeOne(rate, safeMaxDenom);
    give = den;
    get = num;
  } else {
    const { num, den } = approximateGeOne(1 / rate, safeMaxDenom);
    give = num;
    get = den;
  }

  // Explicit <= 2% sanity verification; raise precision once if needed
  let relErr = Math.abs(get / give / rate - 1);
  if (!Number.isFinite(relErr) || relErr > MAX_REL_ERROR) {
    const highCap = Math.max(safeMaxDenom, 10_000);
    if (rate >= 1) {
      const { num, den } = approximateGeOne(rate, highCap);
      give = den;
      get = num;
    } else {
      const { num, den } = approximateGeOne(1 / rate, highCap);
      give = num;
      get = den;
    }
    relErr = Math.abs(get / give / rate - 1);
  }

  if (
    !Number.isFinite(give) ||
    !Number.isFinite(get) ||
    give < 1 ||
    get < 1 ||
    !Number.isFinite(relErr) ||
    relErr > MAX_REL_ERROR
  ) {
    return null;
  }

  return { give, get };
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

function slugifyDetailsId(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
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

function decodeBasicHtmlEntities(raw: string): string {
  return raw
    .replace(/&apos;|&#0*39;|&#x0*27;/gi, "'")
    .replace(/&quot;|&#0*34;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Defensively parses `https://poe2db.tw/Currency_Exchange` HTML to extract
 * `(lowercase itemName -> integer goldFee)` pairs across table rows or card blocks.
 */
export function parsePoe2dbGoldFeesHtml(html: string): Record<string, number> {
  const result: Record<string, number> = {};
  if (!html || typeof html !== 'string') return result;

  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');

  const isPlausibleItemName = (name: string): boolean => {
    if (name.length < 3 || name.length > 90) return false;
    if (/^\d[\d,.\s]*$/.test(name)) return false;
    const lower = name.toLowerCase();
    if (
      lower === 'gold' ||
      lower === 'name' ||
      lower === 'fee' ||
      lower === 'cost' ||
      lower === 'category' ||
      lower === 'currency exchange'
    ) {
      return false;
    }
    return /[a-z]/i.test(name);
  };

  const parseFeeInt = (raw: string): number | null => {
    const digits = raw.replace(/,/g, '').trim();
    if (!/^\d{1,6}$/.test(digits)) return null;
    const num = Number(digits);
    if (!Number.isFinite(num) || num < 1 || num > 100_000) return null;
    return num;
  };

  // Strategy A: Table rows `<tr>...</tr>` (primary poe2db DataTables layout)
  const trRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch: RegExpExecArray | null;
  while ((trMatch = trRegex.exec(cleaned)) !== null) {
    const rowHtml = trMatch[1];
    if (!rowHtml || /<th\b/i.test(rowHtml)) continue;

    // Extract item name from first non-empty anchor text or title/alt attribute
    let itemName = '';
    const anchorRegex = /<a\b[^>]*>([\s\S]*?)<\/a>/gi;
    let aMatch: RegExpExecArray | null;
    while ((aMatch = anchorRegex.exec(rowHtml)) !== null) {
      const innerText = decodeBasicHtmlEntities(
        aMatch[1].replace(/<[^>]+>/g, ' ')
      );
      if (isPlausibleItemName(innerText)) {
        itemName = innerText;
        break;
      }
      const titleAttr = aMatch[0].match(/\b(?:title|alt)="([^"]+)"/i);
      if (titleAttr?.[1]) {
        const candidate = decodeBasicHtmlEntities(titleAttr[1]);
        if (isPlausibleItemName(candidate)) {
          itemName = candidate;
          break;
        }
      }
    }
    if (!itemName) continue;

    // Extract gold fee from cells in this row
    const tdRegex = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
    const cells: string[] = [];
    let tdMatch: RegExpExecArray | null;
    while ((tdMatch = tdRegex.exec(rowHtml)) !== null) {
      cells.push(tdMatch[1]);
    }

    let fee: number | null = null;
    // Pass 1: cell explicitly referencing gold icon/label
    for (const cell of cells) {
      if (/gold/i.test(cell)) {
        const text = decodeBasicHtmlEntities(cell.replace(/<[^>]+>/g, ' '));
        const numMatch = text.match(/\b(\d{1,3}(?:,\d{3})+|\d{1,6})\b/);
        if (numMatch?.[1]) {
          fee = parseFeeInt(numMatch[1]);
          if (fee !== null) break;
        }
      }
    }
    // Pass 2: clean standalone integer cell (common in 2-3 column tables: Item | Gold Fee)
    if (fee === null) {
      for (let i = cells.length - 1; i >= 0; i--) {
        const text = decodeBasicHtmlEntities(cells[i].replace(/<[^>]+>/g, ' '));
        const direct = parseFeeInt(text);
        if (direct !== null) {
          fee = direct;
          break;
        }
      }
    }

    if (fee !== null) {
      const key = itemName.toLowerCase();
      if (result[key] === undefined) {
        result[key] = fee;
      }
    }
  }

  // Strategy B: Fallback for card/grid markup if table rows yielded < 15 entries
  if (Object.keys(result).length < 15) {
    const cardRegex =
      /<a\b[^>]*class="[^"]*item[^"]*"[^>]*>([\s\S]*?)<\/a>[\s\S]{0,360}?(?:gold[^0-9]{0,40}|CurrencyGold[^0-9]{0,80})(\d{1,3}(?:,\d{3})+|\d{1,6})/gi;
    let cMatch: RegExpExecArray | null;
    while ((cMatch = cardRegex.exec(cleaned)) !== null) {
      const name = decodeBasicHtmlEntities(cMatch[1].replace(/<[^>]+>/g, ' '));
      const fee = parseFeeInt(cMatch[2]);
      if (isPlausibleItemName(name) && fee !== null) {
        const key = name.toLowerCase();
        if (result[key] === undefined) {
          result[key] = fee;
        }
      }
    }
  }

  return result;
}

interface Poe2dbGoldFeeCacheEntry {
  fees: Record<string, number>;
  parsedCount: number;
  fetchedAt: string;
  expiresAt: number;
}

let poe2dbGoldFeeCache: Poe2dbGoldFeeCacheEntry | null = null;

async function fetchPoe2dbGoldFees(): Promise<{
  source: 'poe2db-live' | 'fallback';
  fees: Record<string, number>;
  parsedCount: number;
  fetchedAt: string;
  error?: string;
}> {
  const now = Date.now();
  if (poe2dbGoldFeeCache && poe2dbGoldFeeCache.expiresAt > now) {
    return {
      source: 'poe2db-live',
      fees: poe2dbGoldFeeCache.fees,
      parsedCount: poe2dbGoldFeeCache.parsedCount,
      fetchedAt: poe2dbGoldFeeCache.fetchedAt,
    };
  }

  const fetchedAt = new Date().toISOString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), POE2DB_TIMEOUT_MS);

  try {
    const res = await fetch(POE2DB_CURRENCY_EXCHANGE_URL, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
      },
    });
    clearTimeout(timer);

    if (!res.ok) {
      return {
        source: 'fallback',
        fees: {},
        parsedCount: 0,
        fetchedAt,
        error: `poe2db HTTP ${res.status}`,
      };
    }

    const html = await res.text();
    const parsed = parsePoe2dbGoldFeesHtml(html);
    const parsedCount = Object.keys(parsed).length;

    if (parsedCount === 0) {
      return {
        source: 'fallback',
        fees: {},
        parsedCount: 0,
        fetchedAt,
        error: 'poe2db returned 0 parsed gold fee entries',
      };
    }

    poe2dbGoldFeeCache = {
      fees: parsed,
      parsedCount,
      fetchedAt,
      expiresAt: now + POE2DB_CACHE_TTL_MS,
    };

    return {
      source: 'poe2db-live',
      fees: parsed,
      parsedCount,
      fetchedAt,
    };
  } catch (err) {
    clearTimeout(timer);
    return {
      source: 'fallback',
      fees: {},
      parsedCount: 0,
      fetchedAt,
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'poe2db timeout (6s)'
          : err instanceof Error
            ? err.message
            : 'poe2db fetch failed',
    };
  }
}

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

export function resolveItemGoldFee(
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
    goldFeePerUnit: CATEGORY_DEFAULT_GOLD[category] ?? 160,
    goldFeeSource: 'fallback',
  };
}

/**
 * Direction sanity safeguard for pair rates:
 * Compares candidateRate vs 1/candidateRate against expectedRate in log-space,
 * picking the closer orientation and rejecting corrupted outliers (> 3.5x off).
 */
export function orientRateWithSanityCheck(
  candidateRate: number,
  expectedRate: number
): number | null {
  if (
    !Number.isFinite(candidateRate) ||
    candidateRate <= 0 ||
    !Number.isFinite(expectedRate) ||
    expectedRate <= 0
  ) {
    return null;
  }

  const directErr = Math.abs(Math.log(candidateRate / expectedRate));
  const invRate = 1 / candidateRate;
  const invErr = Math.abs(Math.log(invRate / expectedRate));

  const bestRate = directErr <= invErr ? candidateRate : invRate;
  const bestErr = Math.min(directErr, invErr);

  if (!Number.isFinite(bestErr) || bestErr > MAX_OUTLIER_LOG_RATIO) {
    return null;
  }
  return bestRate;
}

export function normalizeItemImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/')) return `https://web.poecdn.com${trimmed}`;
  return undefined;
}

export interface ParsedUpstreamRecord {
  id: string;
  name: string;
  poeNinjaId?: string;
  detailsId?: string;
  overviewType?: string;
  image?: string;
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

export interface ParsedRealPair {
  fromId: string;
  toId: string;
  /** Output units of `toId` per 1 unit of `fromId` */
  rate: number;
  /** Optional distinct reverse rate (`toId` -> `fromId`) when separate bid/ask exists */
  reverseRate?: number;
  isDualSide: boolean;
  hourlyVolumeEx: number;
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
  image?: string;
  icon?: string;
}

interface RawNinjaItemMeta {
  id?: string;
  name?: string;
  detailsId?: string;
  image?: string;
  icon?: string;
}

interface RawNinjaPayload {
  core?: {
    primary?: string;
    rates?: Record<string, number>;
    items?: RawNinjaItemMeta[];
  };
  items?: RawNinjaItemMeta[];
  currencyDetails?: Array<{ id?: number; name?: string; tradeId?: string }>;
  lines?: RawNinjaLine[];
}

export function extractExPerPrimary(payload: unknown): number {
  if (!payload || typeof payload !== 'object') return 1;
  const data = payload as RawNinjaPayload;
  const primaryId = (data.core?.primary ?? 'exalted').toLowerCase();
  if (primaryId === 'exalted' || primaryId === 'exalted-orb') {
    return 1;
  }
  const rates = data.core?.rates ?? {};
  const exRate = rates.exalted ?? rates['exalted-orb'];
  if (typeof exRate === 'number' && Number.isFinite(exRate) && exRate > 0) {
    return exRate;
  }
  if (primaryId === 'divine' || primaryId === 'divine-orb') return 350;
  if (primaryId === 'chaos' || primaryId === 'chaos-orb') return 10;
  return 1;
}

export function parsePoeNinjaCategory(
  payload: unknown,
  fallbackCategory: ItemCategory,
  overviewType?: string
): ParsedUpstreamRecord[] {
  if (!payload || typeof payload !== 'object') return [];
  const data = payload as RawNinjaPayload;
  const lines = Array.isArray(data.lines) ? data.lines : [];
  if (lines.length === 0) return [];

  const metaById = new Map<
    string,
    { name?: string; detailsId?: string; image?: string }
  >();
  const registerMeta = (list?: RawNinjaItemMeta[]) => {
    if (!Array.isArray(list)) return;
    for (const it of list) {
      if (!it || typeof it.id !== 'string') continue;
      const prev = metaById.get(it.id) ?? {};
      const img = normalizeItemImageUrl(it.image ?? it.icon);
      metaById.set(it.id, {
        name: typeof it.name === 'string' ? it.name : prev.name,
        detailsId: typeof it.detailsId === 'string' ? it.detailsId : prev.detailsId,
        image: img ?? prev.image,
      });
    }
  };
  registerMeta(data.core?.items);
  registerMeta(data.items);

  const primaryId = (data.core?.primary ?? 'exalted').toLowerCase();
  const isPrimaryDivine = primaryId === 'divine' || primaryId === 'divine-orb';
  const exPerPrimary = extractExPerPrimary(data);

  const parsed: ParsedUpstreamRecord[] = [];
  const seenIds = new Set<string>();

  for (const line of lines) {
    if (!line || typeof line !== 'object') continue;
    const meta = line.id ? metaById.get(line.id) : undefined;
    const rawName =
      line.currencyTypeName ??
      line.name ??
      meta?.name ??
      line.id;

    if (!rawName || typeof rawName !== 'string') continue;

    const cleanName = rawName.trim();
    const id = slugifyItemId(cleanName);
    const category = inferCategory(cleanName, fallbackCategory);
    const poeNinjaId = typeof line.id === 'string' ? line.id : undefined;
    const detailsId =
      (typeof meta?.detailsId === 'string' && meta.detailsId.trim()) ||
      (typeof line.detailsId === 'string' && line.detailsId.trim()) ||
      slugifyDetailsId(cleanName);

    let refPriceEx = 0;
    let buyFromExRate: number | undefined;
    let sellToExRate: number | undefined;

    const rawPrimaryVal =
      typeof line.exaltedValue === 'number' && line.exaltedValue > 0
        ? line.exaltedValue
        : typeof line.primaryValue === 'number' && line.primaryValue > 0
          ? line.primaryValue * exPerPrimary
          : typeof line.chaosEquivalent === 'number' && line.chaosEquivalent > 0
            ? line.chaosEquivalent * exPerPrimary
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
      sellToExRate = receiveVal * exPerPrimary;
      const directBuyCostEx = exPerPrimary / payVal;
      const ratioDirect =
        Math.abs(directBuyCostEx - sellToExRate) /
        Math.max(sellToExRate, 1e-6);
      const invertedBuyCostEx = payVal * exPerPrimary;
      const ratioInv =
        Math.abs(invertedBuyCostEx - sellToExRate) /
        Math.max(sellToExRate, 1e-6);

      if (ratioDirect <= ratioInv) {
        buyFromExRate = payVal / exPerPrimary;
        refPriceEx = (sellToExRate + directBuyCostEx) / 2;
      } else {
        buyFromExRate = 1 / invertedBuyCostEx;
        refPriceEx = (sellToExRate + invertedBuyCostEx) / 2;
      }
    } else if (rawPrimaryVal > 0) {
      refPriceEx = rawPrimaryVal;
    }

    // Pin Exalted Orb to 1 Ex and Divine Orb to exPerPrimary when primary is divine
    if (id === 'exalted') {
      refPriceEx = 1;
    } else if (id === 'divine' && isPrimaryDivine && exPerPrimary > 1) {
      refPriceEx = exPerPrimary;
    }

    if (!Number.isFinite(refPriceEx) || refPriceEx <= 0) continue;

    let hourlyVolumeEx = 0;
    if (
      typeof line.volumePrimaryValue === 'number' &&
      line.volumePrimaryValue > 0
    ) {
      // poe.ninja volumePrimaryValue is 24-hour volume in core.primary -> divide by 24 for genuine Ex/h
      hourlyVolumeEx = (line.volumePrimaryValue * exPerPrimary) / 24;
    } else {
      const count = (line.receive?.count ?? 0) + (line.pay?.count ?? 0);
      hourlyVolumeEx =
        count > 0
          ? Math.max(25, count * refPriceEx * 0.8)
          : Math.max(60, refPriceEx * 4);
    }

    const image =
      meta?.image ?? normalizeItemImageUrl(line.image ?? line.icon);

    seenIds.add(id);
    parsed.push({
      id,
      name: cleanName,
      poeNinjaId,
      detailsId,
      overviewType,
      ...(image ? { image } : {}),
      category,
      refPriceEx,
      hourlyVolumeEx: Math.max(1, Math.round(hourlyVolumeEx)),
      buyFromExRate,
      sellToExRate,
    });
  }

  // In poe.ninja PoE 2 Currency overview, the primary currency (Divine Orb) may live
  // only in `core.items` and not in `lines`. Ensure Divine Orb is registered when present.
  if (isPrimaryDivine && !seenIds.has('divine')) {
    const divMeta = metaById.get('divine') ?? metaById.get('divine-orb');
    if (divMeta || overviewType === 'Currency') {
      const maxLineVol = parsed.reduce(
        (acc, r) => Math.max(acc, r.hourlyVolumeEx),
        10_000
      );
      parsed.push({
        id: 'divine',
        name: divMeta?.name ?? 'Divine Orb',
        poeNinjaId: 'divine',
        detailsId: divMeta?.detailsId ?? 'divine-orb',
        overviewType: overviewType ?? 'Currency',
        ...(divMeta?.image ? { image: divMeta.image } : {}),
        category: 'currency',
        refPriceEx: exPerPrimary,
        hourlyVolumeEx: Math.max(10_000, Math.round(maxLineVol)),
      });
    }
  }

  return parsed;
}

/**
 * Deduplicates parsed records by canonical ID while preserving richest metadata
 * (`poeNinjaId`, `detailsId`, `overviewType`, max hourlyVolumeEx).
 */
export function mergeUpstreamRecords(
  records: ParsedUpstreamRecord[]
): Map<string, ParsedUpstreamRecord> {
  const merged = new Map<string, ParsedUpstreamRecord>();
  for (const rec of records) {
    const existing = merged.get(rec.id);
    if (!existing) {
      merged.set(rec.id, { ...rec });
    } else {
      const preferIncomingMeta =
        !existing.detailsId ||
        (rec.overviewType === 'Currency' && existing.overviewType !== 'Currency');
      merged.set(rec.id, {
        ...existing,
        poeNinjaId: preferIncomingMeta
          ? (rec.poeNinjaId ?? existing.poeNinjaId)
          : (existing.poeNinjaId ?? rec.poeNinjaId),
        detailsId: preferIncomingMeta
          ? (rec.detailsId ?? existing.detailsId)
          : (existing.detailsId ?? rec.detailsId),
        overviewType: preferIncomingMeta
          ? (rec.overviewType ?? existing.overviewType)
          : (existing.overviewType ?? rec.overviewType),
        image: preferIncomingMeta
          ? (rec.image ?? existing.image)
          : (existing.image ?? rec.image),
        hourlyVolumeEx: Math.max(existing.hourlyVolumeEx, rec.hourlyVolumeEx),
        buyFromExRate: existing.buyFromExRate ?? rec.buyFromExRate,
        sellToExRate: existing.sellToExRate ?? rec.sellToExRate,
        buyFromDivRate: existing.buyFromDivRate ?? rec.buyFromDivRate,
        sellToDivRate: existing.sellToDivRate ?? rec.sellToDivRate,
      });
    }
  }
  return merged;
}

const GUARANTEED_DETAILS_IDS = [
  'exalted-orb',
  'chaos-orb',
  'orb-of-alchemy',
  'vaal-orb',
  'divine-orb',
];

const GUARANTEED_CANONICAL_IDS = [
  'exalted',
  'chaos',
  'alchemy',
  'vaal',
  'divine',
];

const DIVERSITY_CATEGORIES: ItemCategory[] = [
  'essences',
  'catalysts',
  'omens',
  'distilled',
  'fragments',
  'runes',
];

/**
 * Selects the top liquid items (default 30) for `poe.ninja` details fetching.
 * Always guarantees core currency anchors (`exalted-orb`, `chaos-orb`,
 * `orb-of-alchemy`, `vaal-orb`, `divine-orb`) plus top items across non-currency
 * categories, filling remaining slots by descending `hourlyVolumeEx`.
 */
export function selectTopLiquidForDetails(
  records: ParsedUpstreamRecord[],
  limit = DETAILS_TARGET_LIMIT
): ParsedUpstreamRecord[] {
  const merged = mergeUpstreamRecords(records);
  const eligible = Array.from(merged.values()).filter(
    (r) =>
      typeof r.detailsId === 'string' &&
      r.detailsId.length > 0 &&
      typeof r.overviewType === 'string' &&
      r.overviewType.length > 0
  );

  if (eligible.length === 0 || limit <= 0) return [];

  const sortedByVol = [...eligible].sort(
    (a, b) => b.hourlyVolumeEx - a.hourlyVolumeEx
  );

  const selected: ParsedUpstreamRecord[] = [];
  const chosenIds = new Set<string>();

  const pick = (rec: ParsedUpstreamRecord | undefined) => {
    if (!rec || chosenIds.has(rec.id) || selected.length >= limit) return;
    chosenIds.add(rec.id);
    selected.push(rec);
  };

  // 1. Guaranteed currency anchors
  for (let i = 0; i < GUARANTEED_DETAILS_IDS.length; i++) {
    const dId = GUARANTEED_DETAILS_IDS[i];
    const cId = GUARANTEED_CANONICAL_IDS[i];
    const match = eligible.find(
      (r) => r.detailsId?.toLowerCase() === dId || r.id === cId
    );
    pick(match);
  }

  // 2. Top 2 most liquid items from each non-currency category for cross-category loops
  for (const cat of DIVERSITY_CATEGORIES) {
    let catPicked = 0;
    for (const rec of sortedByVol) {
      if (rec.category !== cat) continue;
      if (!chosenIds.has(rec.id)) {
        pick(rec);
        catPicked++;
        if (catPicked >= 2) break;
      }
    }
  }

  // 3. Fill remaining slots by descending hourlyVolumeEx
  for (const rec of sortedByVol) {
    if (selected.length >= limit) break;
    pick(rec);
  }

  return selected;
}

function asPositiveNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  if (typeof val === 'string' && val.trim().length > 0) {
    const n = Number(val);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

function extractNumericField(
  obj: Record<string, unknown>,
  keys: string[]
): number | null {
  for (const k of keys) {
    const raw = obj[k];
    const direct = asPositiveNumber(raw);
    if (direct !== null) return direct;
    if (raw && typeof raw === 'object') {
      const nested = raw as Record<string, unknown>;
      const nestedNum =
        asPositiveNumber(nested.value) ??
        asPositiveNumber(nested.rate) ??
        asPositiveNumber(nested.price);
      if (nestedNum !== null) return nestedNum;
    }
  }
  return null;
}

function parseTimestampMs(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    // Heuristic: < 1e12 is epoch seconds, >= 1e12 is epoch milliseconds
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function extractNewestHistoryTimestampMs(history: unknown): number | null {
  if (!Array.isArray(history) || history.length === 0) return null;
  let newest: number | null = null;
  // Inspect index 0 (newest in poe.ninja) and tail (fallback if ascending)
  const indices =
    history.length === 1 ? [0] : [0, history.length - 1];
  for (const idx of indices) {
    const entry = history[idx];
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const ts = parseTimestampMs(rec.timestamp ?? rec.time ?? rec.date);
    if (ts !== null && (newest === null || ts > newest)) {
      newest = ts;
    }
  }
  return newest;
}

export interface DetailsPairsParseResult {
  pairs: ParsedRealPair[];
  stalePairsSkipped: number;
  outlierPairsSkipped: number;
}

/**
 * Defensively parses real per-pair ALVA exchange rates from a `poe.ninja`
 * `/economy/exchange/current/details` response for `subjectRec`.
 * - Skips stale pairs whose newest `history` timestamp is older than 72 hours.
 * - Converts 24h `volumePrimaryValue` to hourly `Ex/h` (`/ 24`).
 * - Verifies direction against `refPriceEx(from) / refPriceEx(to)` and discards
 *   corrupted outliers (> 3.5x off).
 */
export function parsePoeNinjaDetailsPairs(
  payload: unknown,
  subjectRec: ParsedUpstreamRecord,
  recordByCanonicalId: Map<string, ParsedUpstreamRecord>,
  canonicalIdLookup: Map<string, string>,
  exPerPrimary: number,
  nowMs = Date.now()
): DetailsPairsParseResult {
  if (!payload || typeof payload !== 'object') {
    return { pairs: [], stalePairsSkipped: 0, outlierPairsSkipped: 0 };
  }
  const root = payload as Record<string, unknown>;

  // Locate pairs container defensively (`pairs`, `core.pairs`, `item.pairs`, `exchangePairs`)
  const rawPairsContainer =
    root.pairs ??
    (root.core && typeof root.core === 'object'
      ? (root.core as Record<string, unknown>).pairs
      : undefined) ??
    (root.item && typeof root.item === 'object'
      ? (root.item as Record<string, unknown>).pairs
      : undefined) ??
    root.exchangePairs;

  if (!rawPairsContainer || typeof rawPairsContainer !== 'object') {
    return { pairs: [], stalePairsSkipped: 0, outlierPairsSkipped: 0 };
  }

  const entries: Array<{ hintKey?: string; obj: Record<string, unknown> }> = [];
  if (Array.isArray(rawPairsContainer)) {
    for (const entry of rawPairsContainer) {
      if (entry && typeof entry === 'object') {
        entries.push({ obj: entry as Record<string, unknown> });
      }
    }
  } else {
    for (const [k, v] of Object.entries(
      rawPairsContainer as Record<string, unknown>
    )) {
      if (v && typeof v === 'object') {
        entries.push({ hintKey: k, obj: v as Record<string, unknown> });
      } else {
        const directRate = asPositiveNumber(v);
        if (directRate !== null) {
          entries.push({ hintKey: k, obj: { id: k, rate: directRate } });
        }
      }
    }
  }

  const resolveCounterpartyId = (
    obj: Record<string, unknown>,
    hintKey?: string
  ): string | null => {
    const candidates: string[] = [];
    const nestedItem =
      obj.item && typeof obj.item === 'object'
        ? (obj.item as Record<string, unknown>)
        : undefined;
    const nestedCurrency =
      obj.currency && typeof obj.currency === 'object'
        ? (obj.currency as Record<string, unknown>)
        : undefined;

    for (const val of [
      obj.id,
      obj.detailsId,
      obj.currencyId,
      obj.targetId,
      obj.pairId,
      typeof obj.currency === 'string' ? obj.currency : undefined,
      obj.name,
      nestedItem?.id,
      nestedItem?.detailsId,
      nestedItem?.name,
      nestedCurrency?.id,
      nestedCurrency?.detailsId,
      nestedCurrency?.name,
      hintKey,
    ]) {
      if (typeof val === 'string' && val.trim().length > 0) {
        candidates.push(val.trim().toLowerCase());
      }
    }

    for (const key of candidates) {
      const found = canonicalIdLookup.get(key);
      if (found && found !== subjectRec.id) {
        return found;
      }
      const slugged = slugifyItemId(key);
      if (recordByCanonicalId.has(slugged) && slugged !== subjectRec.id) {
        return slugged;
      }
    }
    return null;
  };

  const results: ParsedRealPair[] = [];
  let stalePairsSkipped = 0;
  let outlierPairsSkipped = 0;

  for (const { hintKey, obj } of entries) {
    const counterId = resolveCounterpartyId(obj, hintKey);
    if (!counterId) continue;

    const counterRec = recordByCanonicalId.get(counterId);
    if (!counterRec) continue;

    // Filter out stale dead pairs whose newest history timestamp is > 72h old
    const newestTsMs = extractNewestHistoryTimestampMs(obj.history);
    if (newestTsMs !== null && nowMs - newestTsMs > STALE_PAIR_MAX_AGE_MS) {
      stalePairsSkipped++;
      continue;
    }

    const expectedSubToCounter = subjectRec.refPriceEx / counterRec.refPriceEx;
    const expectedCounterToSub = counterRec.refPriceEx / subjectRec.refPriceEx;

    // Pair 24h volumePrimaryValue -> genuine hourly Ex/h (/ 24)
    const rawVolPrimary = asPositiveNumber(obj.volumePrimaryValue);
    const rawVolGeneric = asPositiveNumber(obj.hourlyVolumeEx);
    const pairVolumeEx =
      rawVolPrimary !== null
        ? Math.max(1, Math.round((rawVolPrimary * exPerPrimary) / 24))
        : rawVolGeneric !== null
          ? Math.max(1, Math.round(rawVolGeneric))
          : Math.max(
              1,
              Math.round(
                Math.min(subjectRec.hourlyVolumeEx, counterRec.hourlyVolumeEx)
              )
            );

    // Check for explicit dual-side quotes (receive/pay, bid/ask, sell/buy)
    const sellSideRaw = extractNumericField(obj, [
      'receive',
      'bid',
      'sell',
      'sellRate',
      'bidRate',
      'outRate',
    ]);
    const buySideRaw = extractNumericField(obj, [
      'pay',
      'ask',
      'buy',
      'buyRate',
      'askRate',
      'inRate',
    ]);

    if (sellSideRaw !== null && buySideRaw !== null) {
      const orientedSubToCounter = orientRateWithSanityCheck(
        sellSideRaw,
        expectedSubToCounter
      );
      const orientedCounterToSub = orientRateWithSanityCheck(
        buySideRaw,
        expectedCounterToSub
      );

      if (orientedSubToCounter !== null && orientedCounterToSub !== null) {
        let finalSubToCounter = orientedSubToCounter;
        let finalCounterToSub = orientedCounterToSub;
        const roundTrip = finalSubToCounter * finalCounterToSub;
        if (roundTrip > 1.001) {
          const altSubToCounter = orientRateWithSanityCheck(
            buySideRaw,
            expectedSubToCounter
          );
          const altCounterToSub = orientRateWithSanityCheck(
            sellSideRaw,
            expectedCounterToSub
          );
          if (
            altSubToCounter !== null &&
            altCounterToSub !== null &&
            altSubToCounter * altCounterToSub <= 1.001
          ) {
            finalSubToCounter = altSubToCounter;
            finalCounterToSub = altCounterToSub;
          }
        }

        const isDistinctDual =
          Math.abs(finalSubToCounter * finalCounterToSub - 1) > 1e-6;
        results.push({
          fromId: subjectRec.id,
          toId: counterId,
          rate: finalSubToCounter,
          reverseRate: finalCounterToSub,
          isDualSide: isDistinctDual,
          hourlyVolumeEx: pairVolumeEx,
        });
        continue;
      }
      outlierPairsSkipped++;
      continue;
    }

    // Single pair quote (`rate`, `value`, `price`, `exchangeRate`, `primaryValue`, or latest history point)
    // In poe.ninja details, `pair.rate` means 1 <details.item> = pair.rate <pair.id>.
    let singleRaw = extractNumericField(obj, [
      'rate',
      'value',
      'price',
      'exchangeRate',
      'ratio',
      'primaryValue',
    ]);

    if (singleRaw === null && Array.isArray(obj.history) && obj.history.length > 0) {
      const latest = obj.history[0];
      if (latest && typeof latest === 'object') {
        singleRaw = extractNumericField(latest as Record<string, unknown>, [
          'rate',
          'value',
          'price',
        ]);
      }
    }

    if (singleRaw === null) continue;

    const oriented = orientRateWithSanityCheck(singleRaw, expectedSubToCounter);
    if (oriented === null) {
      outlierPairsSkipped++;
      continue;
    }

    results.push({
      fromId: subjectRec.id,
      toId: counterId,
      rate: oriented,
      isDualSide: false,
      hourlyVolumeEx: pairVolumeEx,
    });
  }

  return {
    pairs: results,
    stalePairsSkipped,
    outlierPairsSkipped,
  };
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
 * Real per-pair edges from `details` take priority; overview fallback edges
 * (`exalted <-> item`) are emitted ONLY for directed pairs not already covered
 * by a real `details` pair. Never synthesizes cross-edges.
 */
export function buildLiveGraph(
  records: ParsedUpstreamRecord[],
  fetchedAt: string,
  realPairs: ParsedRealPair[] = [],
  livePoe2dbFees?: Record<string, number> | null
): {
  items: Item[];
  edges: MarketEdge[];
  realPairEdges: number;
  dualSideEdges: number;
  overviewFallbackEdges: number;
  synthesizedEdges: number;
  goldFeesMatchedCount: number;
} {
  const merged = mergeUpstreamRecords(records);

  // Always guarantee Exalted hub exists
  if (!merged.has('exalted')) {
    merged.set('exalted', {
      id: 'exalted',
      name: 'Exalted Orb',
      poeNinjaId: 'exalted',
      detailsId: 'exalted-orb',
      overviewType: 'Currency',
      category: 'currency',
      refPriceEx: 1,
      hourlyVolumeEx: 5000,
    });
  }

  const items: Item[] = [];
  let goldFeesMatchedCount = 0;
  for (const rec of merged.values()) {
    const lower = rec.name.toLowerCase();
    const isBaseCurrency = Boolean(BASE_CURRENCY_META[lower]);
    const resolvedGold = resolveItemGoldFee(
      rec.name,
      rec.category,
      livePoe2dbFees
    );
    if (resolvedGold.goldFeeSource === 'poe2db') {
      goldFeesMatchedCount += 1;
    }
    items.push({
      id: rec.id,
      name: rec.name,
      shortName: makeShortName(rec.name),
      category: rec.category,
      isBaseCurrency,
      defaultGoldFeePerUnit: resolvedGold.goldFeePerUnit,
      goldFeePerUnit: resolvedGold.goldFeePerUnit,
      goldFeeSource: resolvedGold.goldFeeSource,
      refPriceEx: Number(rec.refPriceEx.toFixed(4)),
      ...(rec.poeNinjaId ? { poeNinjaId: rec.poeNinjaId } : {}),
      ...(rec.detailsId ? { detailsId: rec.detailsId } : {}),
      ...(rec.overviewType ? { overviewType: rec.overviewType } : {}),
      ...(rec.image ? { image: rec.image } : {}),
    });
  }

  const edges: MarketEdge[] = [];
  const coveredEdgeKeys = new Set<string>();
  let realPairEdges = 0;
  let dualSideEdges = 0;
  let overviewFallbackEdges = 0;
  const synthesizedEdges = 0;
  let edgeSeq = 1;

  const pushExactRatioEdge = (
    from: string,
    to: string,
    give: number,
    get: number,
    hourlyVolumeEx: number,
    tag: 'pair' | 'live'
  ): boolean => {
    if (
      from === to ||
      !merged.has(from) ||
      !merged.has(to) ||
      !Number.isFinite(give) ||
      !Number.isFinite(get) ||
      give <= 0 ||
      get <= 0
    ) {
      return false;
    }
    const norm = normalizeToUnitRatio(give, get);
    if (!norm.valid) {
      return false;
    }

    const key = `${from}->${to}`;
    if (coveredEdgeKeys.has(key)) return false;
    coveredEdgeKeys.add(key);

    edges.push({
      id: `${tag}_${edgeSeq++}_${from}_${to}_ange`,
      from,
      to,
      market: 'ANGE',
      instantGive: norm.unitGive,
      instantGet: norm.unitGet,
      limitGive: null,
      limitGet: null,
      hourlyVolumeEx: Math.max(1, Math.round(hourlyVolumeEx)),
      updatedAt: fetchedAt,
    });
    return true;
  };

  const pushAngeEdge = (
    from: string,
    to: string,
    rate: number,
    hourlyVolumeEx: number,
    tag: 'pair' | 'live' = 'live'
  ): { added: boolean; give: number; get: number } => {
    if (!Number.isFinite(rate) || rate <= 0 || from === to) {
      return { added: false, give: 1, get: 1 };
    }
    const ratio = decimalToRatio(rate, 2000);
    if (!ratio) {
      return { added: false, give: 1, get: 1 };
    }
    const norm = normalizeToUnitRatio(ratio.give, ratio.get);
    if (!norm.valid) {
      return { added: false, give: 1, get: 1 };
    }
    const added = pushExactRatioEdge(
      from,
      to,
      norm.unitGive,
      norm.unitGet,
      hourlyVolumeEx,
      tag
    );
    return { added, give: norm.unitGive, get: norm.unitGet };
  };

  // 1. Emit real per-pair edges from `details` first (dual-side pairs first so they win deduplication)
  const orderedPairs = [...realPairs].sort(
    (a, b) => Number(b.isDualSide) - Number(a.isDualSide) || b.hourlyVolumeEx - a.hourlyVolumeEx
  );

  for (const pair of orderedPairs) {
    if (pair.fromId === pair.toId) continue;
    if (!merged.has(pair.fromId) || !merged.has(pair.toId)) continue;

    if (pair.isDualSide && pair.reverseRate && pair.reverseRate > 0) {
      const fwd = pushAngeEdge(
        pair.fromId,
        pair.toId,
        pair.rate,
        pair.hourlyVolumeEx,
        'pair'
      );
      const rev = pushAngeEdge(
        pair.toId,
        pair.fromId,
        pair.reverseRate,
        pair.hourlyVolumeEx,
        'pair'
      );
      if (fwd.added) {
        realPairEdges++;
        dualSideEdges++;
      }
      if (rev.added) {
        realPairEdges++;
        dualSideEdges++;
      }
    } else {
      const fwd = pushAngeEdge(
        pair.fromId,
        pair.toId,
        pair.rate,
        pair.hourlyVolumeEx,
        'pair'
      );
      if (fwd.added) {
        realPairEdges++;
        // Emit matching reverse direction using exact swapped ratio if not already covered,
        // preventing artificial rounding-noise profit on a single-rate 2-step round-trip
        // while enabling genuine 3-step/4-step cross-pair arbitrage loops.
        const revAdded = pushExactRatioEdge(
          pair.toId,
          pair.fromId,
          fwd.get,
          fwd.give,
          pair.hourlyVolumeEx,
          'pair'
        );
        if (revAdded) {
          realPairEdges++;
        }
      }
    }
  }

  // 2. Overview fallback edges ONLY for (from, to) pairs not already covered by real details pairs
  const divineRec = merged.get('divine');
  const DEFAULT_SPREAD = 0.015; // 1.5% taker half-spread when only a single midpoint exists

  for (const rec of merged.values()) {
    if (rec.id === 'exalted') continue;

    if (
      rec.buyFromExRate &&
      rec.sellToExRate &&
      rec.buyFromExRate > 0 &&
      rec.sellToExRate > 0
    ) {
      const buyRes = pushAngeEdge(
        'exalted',
        rec.id,
        rec.buyFromExRate,
        rec.hourlyVolumeEx,
        'live'
      );
      if (buyRes.added) {
        overviewFallbackEdges++;
        dualSideEdges++;
      }
      const sellRes = pushAngeEdge(
        rec.id,
        'exalted',
        rec.sellToExRate,
        rec.hourlyVolumeEx,
        'live'
      );
      if (sellRes.added) {
        overviewFallbackEdges++;
        dualSideEdges++;
      }
    } else {
      const buyRate = (1 / rec.refPriceEx) * (1 - DEFAULT_SPREAD);
      const sellRate = rec.refPriceEx * (1 - DEFAULT_SPREAD);
      if (pushAngeEdge('exalted', rec.id, buyRate, rec.hourlyVolumeEx, 'live').added) {
        overviewFallbackEdges++;
      }
      if (pushAngeEdge(rec.id, 'exalted', sellRate, rec.hourlyVolumeEx, 'live').added) {
        overviewFallbackEdges++;
      }
    }

    // Divine hub edges ONLY when independent pair quotes exist on the overview record
    if (
      divineRec &&
      rec.id !== 'divine' &&
      rec.buyFromDivRate &&
      rec.sellToDivRate &&
      rec.buyFromDivRate > 0 &&
      rec.sellToDivRate > 0
    ) {
      const volDiv = Math.min(rec.hourlyVolumeEx, divineRec.hourlyVolumeEx);
      if (pushAngeEdge('divine', rec.id, rec.buyFromDivRate, volDiv, 'live').added) {
        overviewFallbackEdges++;
        dualSideEdges++;
      }
      if (pushAngeEdge(rec.id, 'divine', rec.sellToDivRate, volDiv, 'live').added) {
        overviewFallbackEdges++;
        dualSideEdges++;
      }
    }
  }

  return {
    items,
    edges,
    realPairEdges,
    dualSideEdges,
    overviewFallbackEdges,
    synthesizedEdges,
    goldFeesMatchedCount,
  };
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

    const trimmed: UpstreamSamplePayloads = {
      ...(payloads.indexStateSample
        ? {
            indexStateSample: {
              ...payloads.indexStateSample,
              economyLeagues: payloads.indexStateSample.economyLeagues.slice(0, 2),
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
      ...(payloads.detailsProbe
        ? { detailsProbe: { ...payloads.detailsProbe } }
        : {}),
    };

    if (JSON.stringify(trimmed).length <= maxBytes) {
      return trimmed;
    }

    if (trimmed.detailsProbe && trimmed.detailsProbe.sample !== undefined) {
      const rawStr = JSON.stringify(trimmed.detailsProbe.sample);
      const budget = Math.max(400, maxBytes - 1100);
      if (rawStr.length > budget) {
        trimmed.detailsProbe = {
          ...trimmed.detailsProbe,
          sample: `${rawStr.slice(0, budget)}…[truncated]`,
        };
      }
    }

    if (JSON.stringify(trimmed).length <= maxBytes) {
      return trimmed;
    }

    // Last resort: drop indexStateSample to preserve detailsProbe + overviewSample under cap
    const minimal: UpstreamSamplePayloads = {
      ...(trimmed.overviewSample ? { overviewSample: trimmed.overviewSample } : {}),
      ...(trimmed.detailsProbe ? { detailsProbe: trimmed.detailsProbe } : {}),
    };
    if (JSON.stringify(minimal).length <= maxBytes) {
      return minimal;
    }

    if (minimal.detailsProbe && minimal.detailsProbe.sample !== undefined) {
      const rawStr =
        typeof minimal.detailsProbe.sample === 'string'
          ? minimal.detailsProbe.sample
          : JSON.stringify(minimal.detailsProbe.sample);
      minimal.detailsProbe = {
        ...minimal.detailsProbe,
        sample: `${rawStr.slice(0, Math.max(200, maxBytes - 900))}…[truncated]`,
      };
    }
    return minimal;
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
  exPerPrimary: number;
}> {
  let overviewSample: OverviewSample | undefined;
  let exPerPrimary = 1;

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
        exPerPrimary = extractExPerPrimary(res.data);
      }

      const records = parsePoeNinjaCategory(res.data, category, upstream);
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
  return { records: all, overviewSample, exPerPrimary };
}

async function fetchDetailsPairsForTopItems(
  league: string,
  records: ParsedUpstreamRecord[],
  exPerPrimary: number
): Promise<{
  realPairs: ParsedRealPair[];
  detailsFetchedCount: number;
  detailsSucceededCount: number;
  stalePairsSkipped: number;
  outlierPairsSkipped: number;
  detailsProbe?: DetailsProbeSample;
}> {
  const merged = mergeUpstreamRecords(records);
  const targets = selectTopLiquidForDetails(records, DETAILS_TARGET_LIMIT);

  if (targets.length === 0) {
    return {
      realPairs: [],
      detailsFetchedCount: 0,
      detailsSucceededCount: 0,
      stalePairsSkipped: 0,
      outlierPairsSkipped: 0,
    };
  }

  // Build O(1) lookup from poeNinjaId, detailsId, canonical id, and lowercase name -> canonical id
  const canonicalIdLookup = new Map<string, string>();
  for (const rec of merged.values()) {
    canonicalIdLookup.set(rec.id.toLowerCase(), rec.id);
    canonicalIdLookup.set(rec.name.toLowerCase(), rec.id);
    if (rec.poeNinjaId) {
      canonicalIdLookup.set(rec.poeNinjaId.toLowerCase(), rec.id);
    }
    if (rec.detailsId) {
      canonicalIdLookup.set(rec.detailsId.toLowerCase(), rec.id);
    }
  }

  const realPairs: ParsedRealPair[] = [];
  let detailsFetchedCount = 0;
  let detailsSucceededCount = 0;
  let stalePairsSkipped = 0;
  let outlierPairsSkipped = 0;
  let firstSuccessProbe: DetailsProbeSample | undefined;
  let firstFailureProbe: DetailsProbeSample | undefined;

  for (let i = 0; i < targets.length; i += DETAILS_BATCH_SIZE) {
    const batch = targets.slice(i, i + DETAILS_BATCH_SIZE);
    const settled = await Promise.allSettled(
      batch.map(async (rec) => {
        const url = `https://poe.ninja/poe2/api/economy/exchange/current/details?league=${encodeURIComponent(
          league
        )}&type=${encodeURIComponent(rec.overviewType!)}&id=${encodeURIComponent(
          rec.detailsId!
        )}`;
        const res = await fetchJsonWithTimeout(url, DETAILS_TIMEOUT_MS);
        return { rec, url, res };
      })
    );

    for (const outcome of settled) {
      detailsFetchedCount++;
      if (outcome.status !== 'fulfilled') {
        if (!firstFailureProbe) {
          firstFailureProbe = {
            url: 'details',
            status: 'error',
            topKeys: [],
            sample: null,
            error: 'Details batch request rejected',
          };
        }
        continue;
      }

      const { rec, url, res } = outcome.value;
      if (res.data) {
        detailsSucceededCount++;
        if (!firstSuccessProbe) {
          const { topKeys, sample } = summarizeDetailsPayload(res.data);
          firstSuccessProbe = {
            url,
            status: res.status,
            topKeys,
            sample,
          };
        }
        try {
          const parsedResult = parsePoeNinjaDetailsPairs(
            res.data,
            rec,
            merged,
            canonicalIdLookup,
            exPerPrimary
          );
          realPairs.push(...parsedResult.pairs);
          stalePairsSkipped += parsedResult.stalePairsSkipped;
          outlierPairsSkipped += parsedResult.outlierPairsSkipped;
        } catch {
          // Isolate malformed individual details payloads cleanly
        }
      } else if (!firstFailureProbe) {
        firstFailureProbe = {
          url,
          status: res.status,
          topKeys: [],
          sample: null,
          error: res.error,
        };
      }
    }
  }

  return {
    realPairs,
    detailsFetchedCount,
    detailsSucceededCount,
    stalePairsSkipped,
    outlierPairsSkipped,
    detailsProbe: firstSuccessProbe ?? firstFailureProbe,
  };
}

async function fetchIndexStateSample(): Promise<IndexStateSample | undefined> {
  const indexUrl = 'https://poe.ninja/poe2/api/data/index-state';
  try {
    const res = await fetchJsonWithTimeout(indexUrl, PROBE_TIMEOUT_MS);
    if (res.data) {
      const parsed = parsePoeNinjaIndexStateLeagues(res.data);
      return {
        url: indexUrl,
        status: res.status,
        topKeys: parsed.rawLeaguesSample.topKeys,
        economyLeagues: parsed.rawLeaguesSample.economyLeagues,
      };
    }
    return {
      url: indexUrl,
      status: res.status,
      topKeys: [],
      economyLeagues: [],
      error: res.error,
    };
  } catch {
    return undefined;
  }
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

  const { records, overviewSample, exPerPrimary } = await fetchFromPoeNinja(
    league,
    endpointResults
  );

  const fetchedAt = new Date().toISOString();

  if (records.length === 0) {
    const indexStateSample = await fetchIndexStateSample();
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
        realPairEdges: 0,
        overviewFallbackEdges: 0,
        detailsFetchedCount: 0,
        detailsSucceededCount: 0,
        stalePairsSkipped: 0,
        outlierPairsSkipped: 0,
        synthesizedEdges: 0,
        elapsedMs: Date.now() - startedAt,
        samplePayloads: capSamplePayloads({ indexStateSample, overviewSample }),
      },
    });
    return;
  }

  // Fetch real independent ANGE pairs via detailsId + live poe2db per-item Gold fees in parallel
  let realPairs: ParsedRealPair[] = [];
  let detailsFetchedCount = 0;
  let detailsSucceededCount = 0;
  let stalePairsSkipped = 0;
  let outlierPairsSkipped = 0;
  let detailsProbe: DetailsProbeSample | undefined;

  const [detailsOutcome, poe2dbOutcome] = await Promise.all([
    fetchDetailsPairsForTopItems(league, records, exPerPrimary).catch(
      () => null
    ),
    fetchPoe2dbGoldFees().catch(() => ({
      source: 'fallback' as const,
      fees: {} as Record<string, number>,
      parsedCount: 0,
      fetchedAt,
      error: 'poe2db fetch failed',
    })),
  ]);

  if (detailsOutcome) {
    realPairs = detailsOutcome.realPairs;
    detailsFetchedCount = detailsOutcome.detailsFetchedCount;
    detailsSucceededCount = detailsOutcome.detailsSucceededCount;
    stalePairsSkipped = detailsOutcome.stalePairsSkipped;
    outlierPairsSkipped = detailsOutcome.outlierPairsSkipped;
    detailsProbe = detailsOutcome.detailsProbe;
  }

  const samplePayloads = capSamplePayloads({
    overviewSample,
    detailsProbe,
  });

  const {
    items,
    edges,
    realPairEdges,
    dualSideEdges,
    overviewFallbackEdges,
    synthesizedEdges,
    goldFeesMatchedCount,
  } = buildLiveGraph(records, fetchedAt, realPairs, poe2dbOutcome.fees);

  const goldFeesMeta: GoldFeesMeta = {
    source: poe2dbOutcome.source,
    parsedCount: poe2dbOutcome.parsedCount,
    matchedItemsCount: goldFeesMatchedCount,
    totalItems: items.length,
    fetchedAt: poe2dbOutcome.fetchedAt,
    ...(poe2dbOutcome.error ? { error: poe2dbOutcome.error } : {}),
  };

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
      realPairEdges,
      overviewFallbackEdges,
      detailsFetchedCount,
      detailsSucceededCount,
      stalePairsSkipped,
      outlierPairsSkipped,
      synthesizedEdges,
      elapsedMs: Date.now() - startedAt,
      samplePayloads,
      goldFeesMeta,
    },
  };

  res.status(200).json(responseBody);
}
