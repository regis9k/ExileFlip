import {
  getLiveStaticTradeTagsCount,
  parseGggStaticTagsPayload,
  setLiveStaticTradeTags,
} from '../data/poeTradeTags';
import {
  getCachedStaticTags,
  saveCachedStaticTags,
  STATIC_TAGS_TTL_MS,
} from './cacheDb';

export const BRIDGE_CHANNEL = 'EXILEFLIP_BRIDGE';

export interface BridgeStatus {
  connected: boolean;
  version: string | null;
  lastPongAt: string | null;
}

export interface BridgeExchangePayload {
  query: {
    status: { option: 'online' };
    have: string[];
    want: string[];
    minimum: number;
  };
  sort: {
    have: 'asc';
  };
  engine: 'new';
}

export interface BridgeExchangeResponse {
  ok: boolean;
  status: number;
  data: unknown;
  responseHeaders: string;
  error?: string;
}

export interface BridgeStaticTagsResponse {
  ok: boolean;
  status: number;
  data: unknown;
  tagCount: number;
  fromCache?: boolean;
  error?: string;
}

interface PendingRequest {
  expectedType: 'STATIC_TAGS_RESULT' | 'EXCHANGE_RESULT';
  resolve: (msg: Record<string, unknown>) => void;
  timer: ReturnType<typeof setTimeout>;
}

type StatusListener = (status: BridgeStatus) => void;

let currentStatus: BridgeStatus = {
  connected: false,
  version: null,
  lastPongAt: null,
};

let listenerInstalled = false;
let reqCounter = 0;
const pendingRequests = new Map<string, PendingRequest>();
const statusListeners = new Set<StatusListener>();
let activePingResolvers: Array<(status: BridgeStatus) => void> = [];

function emitStatus(next: BridgeStatus): void {
  currentStatus = next;
  for (const listener of statusListeners) {
    try {
      listener(currentStatus);
    } catch {
      // Ignore subscriber errors
    }
  }
}

function handleWindowMessage(event: MessageEvent): void {
  if (typeof window === 'undefined') return;
  if (event.origin !== window.location.origin) return;
  if (event.source !== window) return;

  const data = event.data;
  if (!data || typeof data !== 'object') return;
  const msg = data as Record<string, unknown>;
  if (msg.channel !== BRIDGE_CHANNEL) return;

  if (msg.type === 'PONG') {
    const version =
      typeof msg.version === 'string' && msg.version.trim().length > 0
        ? msg.version.trim()
        : '1.0.0';
    const next: BridgeStatus = {
      connected: true,
      version,
      lastPongAt: new Date().toISOString(),
    };
    emitStatus(next);
    if (activePingResolvers.length > 0) {
      const resolvers = activePingResolvers;
      activePingResolvers = [];
      for (const resolve of resolvers) {
        resolve(next);
      }
    }
    return;
  }

  if (
    (msg.type === 'STATIC_TAGS_RESULT' || msg.type === 'EXCHANGE_RESULT') &&
    typeof msg.requestId === 'string'
  ) {
    const pending = pendingRequests.get(msg.requestId);
    if (pending && pending.expectedType === msg.type) {
      clearTimeout(pending.timer);
      pendingRequests.delete(msg.requestId);
      pending.resolve(msg);
    }
  }
}

export function ensureBridgeListener(): void {
  if (listenerInstalled || typeof window === 'undefined') return;
  window.addEventListener('message', handleWindowMessage);
  listenerInstalled = true;
}

export function getBridgeStatus(): BridgeStatus {
  return currentStatus;
}

