import type {
  EndpointDiagnostic,
  Item,
  ItemCategory,
  MarketDiagnostics,
  MarketEdge,
  SnapshotSource,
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

const USER_AGENT = 'ExileFlip/1.001 (PoE2 Arbitrage Radar)';
const REQUEST_TIMEOUT_MS = 8000;
const FALLBACK_LEAGUES = [
  'Rise of the Abyssal',
  'Dawn of the Hunt',
  'Standard',
];

const POENINJA_CATEGORIES: Array<{ upstream: string; category: ItemCategory }> = [
  { upstream: 'Currency', category: 'currency' },
  { upstream: 'Fragments', category: 'fragments' },
  { upstream: 'Essences', category: 'essences' },
  { upstream: 'Omens', category: 'omens' },
  { upstream: 'Delirium', category: 'distilled' },
  { upstream: 'Catalysts', category: 'catalysts' },
  { upstream: 'SoulCores', category: 'runes' },
  { upstream: 'Runes', category: 'runes' },
];

const POE2SCOUT_CATEGORIES: Array<{ upstream: string; category: ItemCategory }> = [
  { upstream: 'currency', category: 'currency' },
  { upstream: 'essences', category: 'essences' },
  { upstream: 'omens', category: 'omens' },
  { upstream: 'catalysts', category: 'catalysts' },
  { upstream: 'delirium', category: 'distilled' },
  { upstream: 'fragments', category: 'fragments' },
  { upstream: 'ultimatum', category: 'runes' },
  { upstream: 'runes', category: 'runes' },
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
        // Check best semi-convergent within maxDenom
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

  return normalized
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'item_unknown';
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

export function inferCategory(name: string, fallbackCategory: ItemCategory): ItemCategory {
  const lower = name.toLowerCase();
  if (BASE_CURRENCY_META[lower]) return 'currency';
  if (lower.includes('essence')) return 'essences';
  if (lower.includes('omen')) return 'omens';
  if (lower.includes('catalyst')) return 'catalysts';
  if (lower.includes('distilled')) return 'distilled';
  if (lower.includes('soul core') || lower.includes('rune')) return 'runes';
  if (
    lower.includes('fragment') ||
    lower.includes('breachstone') ||
    lower.includes('simulacrum') ||
    lower.includes('audience') ||
    lower.includes('tablet') ||
    lower.includes('splinter')
  ) {
    return 'fragments';
  }
  return fallbackCategory;
}

function estimateGoldFee(name: string, category: ItemCategory, refPriceEx: number): number {
  const lower = name.trim().toLowerCase();
  if (BASE_CURRENCY_META[lower]) {
    return BASE_CURRENCY_META[lower].defaultGoldFeePerUnit;
  }
  const base = CATEGORY_DEFAULT_GOLD[category] ?? 100;
  if (!Number.isFinite(refPriceEx) || refPriceEx <= 0) return base;
  return Math.max(10, Math.min(25000, Math.round(base * Math.max(0.5, Math.min(6, Math.sqrt(refPriceEx / 10))))));
}

export interface ParsedUpstreamRecord {
  id: string;
  name: string;
  category: ItemCategory;
  refPriceEx: number;
  hourlyVolumeEx: number;
  /** Optional explicit dual-side rates against Exalted hub */
  buyFromExRate?: number; // Exalted -> Item (items received per 1 Ex)
  sellToExRate?: number; // Item -> Exalted (Ex received per 1 Item)
  /** Optional explicit dual-side rates against Divine hub */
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

  // Lookup map from item id -> human name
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

    // Dual-side pay / receive handling (classic poe.ninja exchange lines)
    // In poe.ninja:
    //   receive.value = primary units received when selling 1 Item (Item -> Primary)
    //   pay.value     = item units received when paying 1 Primary (Primary -> Item)
    //   (or pay.value = primary units per item if inverted; detect via magnitude vs primaryValue)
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
      // Sell 1 Item -> receiveVal primary units -> receiveVal * primaryToEx Ex
      sellToExRate = receiveVal * primaryToEx;
      // Pay 1 Primary -> payVal Item units => 1 Ex -> (payVal / primaryToEx) Item units
      // Guard: if payVal is expressed as primary/item (close to receiveVal), invert appropriately
      const directBuyCostEx = primaryToEx / payVal;
      const ratioDirect = Math.abs(directBuyCostEx - sellToExRate) / Math.max(sellToExRate, 1e-6);
      const invertedBuyCostEx = payVal * primaryToEx;
      const ratioInv = Math.abs(invertedBuyCostEx - sellToExRate) / Math.max(sellToExRate, 1e-6);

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

    // Volume estimation (Ex/h)
    let hourlyVolumeEx = 0;
    if (typeof line.volumePrimaryValue === 'number' && line.volumePrimaryValue > 0) {
      hourlyVolumeEx = (line.volumePrimaryValue * primaryToEx) / 24;
    } else {
      const count =
        (line.receive?.count ?? 0) + (line.pay?.count ?? 0);
      hourlyVolumeEx = count > 0 ? Math.max(25, count * refPriceEx * 0.8) : Math.max(60, refPriceEx * 4);
    }

    parsed.push({
      id,
      name: rawName.trim(),
      category,
      refPriceEx,
      hourlyVolumeEx: Math.max(1, Math.round(hourlyVolumeEx)),
      buyFromExRate,
      sellToExRate,
    });
  }

  return parsed;
}

interface RawScoutItem {
  text?: string;
  name?: string;
  apiId?: string;
  currentPrice?: number;
  priceLogs?: Array<{ price?: number; quantity?: number; volume?: number }>;
  volume?: number;
}

export function parsePoe2ScoutCategory(
  payload: unknown,
  fallbackCategory: ItemCategory
): ParsedUpstreamRecord[] {
  let rawList: RawScoutItem[] = [];
  if (Array.isArray(payload)) {
    rawList = payload as RawScoutItem[];
  } else if (payload && typeof payload === 'object') {
    const obj = payload as { items?: unknown; data?: unknown };
    if (Array.isArray(obj.items)) rawList = obj.items as RawScoutItem[];
    else if (Array.isArray(obj.data)) rawList = obj.data as RawScoutItem[];
  }

  const parsed: ParsedUpstreamRecord[] = [];
  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object') continue;
    const name = (raw.text ?? raw.name ?? '').trim();
    if (!name) continue;
    const id = slugifyItemId(name);
    const price = id === 'exalted' ? 1 : Number(raw.currentPrice ?? 0);
    if (!Number.isFinite(price) || price <= 0) continue;

    let volUnitsPer24h = 0;
    if (Array.isArray(raw.priceLogs) && raw.priceLogs.length > 0) {
      for (const log of raw.priceLogs) {
        const q = Number(log?.quantity ?? log?.volume ?? 0);
        if (Number.isFinite(q) && q > 0) volUnitsPer24h += q;
      }
    } else if (typeof raw.volume === 'number' && raw.volume > 0) {
      volUnitsPer24h = raw.volume;
    }

    const hourlyVolumeEx =
      volUnitsPer24h > 0
        ? Math.max(10, Math.round((volUnitsPer24h * price) / 24))
        : Math.max(50, Math.round(price * 5));

    parsed.push({
      id,
      name,
      category: inferCategory(name, fallbackCategory),
      refPriceEx: price,
      hourlyVolumeEx,
    });
  }

  return parsed;
}

