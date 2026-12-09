import {
  normalizeMarketStrategy,
  normalizeMarketType,
} from '../data/goldFees';
import {
  ALL_CATEGORIES,
  type DataSourceMode,
  type ItemCategory,
  type LoopOverrides,
  type PresetStore,
  type RadarFilters,
} from '../types/market';

const STORAGE_KEYS = {
  PRESETS: 'exileflip_presets_v1',
  GOLD_FEES: 'exileflip_gold_fees_v1',
  CATEGORY_GOLD_FEES: 'exileflip_category_gold_fees_v1',
  PREFS: 'exileflip_ui_prefs_v1',
  PINNED_LOOPS: 'exileflip_pinned_loops_v1',
  LOOP_OVERRIDES: 'exileflip_loop_overrides_v1',
  DATA_SOURCE_MODE: 'exileflip_data_source_mode_v1',
  SELECTED_LEAGUE: 'exileflip_selected_league_v1',
  LIQ_WARN_PCT: 'exileflip_liq_warn_pct_v1',
} as const;

export const DEFAULT_LEAGUES = [
  'Forbidden Rites',
  'HC Forbidden Rites',
  'Runes of Aldur',
  'HC Runes of Aldur',
  'Standard',
  'Hardcore',
];

export interface UiPreferences {
  leftSidebarCollapsed: boolean;
}

export function createDefaultFilters(): RadarFilters {
  return {
    executionMode: 'INSTANT',
    maxSteps: 3,
    budgetEx: 300,
    marketStrategy: 'HYBRID_MAX_1_TRADE',
    sortField: 'profitPer1kGold',
    sortDirection: 'desc',
    minHourlyVolumeEx: 100,
    liqWarnPct: 20,
    maxGold: null,
    profitableOnly: true,
    hideLiquidityWarnings: false,
    enabledCategories: {
      currency: true,
      essences: true,
      omens: true,
      catalysts: true,
      distilled: true,
      fragments: true,
      runes: true,
    },
    selectedBaseCurrencies: ['exalted', 'divine'],
    routeSearch: '',
  };
}

export function createDefaultPresetStore(): PresetStore {
  const base = createDefaultFilters();
  return {
    folders: [
      { id: 'folder_starter', name: 'Starter Strategies', collapsed: false },
      { id: 'folder_high_cap', name: 'Endgame High-Cap', collapsed: false },
    ],
    presets: [
      {
        id: 'preset_hybrid_300',
        name: 'Hybrid Fast Flip (300 Ex)',
        folderId: 'folder_starter',
        note: 'Default balanced radar: <=1 bulk Trade step, >=100 Ex/h liquidity, sorted by Gold efficiency.',
        createdAt: '2026-12-07T12:00:00.000Z',
        filters: { ...base },
      },
      {
        id: 'preset_alva_pure',
        name: 'Ange Only Zero-Trade',
        folderId: 'folder_starter',
        note: 'Pure instant Currency Exchange (Ange) loops with zero whispering or bulk trade steps.',
        createdAt: '2026-12-07T12:05:00.000Z',
        filters: {
          ...base,
          marketStrategy: 'ANGE_ONLY',
          sortField: 'profitPer1kGold',
        },
      },
      {
        id: 'preset_4step_1k',
        name: '4-Step Deep Scan (1k Ex)',
        folderId: 'folder_high_cap',
        note: 'Unlocks 4-step chains and high-value Divine arbitrage at 1,000 Ex equivalent capital.',
        createdAt: '2026-12-07T12:10:00.000Z',
        filters: {
          ...base,
          maxSteps: 4,
          budgetEx: 1000,
          sortField: 'netProfit',
        },
      },
    ],
  };
}