export function subscribeBridgeStatus(listener: StatusListener): () => void {
  ensureBridgeListener();
  statusListeners.add(listener);
  listener(currentStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

export function pingTradeBridge(timeoutMs = 1000): Promise<BridgeStatus> {
  if (typeof window === 'undefined') {
    return Promise.resolve({
      connected: false,
      version: null,
      lastPongAt: null,
    });
  }
  ensureBridgeListener();

  return new Promise((resolve) => {
    let settled = false;
    const finish = (status: BridgeStatus) => {
      if (settled) return;
      settled = true;
      resolve(status);
    };

    const timer = setTimeout(() => {
      activePingResolvers = activePingResolvers.filter((fn) => fn !== onPong);
      if (!settled) {
        const offline: BridgeStatus = {
          connected: false,
          version: null,
          lastPongAt: currentStatus.lastPongAt,
        };
        emitStatus(offline);
        finish(offline);
      }
    }, timeoutMs);

    const onPong = (status: BridgeStatus) => {
      clearTimeout(timer);
      finish(status);
    };

    activePingResolvers.push(onPong);
    window.postMessage(
      { channel: BRIDGE_CHANNEL, type: 'PING' },
      window.location.origin
    );
  });
}

function nextRequestId(prefix: string): string {
  reqCounter += 1;
  return `${prefix}_${Date.now()}_${reqCounter}`;
}

function sendBridgeRequest(
  payload: Record<string, unknown>,
  expectedType: 'STATIC_TAGS_RESULT' | 'EXCHANGE_RESULT',
  timeoutMs = 18000
): Promise<Record<string, unknown>> {
  if (typeof window === 'undefined') {
    return Promise.resolve({
      ok: false,
      status: 0,
      data: null,
      responseHeaders: '',
      error: 'Browser window unavailable',
    });
  }
  ensureBridgeListener();

  const requestId = nextRequestId(expectedType.toLowerCase());

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingRequests.delete(requestId);
      resolve({
        ok: false,
        status: 0,
        data: null,
        responseHeaders: '',
        error: 'Bridge request timed out — verify Tampermonkey userscript is active',
      });
    }, timeoutMs);

    pendingRequests.set(requestId, {
      expectedType,
      resolve,
      timer,
    });

    window.postMessage(
      {
        channel: BRIDGE_CHANNEL,
        ...payload,
        requestId,
      },
      window.location.origin
    );
  });
}

/**
 * Hydrates cached GGG static exchange tags from IndexedDB (24h TTL) into the tag resolver.
 */
export async function hydrateCachedStaticTags(): Promise<{
  count: number;
  fetchedAt: string | null;
}> {
  const cached = await getCachedStaticTags(STATIC_TAGS_TTL_MS);
  if (cached && cached.tags && Object.keys(cached.tags).length > 0) {
    const count = setLiveStaticTradeTags(cached.tags);
    return { count, fetchedAt: cached.fetchedAt };
  }
  return { count: getLiveStaticTradeTagsCount(), fetchedAt: null };
}

/**
 * Syncs official GGG PoE 2 static exchange tags via the browser bridge,
 * reusing the 24h IndexedDB cache unless `forceRefresh` is true.
 */
export async function syncStaticTagsViaBridge(
  forceRefresh = false
): Promise<BridgeStaticTagsResponse> {
  if (!forceRefresh) {
    const cached = await getCachedStaticTags(STATIC_TAGS_TTL_MS);
    if (cached && cached.tags && Object.keys(cached.tags).length > 0) {
      const count = setLiveStaticTradeTags(cached.tags);
      return {
        ok: true,
        status: 200,
        data: cached.tags,
        tagCount: count,
        fromCache: true,
      };
    }
  }

  const raw = await sendBridgeRequest(
    { type: 'FETCH_STATIC_TAGS' },
    'STATIC_TAGS_RESULT',
    18000
  );

  const ok = Boolean(raw.ok);
  const status = typeof raw.status === 'number' ? raw.status : 0;
  const error = typeof raw.error === 'string' ? raw.error : undefined;

  if (!ok || !raw.data) {
    return {
      ok: false,
      status,
      data: raw.data ?? null,
      tagCount: getLiveStaticTradeTagsCount(),
      error: error ?? `Static tags fetch failed (HTTP ${status})`,
    };
  }

  const parsed = parseGggStaticTagsPayload(raw.data);
  const count = setLiveStaticTradeTags(parsed);
  if (count > 0) {
    await saveCachedStaticTags(parsed);
  }

  return {
    ok: count > 0,
    status,
    data: raw.data,
    tagCount: count,
    fromCache: false,
    error: count === 0 ? 'Static tags payload contained no entries' : undefined,
  };
}

/**
 * Sends a PoE 2 Bulk Exchange query (`POST /api/trade2/exchange/<league>`) via the browser bridge.
 */
export async function queryExchangeViaBridge(
  league: string,
  payload: BridgeExchangePayload
): Promise<BridgeExchangeResponse> {
  const raw = await sendBridgeRequest(
    {
      type: 'EXCHANGE_QUERY',
      league,
      payload,
    },
    'EXCHANGE_RESULT',
    18000
  );

  return {
    ok: Boolean(raw.ok),
    status: typeof raw.status === 'number' ? raw.status : 0,
    data: raw.data ?? null,
    responseHeaders:
      typeof raw.responseHeaders === 'string' ? raw.responseHeaders : '',
    error: typeof raw.error === 'string' ? raw.error : undefined,
  };
}
