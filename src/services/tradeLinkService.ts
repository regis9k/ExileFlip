import {
  resolvePoe2TradeTag,
  type TradeTagInput,
} from '../data/poeTradeTags';
import type { Item, TradeLinkResponse } from '../types/market';

export interface TradeLinkRequestParams {
  league: string;
  wantName: string;
  wantId?: string;
  haveName: string;
  haveId?: string;
  minStock: number;
}

export interface DirectTradeUrlParams {
  league: string;
  haveItem: TradeTagInput;
  wantItem: TradeTagInput;
  minStock: number;
}

export interface DirectTradeUrlResult {
  url: string;
  haveTag: string;
  wantTag: string;
  minStock: number;
  payload: {
    exchange: {
      status: { option: 'online' };
      have: string[];
      want: string[];
      minimum: number;
    };
  };
}

export interface TradeSearchParams {
  league: string;
  haveItem: Item;
  wantItem: Item;
  minStock: number;
}

export interface TradeSearchResult {
  url: string;
  haveTag: string;
  wantTag: string;
  minStock: number;
}

export function buildLeagueExchangeUrl(league: string): string {
  const cleanLeague = league.trim() || 'Forbidden Rites';
  return `https://www.pathofexile.com/trade2/exchange/${encodeURIComponent(
    cleanLeague
  )}`;
}

/**
 * Builds a direct inline-query PoE 2 Bulk Exchange URL (`?q=<encodedJSON>`)
 * directly in the browser — bypassing Vercel/Cloudflare 403 with zero latency.
 */
export function buildDirectTradeUrl(
  params: DirectTradeUrlParams
): DirectTradeUrlResult {
  const cleanLeague = params.league.trim() || 'Forbidden Rites';
  const haveTag = resolvePoe2TradeTag(params.haveItem);
  const wantTag = resolvePoe2TradeTag(params.wantItem);
  const safeMinStock = Number.isFinite(params.minStock)
    ? Math.max(1, Math.floor(params.minStock))
    : 1;

  const payload = {
    exchange: {
      status: { option: 'online' as const },
      have: [haveTag],
      want: [wantTag],
      minimum: safeMinStock,
    },
  };

  const url = `https://www.pathofexile.com/trade2/exchange/${encodeURIComponent(
    cleanLeague
  )}?q=${encodeURIComponent(JSON.stringify(payload))}`;

  return {
    url,
    haveTag,
    wantTag,
    minStock: safeMinStock,
    payload,
  };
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
 * Opens a pre-filtered PoE 2 Bulk Exchange search URL synchronously on user click
 * via synthetic `<a target="_blank" rel="noopener noreferrer">` (avoids popup blockers
 * and Cloudflare 403 from server IPs).
 */
export function openTradeSearch(params: TradeSearchParams): TradeSearchResult {
  const built = buildDirectTradeUrl({
    league: params.league,
    haveItem: params.haveItem,
    wantItem: params.wantItem,
    minStock: params.minStock,
  });

  openExternalAnchor(built.url);

  return {
    url: built.url,
    haveTag: built.haveTag,
    wantTag: built.wantTag,
    minStock: built.minStock,
  };
}

/**
 * Server Probe helper (used by Dev Diagnostics console to test Vercel -> GGG Trade API).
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
