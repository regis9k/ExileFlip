import type { Item } from '../types/market';

export interface TradeSearchParams {
  haveItem: Item;
  wantItem: Item;
  spendAmount: number;
  receiveAmount: number;
  minStock: number;
  giveRatio: number;
  getRatio: number;
}

export interface TradeSearchResult {
  url: string;
  querySummary: string;
  copiedToClipboard: boolean;
}

const POE2_EXCHANGE_URL = 'https://www.pathofexile.com/trade2/exchange';

/**
 * Stage 1 adapter: copies formatted bulk trade query summary to clipboard
 * and opens PoE 2 Bulk Exchange via a safe anchor link (avoiding window.open).
 * Structured to swap to `POST /api/trade-link` in Stage 3.
 */
export async function openTradeSearch(
  params: TradeSearchParams
): Promise<TradeSearchResult> {
  const querySummary = [
    `[PoE 2 Bulk Exchange]`,
    `Want: ${params.wantItem.name} (min. stock: ${params.minStock})`,
    `Have: ${params.haveItem.name}`,
    `Target Ratio: Give ${params.giveRatio} ${params.haveItem.shortName} : Get ${params.getRatio} ${params.wantItem.shortName}`,
    `Order Size: Spend ${params.spendAmount} ${params.haveItem.shortName} -> Receive ${params.receiveAmount} ${params.wantItem.shortName}`,
  ].join(' | ');

  let copiedToClipboard = false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(querySummary);
      copiedToClipboard = true;
    }
  } catch {
    copiedToClipboard = false;
  }

  // Open via synthetic anchor tag with rel="noopener noreferrer" (avoids window.open)
  try {
    if (typeof document !== 'undefined') {
      const link = document.createElement('a');
      link.href = POE2_EXCHANGE_URL;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  } catch {
    // No-op in non-DOM test environments
  }

  return {
    url: POE2_EXCHANGE_URL,
    querySummary,
    copiedToClipboard,
  };
}
