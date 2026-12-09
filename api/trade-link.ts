// Self-contained types (ZERO imports from ../src for isolated Vercel Node ESM serverless runtime)
export interface TradeOfferSample {
  id?: string;
  priceCurrency?: string;
  priceAmount?: number;
  stock?: number;
  account?: string;
}

export interface TradeLinkResponse {
  ok: boolean;
  url?: string;
  fallbackUrl?: string;
  id?: string;
  total?: number;
  status?: number | 'timeout' | 'error';
  blockedByCloudflare?: boolean;
  error?: string;
  resolvedWantTag?: string;
  resolvedHaveTag?: string;
  topOffersSample?: TradeOfferSample[];
}

// Lightweight structural interfaces (zero @vercel/node dependency)
export interface ApiRequest {
  method?: string;
  body?: unknown;
}

export interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
  end: (body?: string) => void;
}

export interface TradeLinkRequestBody {
  league?: string;
  wantName?: string;
  wantId?: string;
  haveName?: string;
  haveId?: string;
  minStock?: number;
}

const USER_AGENT = 'ExileFlip/1.012 (PoE2 Arbitrage Radar)';
const TRADE_TIMEOUT_MS = 8000;
const STATIC_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const STATIC_DATA_URL = 'https://www.pathofexile.com/api/trade2/data/static';

// Built-in PoE 2 exchange tag fallbacks if GGG static endpoint is blocked or unreachable
const FALLBACK_EXCHANGE_TAGS: Record<string, string> = {
  'exalted orb': 'exalted',
  exalted: 'exalted',
  'divine orb': 'divine',
  divine: 'divine',
  'chaos orb': 'chaos',
  chaos: 'chaos',
  'vaal orb': 'vaal',
  vaal: 'vaal',
  'regal orb': 'regal',
  regal: 'regal',
  'orb of alchemy': 'alch',
  alchemy: 'alch',
  alch: 'alch',
  'orb of annulment': 'annul',
  annul: 'annul',
  'orb of chance': 'chance',
  chance: 'chance',
  'orb of transmutation': 'transmute',
  transmute: 'transmute',
  'orb of augmentation': 'aug',
  augment: 'aug',
  aug: 'aug',
  'mirror of kalandra': 'mirror',
  mirror: 'mirror',
  'jeweller\'s orb': 'jewellers-orb',
  'greater jeweller\'s orb': 'greater-jewellers-orb',
  'perfect jeweller\'s orb': 'perfect-jewellers-orb',
  'gemcutter\'s prism': 'gcp',
  'glassblower\'s bauble': 'bauble',
  'artificer\'s orb': 'artificers-orb',
  'armourer\'s scrap': 'scrap',
  'blacksmith\'s whetstone': 'whetstone',
};

let cachedStaticTags: Map<string, string> | null = null;
let cachedStaticTagsAt = 0;

/**
 * Parses GGG `/api/trade2/data/static` payload into a normalized lowercase lookup map
 * (`entry.text.toLowerCase()` -> `entry.id`, plus `entry.id.toLowerCase()` -> `entry.id`).
 */
export function parseStaticTradeTags(payload: unknown): Map<string, string> {
  const map = new Map<string, string>();
  if (!payload || typeof payload !== 'object') return map;

  const result = (payload as { result?: unknown }).result;
  if (!Array.isArray(result)) return map;

  for (const group of result) {
    if (!group || typeof group !== 'object') continue;
    const entries = (group as { entries?: unknown }).entries;
    if (!Array.isArray(entries)) continue;

    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as { id?: unknown; text?: unknown };
      if (typeof rec.id !== 'string' || rec.id.trim().length === 0) continue;
      const tagId = rec.id.trim();
      map.set(tagId.toLowerCase(), tagId);
      if (typeof rec.text === 'string' && rec.text.trim().length > 0) {
        map.set(rec.text.trim().toLowerCase(), tagId);
      }
    }
  }

  return map;
}

/**
 * Resolves a PoE 2 item name/id into its GGG Trade2 bulk exchange tag.
 */
export function resolveExchangeTag(
  name: string | undefined,
  idHint: string | undefined,
  staticTags: Map<string, string> | null
): string {
  const normalizedName = (name ?? '').trim().toLowerCase();
  const normalizedHint = (idHint ?? '').trim().toLowerCase();

  if (staticTags && staticTags.size > 0) {
    if (normalizedName && staticTags.has(normalizedName)) {
      return staticTags.get(normalizedName)!;
    }
    if (normalizedHint && staticTags.has(normalizedHint)) {
      return staticTags.get(normalizedHint)!;
    }
    if (normalizedName) {
      const kebab = normalizedName
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      if (kebab && staticTags.has(kebab)) {
        return staticTags.get(kebab)!;
      }
    }
  }

  if (normalizedName && FALLBACK_EXCHANGE_TAGS[normalizedName]) {
    return FALLBACK_EXCHANGE_TAGS[normalizedName];
  }
  if (normalizedHint && FALLBACK_EXCHANGE_TAGS[normalizedHint]) {
    return FALLBACK_EXCHANGE_TAGS[normalizedHint];
  }

  if (normalizedHint) {
    return normalizedHint.replace(/_/g, '-');
  }

  return normalizedName
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'exalted';
}