export function sanitizeFilters(input: unknown): RadarFilters {
  const defaults = createDefaultFilters();
  if (!input || typeof input !== 'object') return defaults;

  const raw = input as Partial<RadarFilters>;
  const enabledCategories = { ...defaults.enabledCategories };
  if (raw.enabledCategories && typeof raw.enabledCategories === 'object') {
    for (const cat of ALL_CATEGORIES) {
      if (typeof raw.enabledCategories[cat] === 'boolean') {
        enabledCategories[cat] = raw.enabledCategories[cat];
      }
    }
  }

  const maxSteps =
    raw.maxSteps === 2 || raw.maxSteps === 3 || raw.maxSteps === 4
      ? raw.maxSteps
      : defaults.maxSteps;

  const marketStrategy =
    raw.marketStrategy !== undefined
      ? normalizeMarketStrategy(raw.marketStrategy)
      : defaults.marketStrategy;

  const sortField =
    raw.sortField === 'profitPer1kGold' ||
    raw.sortField === 'netProfit' ||
    raw.sortField === 'realRoiPct' ||
    raw.sortField === 'totalGold' ||
    raw.sortField === 'bottleneckVolumeEx'
      ? raw.sortField
      : defaults.sortField;

  const sortDirection =
    raw.sortDirection === 'asc' || raw.sortDirection === 'desc'
      ? raw.sortDirection
      : defaults.sortDirection;

  const budgetEx =
    typeof raw.budgetEx === 'number' && Number.isFinite(raw.budgetEx) && raw.budgetEx >= 0
      ? Math.min(1_000_000, Math.round(raw.budgetEx))
      : defaults.budgetEx;

  const minHourlyVolumeEx =
    typeof raw.minHourlyVolumeEx === 'number' &&
    Number.isFinite(raw.minHourlyVolumeEx) &&
    raw.minHourlyVolumeEx >= 0
      ? Math.round(raw.minHourlyVolumeEx)
      : defaults.minHourlyVolumeEx;

  const liqWarnPct =
    typeof raw.liqWarnPct === 'number' && Number.isFinite(raw.liqWarnPct)
      ? Math.max(1, Math.min(1000, Math.round(raw.liqWarnPct)))
      : defaults.liqWarnPct;

  const maxGold =
    raw.maxGold === null
      ? null
      : typeof raw.maxGold === 'number' && Number.isFinite(raw.maxGold) && raw.maxGold >= 0
        ? Math.round(raw.maxGold)
        : null;

  const selectedBaseCurrencies = Array.isArray(raw.selectedBaseCurrencies)
    ? raw.selectedBaseCurrencies.filter((id): id is string => typeof id === 'string' && id.length > 0)
    : defaults.selectedBaseCurrencies;

  return {
    executionMode: 'INSTANT',
    maxSteps,
    budgetEx,
    marketStrategy,
    sortField,
    sortDirection,
    minHourlyVolumeEx,
    liqWarnPct,
    maxGold,
    profitableOnly:
      typeof raw.profitableOnly === 'boolean' ? raw.profitableOnly : defaults.profitableOnly,
    hideLiquidityWarnings:
      typeof raw.hideLiquidityWarnings === 'boolean'
        ? raw.hideLiquidityWarnings
        : defaults.hideLiquidityWarnings,
    enabledCategories,
    selectedBaseCurrencies,
    routeSearch: typeof raw.routeSearch === 'string' ? raw.routeSearch.slice(0, 120) : '',
  };
}

function safeLocalStorageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalStorageSet(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function loadPresetStore(): PresetStore {
  const raw = safeLocalStorageGet(STORAGE_KEYS.PRESETS);
  if (!raw) return createDefaultPresetStore();

  try {
    const parsed = JSON.parse(raw) as Partial<PresetStore>;
    if (!Array.isArray(parsed.folders) || !Array.isArray(parsed.presets)) {
      return createDefaultPresetStore();
    }
    const folders = parsed.folders
      .filter((f) => f && typeof f.id === 'string' && typeof f.name === 'string')
      .map((f) => ({
        id: f.id,
        name: f.name,
        collapsed: Boolean(f.collapsed),
      }));

    if (folders.length === 0) {
      folders.push({ id: 'folder_default', name: 'General', collapsed: false });
    }
    const folderIds = new Set(folders.map((f) => f.id));
    const fallbackFolderId = folders[0].id;

    const presets = parsed.presets
      .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
      .map((p) => {
        // Migrate the built-in starter preset label seamlessly without touching user-created presets
        const migratedName =
          p.id === 'preset_alva_pure' && p.name === 'Alva Only Zero-Trade'
            ? 'Ange Only Zero-Trade'
            : p.name;
        const migratedNote =
          typeof p.note === 'string'
            ? p.id === 'preset_alva_pure'
              ? p.note.replace(/\bAlva\b/g, 'Ange')
              : p.note
            : undefined;
        return {
          id: p.id,
          name: migratedName,
          folderId: folderIds.has(p.folderId) ? p.folderId : fallbackFolderId,
          note: migratedNote,
          createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
          filters: sanitizeFilters(p.filters),
        };
      });

    return { folders, presets };
  } catch {
    return createDefaultPresetStore();
  }
}

export function savePresetStore(store: PresetStore): void {
  safeLocalStorageSet(STORAGE_KEYS.PRESETS, JSON.stringify(store));
}

export function loadCustomGoldFees(): Record<string, number> {
  const raw = safeLocalStorageGet(STORAGE_KEYS.GOLD_FEES);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        clean[k] = Math.round(v);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveCustomGoldFees(fees: Record<string, number>): void {
  safeLocalStorageSet(STORAGE_KEYS.GOLD_FEES, JSON.stringify(fees));
}

export function sanitizeCategoryGoldFees(
  input: unknown
): Partial<Record<ItemCategory, number>> {
  if (!input || typeof input !== 'object') return {};
  const raw = input as Record<string, unknown>;
  const clean: Partial<Record<ItemCategory, number>> = {};
  for (const cat of ALL_CATEGORIES) {
    const val = raw[cat];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      clean[cat] = Math.round(val);
    }
  }
  return clean;
}

export function loadCategoryGoldFees(): Partial<Record<ItemCategory, number>> {
  const raw = safeLocalStorageGet(STORAGE_KEYS.CATEGORY_GOLD_FEES);
  if (!raw) return {};
  try {
    return sanitizeCategoryGoldFees(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveCategoryGoldFees(
  fees: Partial<Record<ItemCategory, number>>
): void {
  safeLocalStorageSet(
    STORAGE_KEYS.CATEGORY_GOLD_FEES,
    JSON.stringify(sanitizeCategoryGoldFees(fees))
  );
}

export function loadUiPrefs(): UiPreferences {
  const raw = safeLocalStorageGet(STORAGE_KEYS.PREFS);
  if (!raw) return { leftSidebarCollapsed: false };
  try {
    const parsed = JSON.parse(raw) as Partial<UiPreferences>;
    return {
      leftSidebarCollapsed: Boolean(parsed.leftSidebarCollapsed),
    };
  } catch {
    return { leftSidebarCollapsed: false };
  }
}

export function saveUiPrefs(prefs: UiPreferences): void {
  safeLocalStorageSet(STORAGE_KEYS.PREFS, JSON.stringify(prefs));
}

export function loadPinnedLoops(): string[] {
  const raw = safeLocalStorageGet(STORAGE_KEYS.PINNED_LOOPS);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string');
  } catch {
    return [];
  }
}

export function savePinnedLoops(pinnedKeys: string[]): void {
  safeLocalStorageSet(STORAGE_KEYS.PINNED_LOOPS, JSON.stringify(pinnedKeys));
}

export function loadLoopOverrides(): Record<string, LoopOverrides> {
  const raw = safeLocalStorageGet(STORAGE_KEYS.LOOP_OVERRIDES);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, LoopOverrides> = {};
    for (const [loopKey, rawOv] of Object.entries(parsed as Record<string, unknown>)) {
      if (!rawOv || typeof rawOv !== 'object') continue;
      const ov = rawOv as LoopOverrides;
      const normalizedSteps: LoopOverrides['steps'] = {};
      if (ov.steps && typeof ov.steps === 'object') {
        for (const [idxStr, stepOv] of Object.entries(ov.steps)) {
          if (!stepOv || typeof stepOv !== 'object') continue;
          const idx = Number(idxStr);
          if (!Number.isFinite(idx)) continue;
          normalizedSteps[idx] = {
            ...stepOv,
            ...(stepOv.market !== undefined
              ? { market: normalizeMarketType(stepOv.market) }
              : {}),
          };
        }
      }
      out[loopKey] = {
        ...(ov.customBudgetUnits !== undefined
          ? { customBudgetUnits: ov.customBudgetUnits }
          : {}),
        steps: normalizedSteps,
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveLoopOverrides(overrides: Record<string, LoopOverrides>): void {
  safeLocalStorageSet(STORAGE_KEYS.LOOP_OVERRIDES, JSON.stringify(overrides));
}

export function loadDataSourceMode(): DataSourceMode {
  const raw = safeLocalStorageGet(STORAGE_KEYS.DATA_SOURCE_MODE);
  return raw === 'MOCK' ? 'MOCK' : 'LIVE';
}

export function saveDataSourceMode(mode: DataSourceMode): void {
  safeLocalStorageSet(STORAGE_KEYS.DATA_SOURCE_MODE, mode);
}

export function loadSelectedLeague(): string {
  const raw = safeLocalStorageGet(STORAGE_KEYS.SELECTED_LEAGUE);
  if (raw && raw.trim().length > 0 && raw.length <= 64) {
    return raw.trim();
  }
  return DEFAULT_LEAGUES[0];
}

export function saveSelectedLeague(league: string): void {
  if (league && league.trim().length > 0) {
    safeLocalStorageSet(STORAGE_KEYS.SELECTED_LEAGUE, league.trim().slice(0, 64));
  }
}

export function loadLiqWarnPct(): number {
  const raw = safeLocalStorageGet(STORAGE_KEYS.LIQ_WARN_PCT);
  if (!raw) return 20;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 20;
  return Math.max(1, Math.min(1000, Math.round(parsed)));
}

export function saveLiqWarnPct(pct: number): void {
  if (!Number.isFinite(pct)) return;
  const clamped = Math.max(1, Math.min(1000, Math.round(pct)));
  safeLocalStorageSet(STORAGE_KEYS.LIQ_WARN_PCT, String(clamped));
}

// =========================================================================
// URL Hash State Encoding / Decoding (#s=...)
// =========================================================================
interface CompactSharePayload {
  v: number;
  ms: 2 | 3 | 4;
  b: number;
  st: RadarFilters['marketStrategy'];
  sf: RadarFilters['sortField'];
  sd: RadarFilters['sortDirection'];
  ml: number;
  lw?: number;
  mg: number | null;
  po: boolean;
  hw: boolean;
  cats: ItemCategory[];
  bases: string[];
  q?: string;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa !== 'undefined'
      ? btoa(bin)
      : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64Url: string): string {
  const b64 = b64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '==='.slice((b64.length + 3) % 4);
  if (typeof atob !== 'undefined') {
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(padded, 'base64').toString('utf-8');
}

export function encodeFiltersToHash(filters: RadarFilters): string {
  const payload: CompactSharePayload = {
    v: 1,
    ms: filters.maxSteps,
    b: filters.budgetEx,
    st: filters.marketStrategy,
    sf: filters.sortField,
    sd: filters.sortDirection,
    ml: filters.minHourlyVolumeEx,
    lw: filters.liqWarnPct,
    mg: filters.maxGold,
    po: filters.profitableOnly,
    hw: filters.hideLiquidityWarnings,
    cats: ALL_CATEGORIES.filter((c) => filters.enabledCategories[c]),
    bases: filters.selectedBaseCurrencies,
    ...(filters.routeSearch ? { q: filters.routeSearch } : {}),
  };
  return `#s=${toBase64Url(JSON.stringify(payload))}`;
}

export function decodeFiltersFromHash(hash: string): RadarFilters | null {
  if (!hash || !hash.includes('s=')) return null;
  try {
    const match = hash.match(/(?:#|&)s=([A-Za-z0-9_-]+)/);
    if (!match || !match[1]) return null;
    const json = fromBase64Url(match[1]);
    const parsed = JSON.parse(json) as Partial<CompactSharePayload>;
    if (!parsed || typeof parsed !== 'object') return null;

    const enabledCategories = {} as Record<ItemCategory, boolean>;
    const catSet = new Set(Array.isArray(parsed.cats) ? parsed.cats : ALL_CATEGORIES);
    for (const cat of ALL_CATEGORIES) {
      enabledCategories[cat] = catSet.has(cat);
    }

    return sanitizeFilters({
      maxSteps: parsed.ms,
      budgetEx: parsed.b,
      marketStrategy: parsed.st,
      sortField: parsed.sf,
      sortDirection: parsed.sd,
      minHourlyVolumeEx: parsed.ml,
      liqWarnPct: parsed.lw,
      maxGold: parsed.mg,
      profitableOnly: parsed.po,
      hideLiquidityWarnings: parsed.hw,
      enabledCategories,
      selectedBaseCurrencies: parsed.bases,
      routeSearch: parsed.q ?? '',
    });
  } catch {
    return null;
  }
}

export interface ImportedBackupPayload {
  store: PresetStore;
  customGoldFees?: Record<string, number>;
  categoryGoldFees?: Partial<Record<ItemCategory, number>>;
}

export function serializePresetBackup(
  store: PresetStore,
  customGoldFees?: Record<string, number>,
  categoryGoldFees?: Partial<Record<ItemCategory, number>>
): string {
  return JSON.stringify(
    {
      ...store,
      ...(customGoldFees && Object.keys(customGoldFees).length > 0
        ? { customGoldFees }
        : {}),
      ...(categoryGoldFees && Object.keys(categoryGoldFees).length > 0
        ? { categoryGoldFees: sanitizeCategoryGoldFees(categoryGoldFees) }
        : {}),
    },
    null,
    2
  );
}

export function parseImportedPresetBackup(
  rawJson: string
): ImportedBackupPayload | null {
  try {
    const parsed = JSON.parse(rawJson) as Partial<PresetStore> & {
      customGoldFees?: Record<string, unknown>;
      categoryGoldFees?: Record<string, unknown>;
    };
    if (!parsed || !Array.isArray(parsed.folders) || !Array.isArray(parsed.presets)) {
      return null;
    }
    const folders = parsed.folders
      .filter((f) => f && typeof f.id === 'string' && typeof f.name === 'string')
      .map((f) => ({ id: f.id, name: f.name, collapsed: Boolean(f.collapsed) }));
    if (folders.length === 0) {
      folders.push({ id: 'folder_imported', name: 'Imported', collapsed: false });
    }
    const folderIds = new Set(folders.map((f) => f.id));
    const fallbackId = folders[0].id;
    const presets = parsed.presets
      .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
      .map((p) => {
        const migratedName =
          p.id === 'preset_alva_pure' && p.name === 'Alva Only Zero-Trade'
            ? 'Ange Only Zero-Trade'
            : p.name;
        const migratedNote =
          typeof p.note === 'string'
            ? p.id === 'preset_alva_pure'
              ? p.note.replace(/\bAlva\b/g, 'Ange')
              : p.note
            : undefined;
        return {
          id: p.id,
          name: migratedName,
          folderId: folderIds.has(p.folderId) ? p.folderId : fallbackId,
          note: migratedNote,
          createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
          filters: sanitizeFilters(p.filters),
        };
      });

    let customGoldFees: Record<string, number> | undefined;
    if (parsed.customGoldFees && typeof parsed.customGoldFees === 'object') {
      const clean: Record<string, number> = {};
      for (const [k, v] of Object.entries(parsed.customGoldFees)) {
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
          clean[k] = Math.round(v);
        }
      }
      customGoldFees = clean;
    }

    const categoryGoldFees =
      parsed.categoryGoldFees && typeof parsed.categoryGoldFees === 'object'
        ? sanitizeCategoryGoldFees(parsed.categoryGoldFees)
        : undefined;

    return {
      store: { folders, presets },
      ...(customGoldFees !== undefined ? { customGoldFees } : {}),
      ...(categoryGoldFees !== undefined ? { categoryGoldFees } : {}),
    };
  } catch {
    return null;
  }
}

export function validateImportedPresetStore(rawJson: string): PresetStore | null {
  const bundle = parseImportedPresetBackup(rawJson);
  return bundle ? bundle.store : null;
}
