import type { Item, TradeLinkResponse } from '../types/market';

export interface TradeLinkRequestParams {
  league: string;
  wantName: string;
  wantId?: string;
  haveName: string;
  haveId?: string;
  minStock: number;
}

export interface TradeSearchParams {
  league: string;
  haveItem: Item;
  wantItem: Item;
  spendAmount: number;
  receiveAmount: number;
  minStock: number;
  giveRatio: number;
  getRatio: number;
}

export interface TradeSearchResult {
  ok: boolean;
  usedPlanB: boolean;
  url: string;
  total?: number;
  blockedByCloudflare?: boolean;
  reason?: string;
  querySummary: string;
  copiedToClipboard: boolean;
}

export function buildLeagueExchangeUrl(league: string): string {
  const cleanLeague = league.trim() || 'Forbidden Rites';
  return `https://www.pathofexile.com/trade2/exchange/${encodeURIComponent(
    cleanLeague
  )}`;
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  let copied = false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {
    copied = false;
  }

  if (!copied && typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      copied = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch {
      copied = false;
    }
  }

  return copied;
}

function openExternalAnchor(url: string): void {
  try {
    if (typeof document !== 'undefined') {
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  } catch {
    // No-op in non-DOM environments
  }
}

/**
 * Calls serverless `POST /api/trade-link` to create a live PoE 2 Bulk Exchange search URL.
 * Gracefully handles local/AI Studio preview (HTML/404 response) and network errors.
 */
export async function requestTradeLink(
  params: TradeLinkRequestParams
): Promise<TradeLinkResponse> {
  const fallbackUrl = buildLeagueExchangeUrl(params.league);
  const safeMinStock = Math.max(1, Math.floor(params.minStock || 1));

  try {
    const response = await fetch('/api/trade-link', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        league: params.league,
        wantName: params.wantName,
        wantId: params.wantId,
        haveName: params.haveName,
        haveId: params.haveId,
        minStock: safeMinStock,
      }),
    });

    const contentType = response.headers.get('content-type') ?? '';
    if (!response.ok || !contentType.includes('application/json')) {
      return {
        ok: false,
        blockedByCloudflare: false,
        status: response.status,
        error: 'API unavailable (AI Studio / local preview)',
        fallbackUrl,
      };
    }

    const json = (await response.json()) as TradeLinkResponse;
    if (json && typeof json === 'object' && typeof json.ok === 'boolean') {
      return {
        ...json,
        fallbackUrl: json.fallbackUrl ?? fallbackUrl,
      };
    }

    return {
      ok: false,
      blockedByCloudflare: false,
      status: response.status,
      error: 'Invalid response from /api/trade-link',
      fallbackUrl,
    };
  } catch (err) {
    return {
      ok: false,
      blockedByCloudflare: false,
      status: 'error',
      error:
        err instanceof Error
          ? err.message
          : 'Network error calling /api/trade-link',
      fallbackUrl,
    };
  }
}

/**
 * Attempts to generate a direct pre-filtered PoE 2 Bulk Exchange URL via `/api/trade-link`.
 * - On `ok: true`: opens the live generated search URL via synthetic `<a target="_blank" rel="noopener noreferrer">`.
 * - On `ok: false` (Cloudflare block or preview unavailable): executes Plan B —
 *   copies the exact bulk filter summary to clipboard and opens the league Bulk Exchange page.
 */
export async function openTradeSearch(
  params: TradeSearchParams
): Promise<TradeSearchResult> {
  const safeMinStock = Math.max(1, Math.floor(params.minStock || 1));
  const querySummary = [
    `[PoE 2 Bulk Exchange — ${params.league}]`,
    `Want: ${params.wantItem.name} (min. stack: ${safeMinStock})`,
    `Have: ${params.haveItem.name}`,
    `Target Ratio: Give ${params.giveRatio} ${params.haveItem.shortName} : Get ${params.getRatio} ${params.wantItem.shortName}`,
    `Order Size: Spend ${params.spendAmount} ${params.haveItem.shortName} -> Receive ${params.receiveAmount} ${params.wantItem.shortName}`,
  ].join(' | ');

  const apiRes = await requestTradeLink({
    league: params.league,
    wantName: params.wantItem.name,
    wantId: params.wantItem.detailsId ?? params.wantItem.poeNinjaId ?? params.wantItem.id,
    haveName: params.haveItem.name,
    haveId: params.haveItem.detailsId ?? params.haveItem.poeNinjaId ?? params.haveItem.id,
    minStock: safeMinStock,
  });

  if (apiRes.ok && apiRes.url) {
    openExternalAnchor(apiRes.url);
    return {
      ok: true,
      usedPlanB: false,
      url: apiRes.url,
      total: apiRes.total,
      querySummary,
      copiedToClipboard: false,
    };
  }

  // Plan B fallback: copy bulk filter summary + open league Bulk Exchange page
  const copiedToClipboard = await copyTextWithFallback(querySummary);
  const fallbackUrl = apiRes.fallbackUrl ?? buildLeagueExchangeUrl(params.league);
  openExternalAnchor(fallbackUrl);

  return {
    ok: false,
    usedPlanB: true,
    url: fallbackUrl,
    blockedByCloudflare: apiRes.blockedByCloudflare,
    reason: apiRes.error,
    querySummary,
    copiedToClipboard,
  };
}