export function buildLiveGraph(
  records: ParsedUpstreamRecord[],
  fetchedAt: string
): { items: Item[]; edges: MarketEdge[]; dualSideEdges: number } {
  // Merge duplicate item records by canonical ID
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
      defaultGoldFeePerUnit: estimateGoldFee(rec.name, rec.category, rec.refPriceEx),
      refPriceEx: Number(rec.refPriceEx.toFixed(4)),
    });
  }

  const edges: MarketEdge[] = [];
  let dualSideEdges = 0;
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
  const chaosRec = merged.get('chaos');
  const DEFAULT_SPREAD = 0.015; // 1.5% realistic instant taker half-spread when only midpoint exists

  for (const rec of merged.values()) {
    if (rec.id === 'exalted') continue;

    // 1. Exalted hub edges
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

    // 2. Divine hub edges (for liquid/higher-value items so multi-step Ex <-> Item <-> Div <-> Ex paths form)
    if (divineRec && rec.id !== 'divine' && rec.refPriceEx >= 4) {
      const volDiv = Math.min(rec.hourlyVolumeEx, divineRec.hourlyVolumeEx);
      const itemInDiv = rec.refPriceEx / divineRec.refPriceEx;
      const buyFromDiv =
        rec.buyFromDivRate ?? (1 / itemInDiv) * (1 - DEFAULT_SPREAD);
      const sellToDiv =
        rec.sellToDivRate ?? itemInDiv * (1 - DEFAULT_SPREAD);
      pushAlvaEdge('divine', rec.id, buyFromDiv, volDiv);
      pushAlvaEdge(rec.id, 'divine', sellToDiv, volDiv);
      if (rec.buyFromDivRate && rec.sellToDivRate) {
        dualSideEdges += 2;
      }
    }

    // 3. Chaos hub edges (for mid-tier liquid items)
    if (
      chaosRec &&
      rec.id !== 'chaos' &&
      rec.id !== 'divine' &&
      rec.hourlyVolumeEx >= 100 &&
      rec.refPriceEx >= 1 &&
      rec.refPriceEx <= 250
    ) {
      const volChaos = Math.min(rec.hourlyVolumeEx, chaosRec.hourlyVolumeEx);
      const itemInChaos = rec.refPriceEx / chaosRec.refPriceEx;
      pushAlvaEdge(
        'chaos',
        rec.id,
        (1 / itemInChaos) * (1 - DEFAULT_SPREAD),
        volChaos
      );
      pushAlvaEdge(
        rec.id,
        'chaos',
        itemInChaos * (1 - DEFAULT_SPREAD),
        volChaos
      );
    }
  }

  return { items, edges, dualSideEdges };
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<{ status: number | 'timeout' | 'error'; data?: unknown; error?: string }> {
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
    if (!contentType.includes('application/json') && !contentType.includes('text/plain')) {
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
  const url = 'https://poe2scout.com/api/leagues';
  const result = await fetchJsonWithTimeout(url, 6000);
  if (result.data && Array.isArray(result.data)) {
    const extracted = result.data
      .map((entry) => {
        if (typeof entry === 'string') return entry.trim();
        if (entry && typeof entry === 'object') {
          const obj = entry as { value?: string; label?: string; name?: string };
          return (obj.value ?? obj.label ?? obj.name ?? '').trim();
        }
        return '';
      })
      .filter((s) => s.length > 0 && s.length <= 64);

    if (extracted.length > 0) {
      const unique = Array.from(new Set(extracted));
      res.status(200).json({
        leagues: unique,
        defaultLeague: unique[0],
        source: 'poe2scout',
      });
      return;
    }
  }

  res.status(200).json({
    leagues: FALLBACK_LEAGUES,
    defaultLeague: FALLBACK_LEAGUES[0],
    source: 'fallback',
  });
}

async function fetchFromPoeNinja(
  league: string,
  endpointResults: EndpointDiagnostic[]
): Promise<ParsedUpstreamRecord[]> {
  const settled = await Promise.allSettled(
    POENINJA_CATEGORIES.map(async ({ upstream, category }) => {
      const url = `https://poe.ninja/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=${encodeURIComponent(upstream)}`;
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
  return all;
}

async function fetchFromPoe2Scout(
  league: string,
  endpointResults: EndpointDiagnostic[]
): Promise<ParsedUpstreamRecord[]> {
  const settled = await Promise.allSettled(
    POE2SCOUT_CATEGORIES.map(async ({ upstream, category }) => {
      const url = `https://poe2scout.com/api/items/currency/${encodeURIComponent(upstream)}?league=${encodeURIComponent(league)}`;
      const res = await fetchJsonWithTimeout(url);
      if (!res.data) {
        endpointResults.push({
          url,
          category: `poe2scout:${upstream}`,
          status: res.status,
          itemCount: 0,
          error: res.error,
        });
        return [] as ParsedUpstreamRecord[];
      }
      const records = parsePoe2ScoutCategory(res.data, category);
      endpointResults.push({
        url,
        category: `poe2scout:${upstream}`,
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
  return all;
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
  const rawProvider = (getQueryParam(req, 'provider') ?? 'auto').trim().toLowerCase();
  const provider =
    rawProvider === 'poeninja' || rawProvider === 'poe2scout'
      ? rawProvider
      : 'auto';

  const providerTried: string[] = [];
  const endpointResults: EndpointDiagnostic[] = [];
  let records: ParsedUpstreamRecord[] = [];
  let chosenSource: SnapshotSource = 'live-poeninja';

  if (provider === 'poeninja' || provider === 'auto') {
    providerTried.push('poeninja');
    const ninjaRecords = await fetchFromPoeNinja(league, endpointResults);
    if (ninjaRecords.length > 0) {
      records = ninjaRecords;
      chosenSource = 'live-poeninja';
    }
  }

  if (provider === 'poe2scout' || (provider === 'auto' && records.length < 5)) {
    providerTried.push('poe2scout');
    const scoutRecords = await fetchFromPoe2Scout(league, endpointResults);
    if (scoutRecords.length > 0) {
      if (records.length === 0) {
        records = scoutRecords;
        chosenSource = 'live-poe2scout';
      } else {
        // Enrich missing categories from poe2scout while keeping poe.ninja dual-side primary
        records = [...records, ...scoutRecords];
      }
    }
  }

  const fetchedAt = new Date().toISOString();

  if (records.length === 0) {
    res.status(502).json({
      error: 'All upstream PoE 2 market providers failed or returned empty data.',
      league,
      fetchedAt,
      diagnostics: {
        providerTried,
        endpointResults,
        totalRawItems: 0,
        mappedItems: 0,
        generatedEdges: 0,
        dualSideEdges: 0,
        elapsedMs: Date.now() - startedAt,
      },
    });
    return;
  }

  const { items, edges, dualSideEdges } = buildLiveGraph(records, fetchedAt);

  const responseBody: MarketSnapshotResponse = {
    source: chosenSource,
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
      elapsedMs: Date.now() - startedAt,
    },
  };

  res.status(200).json(responseBody);
}
