export type MarketType = 'ANGE' | 'TRADE';

export type ExecutionMode = 'INSTANT' | 'LIMIT';

export type MarketStrategy = 'HYBRID_MAX_1_TRADE' | 'ANGE_ONLY' | 'ANY';

export type GoldFeeSource = 'poe2db' | 'fallback';

export type SortField = 'profitPer1kGold' | 'netProfit' | 'realRoiPct' | 'totalGold' | 'bottleneckVolumeEx';

export type SortDirection = 'desc' | 'asc';

export type ItemCategory =
  | 'currency'
  | 'essences'
  | 'omens'
  | 'catalysts'
  | 'distilled'
  | 'fragments'
  | 'runes';

export const ALL_CATEGORIES: ItemCategory[] = [
  'currency',
  'essences',
  'omens',
  'catalysts',
  'distilled',
  'fragments',
  'runes',
];

export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  currency: 'Currency',
  essences: 'Essences',
  omens: 'Omens',
  catalysts: 'Catalysts',
  distilled: 'Distilled',
  fragments: 'Fragments',
  runes: 'Runes',
};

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

export type DataSourceMode = 'LIVE' | 'MOCK';

export type SnapshotSource = 'live-poeninja' | 'live-poe2scout' | 'mock';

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

export interface LastApiError {
  url: string;
  status: number | 'network' | 'invalid-json';
  snippet: string;
}

export interface MarketSnapshot {
  version: number;
  source: SnapshotSource;
  league: string;
  updatedAt: string;
  fetchedAt?: string;
  isFallback?: boolean;
  statusReason?: string;
  lastApiError?: LastApiError;
  items: Item[];
  edges: MarketEdge[];
  apiDiagnostics?: MarketDiagnostics;
}

export interface LeagueListResponse {
  leagues: string[];
  defaultLeague: string;
  source: string;
  rawLeaguesSample?: unknown;
}

export interface StepOverride {
  give?: number;
  get?: number;
  goldFeePerUnit?: number;
  market?: MarketType;
}

export interface LoopOverrides {
  customBudgetUnits?: number;
  steps: Record<number, StepOverride>;
}

export interface SimulatedStep {
  stepIndex: number;
  edge: MarketEdge;
  fromItem: Item;
  toItem: Item;
  effectiveMarket: MarketType;
  isMarketModified: boolean;
  effectiveGive: number;
  effectiveGet: number;
  isRateModified: boolean;
  effectiveGoldFeePerUnit: number;
  isGoldModified: boolean;
  inputUnits: number;
  spent: number;
  received: number;
  leftover: number;
  stepGold: number;
  executable: boolean;
}

export interface LoopSimulationResult {
  loopKey: string;
  startItem: Item;
  edges: MarketEdge[];
  stepCount: number;
  budgetUnits: number;
  budgetInEx: number;
  deployedCapital: number;
  leftoverStart: number;
  finalBaseUnits: number;
  netProfit: number;
  netProfitEx: number;
  realRoiPct: number;
  totalGold: number;
  profitPer1kGold: number | null;
  profitPer1kGoldEx: number | null;
  bottleneckVolumeEx: number;
  bottleneckStepIndex: number;
  safeBudgetCapEx: number;
  budgetVolSharePct: number;
  liquidityWarning: boolean;
  executable: boolean;
  tradeStepCount: number;
  rawMultiplier: number;
  steps: SimulatedStep[];
  stashDust: Array<{ item: Item; amount: number; stepIndex: number }>;
}

export interface RadarFilters {
  executionMode: ExecutionMode;
  maxSteps: 2 | 3 | 4;
  budgetEx: number;
  marketStrategy: MarketStrategy;
  sortField: SortField;
  sortDirection: SortDirection;
  minHourlyVolumeEx: number;
  liqWarnPct: number;
  maxGold: number | null;
  profitableOnly: boolean;
  hideLiquidityWarnings: boolean;
  enabledCategories: Record<ItemCategory, boolean>;
  selectedBaseCurrencies: string[];
  routeSearch: string;
}

export interface SavedPreset {
  id: string;
  name: string;
  folderId: string;
  note?: string;
  createdAt: string;
  filters: RadarFilters;
}

export interface PresetFolder {
  id: string;
  name: string;
  collapsed?: boolean;
}

export interface PresetStore {
  folders: PresetFolder[];
  presets: SavedPreset[];
}

export interface EngineDiagnostics {
  totalItems: number;
  totalEdges: number;
  eligibleEdges: number;
  cyclesInspected: number;
  cyclesPrunedByMultiplier: number;
  cyclesSkippedByBudget: number;
  cyclesFilteredOut: number;
  matchingLoops: number;
  calcTimeMs: number;
  blockedByBudgetCount?: number;
  blockedBaseCurrencyIds?: string[];
  hiddenByMinLiqCount?: number;
  hiddenByMaxGoldCount?: number;
  hiddenByUnprofitableCount?: number;
  hiddenByLiqWarnCount?: number;
}

export interface ScanResult {
  loops: LoopSimulationResult[];
  diagnostics: EngineDiagnostics;
}