export function buildTradeExchangePayload(
  wantTag: string,
  haveTag: string,
  minStock: number
): {
  query: {
    status: { option: 'online' };
    have: string[];
    want: string[];
    minimum: number;
  };
  sort: { have: 'asc' };
  engine: 'new';
} {
  const safeMin = Number.isFinite(minStock)
    ? Math.max(1, Math.floor(minStock))
    : 1;
  return {
    query: {
      status: { option: 'online' },
      have: [haveTag],
      want: [wantTag],
      minimum: safeMin,
    },
    sort: { have: 'asc' },
    engine: 'new',
  };
}

/**
 * Safely summarizes up to the first 3 offers from a GGG trade2 exchange response.
 */
export function summarizeTopOffers(resultField: unknown): TradeOfferSample[] {
  const samples: TradeOfferSample[] = [];
  if (!resultField) return samples;

  if (Array.isArray(resultField)) {
    for (const entry of resultField.slice(0, 3)) {
      if (typeof entry === 'string') {
        samples.push({ id: entry.slice(0, 32) });
      } else if (entry && typeof entry === 'object') {
        const parsed = extractSingleOfferSample(entry as Record<string, unknown>);
        if (parsed) samples.push(parsed);
      }
    }
    return samples;
  }

  if (typeof resultField === 'object') {
    for (const [id, val] of Object.entries(
      resultField as Record<string, unknown>
    ).slice(0, 3)) {
      if (val && typeof val === 'object') {
        const parsed = extractSingleOfferSample(
          val as Record<string, unknown>,
          id
        );
        if (parsed) samples.push(parsed);
      } else {
        samples.push({ id: id.slice(0, 32) });
      }
    }
  }

  return samples;
}

function extractSingleOfferSample(
  obj: Record<string, unknown>,
  fallbackId?: string
): TradeOfferSample | null {
  const listing =
    obj.listing && typeof obj.listing === 'object'
      ? (obj.listing as Record<string, unknown>)
      : undefined;
  const offers = Array.isArray(listing?.offers) ? listing.offers : [];
  const firstOffer =
    offers[0] && typeof offers[0] === 'object'
      ? (offers[0] as Record<string, unknown>)
      : undefined;
  const exchange =
    firstOffer?.exchange && typeof firstOffer.exchange === 'object'
      ? (firstOffer.exchange as Record<string, unknown>)
      : undefined;
  const item =
    firstOffer?.item && typeof firstOffer.item === 'object'
      ? (firstOffer.item as Record<string, unknown>)
      : undefined;
  const account =
    listing?.account && typeof listing.account === 'object'
      ? (listing.account as Record<string, unknown>)
      : undefined;

  const id =
    typeof obj.id === 'string'
      ? obj.id.slice(0, 32)
      : fallbackId
        ? fallbackId.slice(0, 32)
        : undefined;
  const priceCurrency =
    typeof exchange?.currency === 'string' ? exchange.currency : undefined;
  const priceAmount =
    typeof exchange?.amount === 'number' && Number.isFinite(exchange.amount)
      ? exchange.amount
      : undefined;
  const stock =
    typeof item?.stock === 'number' && Number.isFinite(item.stock)
      ? item.stock
      : undefined;
  const accountName =
    typeof account?.name === 'string' ? account.name.slice(0, 40) : undefined;

  if (!id && !priceCurrency && priceAmount === undefined && stock === undefined) {
    return null;
  }

  return {
    ...(id ? { id } : {}),
    ...(priceCurrency ? { priceCurrency } : {}),
    ...(priceAmount !== undefined ? { priceAmount } : {}),
    ...(stock !== undefined ? { stock } : {}),
    ...(accountName ? { account: accountName } : {}),
  };
}

async function getStaticTagsCached(): Promise<Map<string, string> | null> {
  const now = Date.now();
  if (cachedStaticTags && now - cachedStaticTagsAt < STATIC_CACHE_TTL_MS) {
    return cachedStaticTags;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TRADE_TIMEOUT_MS);
  try {
    const response = await fetch(STATIC_DATA_URL, {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!response.ok) return cachedStaticTags;
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) return cachedStaticTags;
    const data = await response.json();
    const parsed = parseStaticTradeTags(data);
    if (parsed.size > 0) {
      cachedStaticTags = parsed;
      cachedStaticTagsAt = now;
    }
    return cachedStaticTags;
  } catch {
    return cachedStaticTags;
  } finally {
    clearTimeout(timer);
  }
}

function parseRequestBody(rawBody: unknown): TradeLinkRequestBody {
  if (!rawBody) return {};
  if (typeof rawBody === 'string') {
    try {
      const parsed = JSON.parse(rawBody);
      return parsed && typeof parsed === 'object'
        ? (parsed as TradeLinkRequestBody)
        : {};
    } catch {
      return {};
    }
  }
  if (typeof rawBody === 'object') {
    return rawBody as TradeLinkRequestBody;
  }
  return {};
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method && req.method !== 'POST') {
    res.status(405).json({
      ok: false,
      error: 'Method Not Allowed. Use POST /api/trade-link.',
    });
    return;
  }

  const body = parseRequestBody(req.body);
  const league = (body.league ?? 'Forbidden Rites').trim().slice(0, 64) || 'Forbidden Rites';
  const fallbackUrl = `https://www.pathofexile.com/trade2/exchange/${encodeURIComponent(
    league
  )}`;

  const staticTags = await getStaticTagsCached();
  const resolvedWantTag = resolveExchangeTag(body.wantName, body.wantId, staticTags);
  const resolvedHaveTag = resolveExchangeTag(body.haveName, body.haveId, staticTags);
  const minStock =
    typeof body.minStock === 'number' && Number.isFinite(body.minStock)
      ? Math.max(1, Math.floor(body.minStock))
      : 1;

  const payload = buildTradeExchangePayload(
    resolvedWantTag,
    resolvedHaveTag,
    minStock
  );
  const exchangeEndpoint = `https://www.pathofexile.com/api/trade2/exchange/${encodeURIComponent(
    league
  )}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TRADE_TIMEOUT_MS);

  try {
    const response = await fetch(exchangeEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type') ?? '';
    const serverHeader = response.headers.get('server') ?? '';
    const cfRay = response.headers.get('cf-ray') ?? '';

    if (!response.ok || !contentType.includes('application/json')) {
      let bodySnippet = '';
      try {
        bodySnippet = (await response.text()).slice(0, 300);
      } catch {
        bodySnippet = '';
      }

      const lowerSnippet = bodySnippet.toLowerCase();
      const blockedByCloudflare =
        response.status === 403 ||
        response.status === 503 ||
        contentType.includes('text/html') ||
        lowerSnippet.includes('cloudflare') ||
        lowerSnippet.includes('just a moment') ||
        (serverHeader.toLowerCase().includes('cloudflare') &&
          (response.status === 403 || response.status === 429)) ||
        (Boolean(cfRay) && response.status === 403);

      const failBody: TradeLinkResponse = {
        ok: false,
        blockedByCloudflare,
        status: response.status,
        error: blockedByCloudflare
          ? `Blocked by Cloudflare / WAF (HTTP ${response.status})`
          : `GGG Trade API error (HTTP ${response.status} ${response.statusText || ''})`.trim(),
        fallbackUrl,
        resolvedWantTag,
        resolvedHaveTag,
      };
      res.status(200).json(failBody);
      return;
    }

    const json = (await response.json()) as {
      id?: unknown;
      total?: unknown;
      result?: unknown;
      error?: { message?: unknown };
    };

    if (typeof json.id !== 'string' || json.id.trim().length === 0) {
      const apiErrMsg =
        typeof json.error?.message === 'string'
          ? json.error.message
          : 'GGG Trade API returned no search ID';
      const failBody: TradeLinkResponse = {
        ok: false,
        blockedByCloudflare: false,
        status: response.status,
        error: apiErrMsg,
        fallbackUrl,
        resolvedWantTag,
        resolvedHaveTag,
      };
      res.status(200).json(failBody);
      return;
    }

    const queryId = json.id.trim();
    const total =
      typeof json.total === 'number' && Number.isFinite(json.total)
        ? json.total
        : 0;
    const topOffersSample = summarizeTopOffers(json.result);

    const okBody: TradeLinkResponse = {
      ok: true,
      url: `https://www.pathofexile.com/trade2/exchange/${encodeURIComponent(
        league
      )}/${encodeURIComponent(queryId)}`,
      id: queryId,
      total,
      status: 200,
      resolvedWantTag,
      resolvedHaveTag,
      topOffersSample,
    };
    res.status(200).json(okBody);
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'));
    const failBody: TradeLinkResponse = {
      ok: false,
      blockedByCloudflare: false,
      status: isAbort ? 'timeout' : 'error',
      error: isAbort
        ? `GGG Trade API timed out after ${TRADE_TIMEOUT_MS}ms`
        : err instanceof Error
          ? err.message
          : 'Network error calling GGG Trade API',
      fallbackUrl,
      resolvedWantTag,
      resolvedHaveTag,
    };
    res.status(200).json(failBody);
  } finally {
    clearTimeout(timer);
  }
}
