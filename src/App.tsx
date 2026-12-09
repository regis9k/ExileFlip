import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronUp, Terminal } from 'lucide-react';
import { createMockSnapshot } from './data/mockMarketData';
import {
  buildGraphIndex,
  pruneMatchingOverrides,
  scanArbitrageLoops,
  simulateLoop,
} from './engine/arbitrageEngine';
import {
  clearCachedTradeEdges,
  getCachedTradeEdges,
  saveCachedSnapshot,
  saveCachedTradeEdges,
} from './services/cacheDb';
import {
  DEFAULT_BULK_TRADE_SCAN_CONFIG,
  mergeTradeEdgesIntoSnapshot,
  runBulkTradeScan,
  selectScanPairs,
  type BulkTradeScanConfig,
  type BulkTradeScanProgress,
} from './services/bulkTradeScanner';
import {
  fetchLeagues,
  fetchMarketSnapshot,
  importRawSnapshotJson,
  resetSnapshotCache,
} from './services/marketService';
import {
  hydrateCachedStaticTags,
  pingTradeBridge,
  subscribeBridgeStatus,
  syncStaticTagsViaBridge,
  type BridgeStatus,
} from './services/tradeBridgeService';
import {
  DEFAULT_LEAGUES,
  createDefaultFilters,
  decodeFiltersFromHash,
  encodeFiltersToHash,
  loadCategoryGoldFees,
  loadCustomGoldFees,
  loadDataSourceMode,
  loadLiqWarnPct,
  loadLoopOverrides,
  loadPinnedLoops,
  loadPresetStore,
  loadSelectedLeague,
  loadUiPrefs,
  parseImportedPresetBackup,
  saveCategoryGoldFees,
  saveCustomGoldFees,
  saveDataSourceMode,
  saveLiqWarnPct,
  saveLoopOverrides,
  savePinnedLoops,
  savePresetStore,
  saveSelectedLeague,
  saveUiPrefs,
  serializePresetBackup,
} from './services/storageService';
import type {
  DataSourceMode,
  ItemCategory,
  LoopOverrides,
  LoopSimulationResult,
  MarketEdge,
  MarketSnapshot,
  PresetStore,
  RadarFilters,
  SavedPreset,
  SortField,
} from './types/market';
import { APP_VERSION } from './version';
import { BulkTradeSyncModal } from './components/BulkTradeSyncModal';
import { CenterTopBar } from './components/CenterTopBar';
import { ChainCalculatorDrawer } from './components/ChainCalculatorDrawer';
import { DevDiagnosticsPopover } from './components/DevDiagnosticsPopover';
import { DevMenuPopover } from './components/DevMenuPopover';
import { GoldFeeModal } from './components/GoldFeeModal';
import { HelpModal } from './components/HelpModal';
import { LeftPresetsSidebar } from './components/LeftPresetsSidebar';
import { OpportunityTable } from './components/OpportunityTable';
import { PresetModal } from './components/PresetModal';
import { RightEngineSidebar } from './components/RightEngineSidebar';
import { ShareModal } from './components/ShareModal';
import {
  ToastContainer,
  type ToastActionLink,
  type ToastItem,
} from './components/ToastContainer';
import { WorkspaceControlsBar } from './components/WorkspaceControlsBar';

function reconstructLoopEdges(
  loopKey: string,
  edgeMap: Map<string, MarketEdge>
): MarketEdge[] | null {
  const edgeIds = loopKey.split('>');
  if (edgeIds.length < 2) return null;
  const edges: MarketEdge[] = [];
  for (const id of edgeIds) {
    const edge = edgeMap.get(id);
    if (!edge) return null;
    edges.push(edge);
  }
  return edges;
}

export default function App() {
  // Data source mode & League persisted in localStorage
  const [dataSourceMode, setDataSourceMode] = useState<DataSourceMode>(() =>
    loadDataSourceMode()
  );
  const [selectedLeague, setSelectedLeague] = useState<string>(() =>
    loadSelectedLeague()
  );
  const [leagues, setLeagues] = useState<string[]>(DEFAULT_LEAGUES);
  const [isRefreshingLeagues, setIsRefreshingLeagues] = useState(false);

  // Initial snapshot synchronous fallback so first paint is instant; hydrates from IndexedDB / /api/prices right after
  const [snapshot, setSnapshot] = useState<MarketSnapshot>(() =>
    createMockSnapshot(undefined, loadSelectedLeague(), {
      isFallback: loadDataSourceMode() === 'LIVE',
      statusReason:
        loadDataSourceMode() === 'LIVE'
          ? 'Checking live /api/prices snapshot…'
          : undefined,
    })
  );
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Filters (initialize from URL hash #s=... if present, otherwise hydrate saved liqWarnPct)
  const [filters, setFilters] = useState<RadarFilters>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const decoded = decodeFiltersFromHash(window.location.hash);
      if (decoded) return decoded;
    }
    return {
      ...createDefaultFilters(),
      liqWarnPct: loadLiqWarnPct(),
    };
  });

  // Persistent stores
  const [presetStore, setPresetStore] = useState<PresetStore>(() =>
    loadPresetStore()
  );
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [customGoldFees, setCustomGoldFees] = useState<Record<string, number>>(
    () => loadCustomGoldFees()
  );
  const [categoryGoldFees, setCategoryGoldFees] = useState<
    Partial<Record<ItemCategory, number>>
  >(() => loadCategoryGoldFees());
  const [uiPrefs, setUiPrefs] = useState(() => loadUiPrefs());
  const [pinnedLoopKeys, setPinnedLoopKeys] = useState<string[]>(() =>
    loadPinnedLoops()
  );
  const [loopOverridesMap, setLoopOverridesMap] = useState<
    Record<string, LoopOverrides>
  >(() => loadLoopOverrides());

  // Modals / Drawer / Popover state
  const [selectedLoopKey, setSelectedLoopKey] = useState<string | null>(null);
  const [goldFeeModalOpen, setGoldFeeModalOpen] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [presetModalState, setPresetModalState] = useState<{
    open: boolean;
    editing?: SavedPreset | null;
  }>({ open: false });
  const [devMenuOpen, setDevMenuOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [tradeSyncModalOpen, setTradeSyncModalOpen] = useState(false);
  const devButtonRef = useRef<HTMLButtonElement>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Stage 5: Bulk Trade Bridge & Scanner state
  const [bridgeStatus, setBridgeStatus] = useState<BridgeStatus>({
    connected: false,
    version: null,
    lastPongAt: null,
  });
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [staticTagCount, setStaticTagCount] = useState(0);
  const [liveTradeEdges, setLiveTradeEdges] = useState<MarketEdge[]>([]);
  const [liveTradeScannedAt, setLiveTradeScannedAt] = useState<string | null>(
    null
  );
  const [tradeScanConfig, setTradeScanConfig] = useState<BulkTradeScanConfig>(
    DEFAULT_BULK_TRADE_SCAN_CONFIG
  );
  const [tradeScanProgress, setTradeScanProgress] =
    useState<BulkTradeScanProgress>({
      running: false,
      completedPairs: 0,
      totalPairs: 0,
      currentPairLabel: '',
      cooldownSeconds: 0,
      cooldownWindowSeconds: null,
      rateLimitText: null,
      offersFoundTotal: 0,
      edgesAddedCount: 0,
      skippedCount: 0,
      errorCount: 0,
      stopReason: null,
      stopTone: 'none',
      logs: [],
    });
  const tradeScanAbortRef = useRef<AbortController | null>(null);

  const notify = useCallback(
    (
      message: string,
      tone: ToastItem['tone'] = 'info',
      actionLink?: ToastActionLink
    ) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message, tone, actionLink }]);
      setTimeout(
        () => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        },
        actionLink ? 5500 : 3200
      );
    },
    []
  );

  // Populate active PoE 2 leagues on mount & auto-migrate stale saved leagues
  useEffect(() => {
    let cancelled = false;
    fetchLeagues().then((res) => {
      if (!cancelled && res.leagues.length > 0) {
        setLeagues(res.leagues);
        setSelectedLeague((current) =>
          res.leagues.includes(current) ? current : res.defaultLeague
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Hydrate snapshot from IndexedDB / live API whenever mode or league changes
  useEffect(() => {
    let cancelled = false;
    setIsRefreshing(true);
    fetchMarketSnapshot({ mode: dataSourceMode, league: selectedLeague })
      .then((loaded) => {
        if (!cancelled) {
          setSnapshot(loaded);
          if (loaded.isFallback && loaded.lastApiError) {
            const errStatus =
              typeof loaded.lastApiError.status === 'number'
                ? `HTTP ${loaded.lastApiError.status}`
                : loaded.lastApiError.status;
            const shortSnippet =
              loaded.lastApiError.snippet.length > 110
                ? `${loaded.lastApiError.snippet.slice(0, 109)}…`
                : loaded.lastApiError.snippet;
            notify(
              `Live API error (${errStatus}): ${shortSnippet} — using Mock fallback`,
              'warning'
            );
          }
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsRefreshing(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [dataSourceMode, selectedLeague, notify]);

  // Stage 5: Detect Tampermonkey Bridge & hydrate 24h cached GGG static trade tags on mount
  useEffect(() => {
    const unsubscribe = subscribeBridgeStatus((status) => {
      setBridgeStatus(status);
    });
    pingTradeBridge(900);
    hydrateCachedStaticTags().then((res) => {
      if (res.count > 0) setStaticTagCount(res.count);
    });
    return () => {
      unsubscribe();
      tradeScanAbortRef.current?.abort();
    };
  }, []);

  // Auto-sync official GGG static tags (once per 24h) as soon as bridge connects
  useEffect(() => {
    if (!bridgeStatus.connected || staticTagCount > 0) return;
    let cancelled = false;
    syncStaticTagsViaBridge(false).then((res) => {
      if (!cancelled && res.ok && res.tagCount > 0) {
        setStaticTagCount(res.tagCount);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [bridgeStatus.connected, staticTagCount]);

  // Hydrate per-league scanned live TRADE edges from IndexedDB
  useEffect(() => {
    let cancelled = false;
    tradeScanAbortRef.current?.abort();
    getCachedTradeEdges(selectedLeague).then((cached) => {
      if (!cancelled) {
        setLiveTradeEdges(cached.edges);
        setLiveTradeScannedAt(cached.scannedAt);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedLeague]);

  // Persist localStorage slices
  useEffect(() => {
    saveDataSourceMode(dataSourceMode);
  }, [dataSourceMode]);

  useEffect(() => {
    saveSelectedLeague(selectedLeague);
  }, [selectedLeague]);

  useEffect(() => {
    savePresetStore(presetStore);
  }, [presetStore]);

  useEffect(() => {
    saveCustomGoldFees(customGoldFees);
  }, [customGoldFees]);

  useEffect(() => {
    saveCategoryGoldFees(categoryGoldFees);
  }, [categoryGoldFees]);

  useEffect(() => {
    saveUiPrefs(uiPrefs);
  }, [uiPrefs]);

  useEffect(() => {
    savePinnedLoops(pinnedLoopKeys);
  }, [pinnedLoopKeys]);

  useEffect(() => {
    saveLoopOverrides(loopOverridesMap);
  }, [loopOverridesMap]);

  useEffect(() => {
    saveLiqWarnPct(filters.liqWarnPct);
  }, [filters.liqWarnPct]);

  // Merge live scanned TRADE edges alongside active snapshot edges
  const effectiveSnapshot = useMemo(
    () => mergeTradeEdgesIntoSnapshot(snapshot, liveTradeEdges),
    [snapshot, liveTradeEdges]
  );

  // Phase 0: O(1) Map-indexed graph built ONCE per effective snapshot
  const graphIndex = useMemo(
    () => buildGraphIndex(effectiveSnapshot),
    [effectiveSnapshot]
  );

  const isLiveAngeOnlySnapshot = useMemo(
    () =>
      effectiveSnapshot.source !== 'mock' &&
      !effectiveSnapshot.edges.some((e) => e.market === 'TRADE'),
    [effectiveSnapshot]
  );

  const estimatedTradePairCount = useMemo(
    () =>
      selectScanPairs(
        snapshot,
        tradeScanConfig,
        filters.enabledCategories,
        filters.budgetEx
      ).length,
    [snapshot, tradeScanConfig, filters.enabledCategories, filters.budgetEx]
  );

  const baseCurrencies = useMemo(
    () => effectiveSnapshot.items.filter((i) => i.isBaseCurrency),
    [effectiveSnapshot.items]
  );

  const divineRefPriceEx = useMemo(() => {
    const div = graphIndex.itemMap.get('divine');
    return div && div.refPriceEx > 0 ? div.refPriceEx : 350;
  }, [graphIndex]);

  const pinnedSet = useMemo(() => new Set(pinnedLoopKeys), [pinnedLoopKeys]);

  // Phase A + B: Fast DFS scan & exact integer simulation
  const scanResult = useMemo(
    () =>
      scanArbitrageLoops(
        graphIndex,
        filters,
        customGoldFees,
        loopOverridesMap,
        false,
        categoryGoldFees
      ),
    [graphIndex, filters, customGoldFees, loopOverridesMap, categoryGoldFees]
  );

  // Selected loop + baseline simulation for Chain Calculator Drawer
  const { activeDrawerLoop, activeBaselineLoop, activeDefaultBudgetUnits } =
    useMemo(() => {
      if (!selectedLoopKey) {
        return {
          activeDrawerLoop: null,
          activeBaselineLoop: null,
          activeDefaultBudgetUnits: 0,
        };
      }
      const edges = reconstructLoopEdges(selectedLoopKey, graphIndex.edgeMap);
      if (!edges) {
        return {
          activeDrawerLoop: null,
          activeBaselineLoop: null,
          activeDefaultBudgetUnits: 0,
        };
      }
      const startItem = graphIndex.itemMap.get(edges[0].from);
      if (!startItem) {
        return {
          activeDrawerLoop: null,
          activeBaselineLoop: null,
          activeDefaultBudgetUnits: 0,
        };
      }
      const defaultBudgetUnits =
        startItem.refPriceEx > 0
          ? Math.max(1, Math.floor(filters.budgetEx / startItem.refPriceEx))
          : 1;
      const overrides = loopOverridesMap[selectedLoopKey];
      const effectiveBudget =
        overrides?.customBudgetUnits !== undefined
          ? overrides.customBudgetUnits
          : defaultBudgetUnits;

      const simulated = simulateLoop({
        edges,
        itemMap: graphIndex.itemMap,
        budgetUnits: effectiveBudget,
        customGoldFees,
        categoryGoldFees,
        overrides,
        liqWarnPct: filters.liqWarnPct,
      });

      const baseline = simulateLoop({
        edges,
        itemMap: graphIndex.itemMap,
        budgetUnits: effectiveBudget,
        customGoldFees,
        categoryGoldFees,
        liqWarnPct: filters.liqWarnPct,
      });

      return {
        activeDrawerLoop: simulated,
        activeBaselineLoop: baseline,
        activeDefaultBudgetUnits: defaultBudgetUnits,
      };
    }, [
      selectedLoopKey,
      graphIndex,
      filters.budgetEx,
      filters.liqWarnPct,
      customGoldFees,
      categoryGoldFees,
      loopOverridesMap,
    ]);

  // Pinned & Manually Edited Loops list (reconstructed O(1) even if filtered out)
  const pinnedAndEditedLoops = useMemo(() => {
    const keys = new Set<string>(pinnedLoopKeys);
    for (const [k, ov] of Object.entries(loopOverridesMap)) {
      if (
        ov.customBudgetUnits !== undefined ||
        Object.keys(ov.steps).length > 0
      ) {
        keys.add(k);
      }
    }

    const result: Array<{
      loop: LoopSimulationResult;
      isPinned: boolean;
      isModified: boolean;
    }> = [];

    for (const key of keys) {
      const edges = reconstructLoopEdges(key, graphIndex.edgeMap);
      if (!edges) continue;
      const startItem = graphIndex.itemMap.get(edges[0].from);
      if (!startItem) continue;
      const defaultBudgetUnits =
        startItem.refPriceEx > 0
          ? Math.max(1, Math.floor(filters.budgetEx / startItem.refPriceEx))
          : 1;
      const ov = loopOverridesMap[key];
      const effectiveBudget =
        ov?.customBudgetUnits !== undefined
          ? ov.customBudgetUnits
          : defaultBudgetUnits;

      const sim = simulateLoop({
        edges,
        itemMap: graphIndex.itemMap,
        budgetUnits: effectiveBudget,
        customGoldFees,
        categoryGoldFees,
        overrides: ov,
        liqWarnPct: filters.liqWarnPct,
      });

      const isModified = Boolean(
        ov &&
          (ov.customBudgetUnits !== undefined ||
            Object.keys(ov.steps).length > 0)
      );

      result.push({
        loop: sim,
        isPinned: pinnedSet.has(key),
        isModified,
      });
    }

    return result;
  }, [
    pinnedLoopKeys,
    pinnedSet,
    loopOverridesMap,
    graphIndex,
    filters.budgetEx,
    filters.liqWarnPct,
    customGoldFees,
    categoryGoldFees,
  ]);

  // Handlers
  const handleChangeFilters = useCallback(
    (updater: (prev: RadarFilters) => RadarFilters) => {
      setActivePresetId(null);
      setFilters(updater);
    },
    []
  );

  const handleResetFilters = useCallback(() => {
    setActivePresetId(null);
    setFilters(createDefaultFilters());
    notify('Filters reset to default', 'info');
  }, [notify]);

  const handleToggleBaseCurrency = useCallback((itemId: string) => {
    setActivePresetId(null);
    setFilters((prev) => {
      const exists = prev.selectedBaseCurrencies.includes(itemId);
      const next = exists
        ? prev.selectedBaseCurrencies.filter((id) => id !== itemId)
        : [...prev.selectedBaseCurrencies, itemId];
      return { ...prev, selectedBaseCurrencies: next };
    });
  }, []);

  const handleChangeSort = useCallback((field: SortField) => {
    setFilters((prev) => {
      if (prev.sortField === field) {
        return {
          ...prev,
          sortDirection: prev.sortDirection === 'desc' ? 'asc' : 'desc',
        };
      }
      return {
        ...prev,
        sortField: field,
        sortDirection: field === 'totalGold' ? 'asc' : 'desc',
      };
    });
  }, []);

  const handleTogglePin = useCallback((loopKey: string) => {
    setPinnedLoopKeys((prev) =>
      prev.includes(loopKey)
        ? prev.filter((k) => k !== loopKey)
        : [...prev, loopKey]
    );
  }, []);

  const handleUpdateLoopOverrides = useCallback(
    (
      loopKey: string,
      updater: (prev: LoopOverrides | undefined) => LoopOverrides | undefined
    ) => {
      setLoopOverridesMap((prev) => {
        const rawNext = updater(prev[loopKey]);
        let nextVal = rawNext;

        if (rawNext) {
          const edges = reconstructLoopEdges(loopKey, graphIndex.edgeMap);
          if (edges) {
            const startItem = graphIndex.itemMap.get(edges[0].from);
            const defaultBudgetUnits =
              startItem && startItem.refPriceEx > 0
                ? Math.max(1, Math.floor(filters.budgetEx / startItem.refPriceEx))
                : 1;
            nextVal = pruneMatchingOverrides(
              rawNext,
              edges,
              graphIndex.itemMap,
              defaultBudgetUnits,
              customGoldFees,
              categoryGoldFees
            );
          }
        }

        const copy = { ...prev };
        if (!nextVal) {
          delete copy[loopKey];
        } else {
          copy[loopKey] = nextVal;
        }
        return copy;
      });
    },
    [graphIndex, filters.budgetEx, customGoldFees, categoryGoldFees]
  );

  const handleResetLoopOverrides = useCallback((loopKey: string) => {
    setLoopOverridesMap((prev) => {
      if (!prev[loopKey]) return prev;
      const copy = { ...prev };
      delete copy[loopKey];
      return copy;
    });
  }, []);

  const handleClearAllPinnedAndEdited = useCallback(() => {
    setPinnedLoopKeys([]);
    setLoopOverridesMap({});
    notify('Cleared all pinned and manually edited loops', 'info');
  }, [notify]);

  const handleChangeDataSourceMode = useCallback(
    (mode: DataSourceMode) => {
      if (mode === dataSourceMode) return;
      setDataSourceMode(mode);
      notify(
        mode === 'LIVE'
          ? `Switched to Live mode (${selectedLeague})`
          : `Switched to Mock Data mode (${selectedLeague})`,
        'info'
      );
    },
    [dataSourceMode, selectedLeague, notify]
  );

  const handleSelectLeague = useCallback(
    (league: string) => {
      if (league === selectedLeague) return;
      setSelectedLeague(league);
      notify(`Switched league to ${league}`, 'info');
    },
    [selectedLeague, notify]
  );

  const handleRefreshLeagues = useCallback(async () => {
    setIsRefreshingLeagues(true);
    try {
      const res = await fetchLeagues();
      setLeagues(res.leagues);
      if (res.leagues.length > 0 && !res.leagues.includes(selectedLeague)) {
        setSelectedLeague(res.defaultLeague);
      }
      notify(
        res.source === 'fallback'
          ? 'Using default PoE 2 league list (preview fallback)'
          : `Refreshed ${res.leagues.length} active PoE 2 leagues (${res.source})`,
        'info'
      );
    } finally {
      setIsRefreshingLeagues(false);
    }
  }, [selectedLeague, notify]);

  const handleUpdateData = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const fresh = await fetchMarketSnapshot({
        mode: dataSourceMode,
        league: selectedLeague,
        forceRefresh: true,
      });
      setSnapshot(fresh);
      if (fresh.isFallback) {
        if (fresh.lastApiError) {
          const errStatus =
            typeof fresh.lastApiError.status === 'number'
              ? `HTTP ${fresh.lastApiError.status}`
              : fresh.lastApiError.status;
          const shortSnippet =
            fresh.lastApiError.snippet.length > 120
              ? `${fresh.lastApiError.snippet.slice(0, 119)}…`
              : fresh.lastApiError.snippet;
          notify(
            `Live API error (${errStatus}): ${shortSnippet} — using Mock fallback`,
            'warning'
          );
        } else {
          notify(
            `Live API unreachable in preview — refreshed Mock fallback (${fresh.items.length} items · ${fresh.edges.length} edges)`,
            'warning'
          );
        }
      } else {
        notify(
          `Refreshed ${fresh.source} snapshot (${fresh.items.length} items · ${fresh.edges.length} edges)`,
          'success'
        );
      }
    } finally {
      setIsRefreshing(false);
    }
  }, [dataSourceMode, selectedLeague, notify]);

  const handleResetCache = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const fresh = await resetSnapshotCache(dataSourceMode, selectedLeague);
      setSnapshot(fresh);
      setDiagnosticsOpen(false);
      notify('IndexedDB cache cleared and snapshot reloaded', 'success');
    } finally {
      setIsRefreshing(false);
    }
  }, [dataSourceMode, selectedLeague, notify]);

  const handleImportSnapshotJson = useCallback(
    async (rawText: string): Promise<{ ok: boolean; error?: string }> => {
      const { snapshot: imported, error } = importRawSnapshotJson(
        rawText,
        selectedLeague
      );
      if (!imported) {
        return { ok: false, error: error ?? 'Invalid snapshot payload.' };
      }
      const targetMode: DataSourceMode =
        imported.source === 'mock' ? 'MOCK' : 'LIVE';
      await saveCachedSnapshot(imported, targetMode);
      setSnapshot(imported);
      if (imported.league && imported.league !== selectedLeague) {
        setLeagues((prev) =>
          prev.includes(imported.league) ? prev : [imported.league, ...prev]
        );
      }
      notify(
        `Loaded ${imported.source} snapshot (${imported.items.length} items · ${imported.edges.length} edges)`,
        'success'
      );
      return { ok: true };
    },
    [selectedLeague, notify]
  );

  const handleCopyLink = useCallback(async () => {
    const hash = encodeFiltersToHash(filters);
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    window.history.replaceState(null, '', hash);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      }
      notify('Setup link copied to clipboard', 'success');
    } catch {
      notify('Updated URL hash with current setup', 'info');
    }
  }, [filters, notify]);

  const handleSavePreset = useCallback(
    (data: { id?: string; name: string; folderId: string; note?: string }) => {
      if (data.id) {
        setPresetStore((prev) => ({
          ...prev,
          presets: prev.presets.map((p) =>
            p.id === data.id
              ? {
                  ...p,
                  name: data.name,
                  folderId: data.folderId,
                  note: data.note,
                }
              : p
          ),
        }));
        notify(`Updated preset "${data.name}"`, 'success');
      } else {
        const newPreset: SavedPreset = {
          id: `preset_${Date.now()}`,
          name: data.name,
          folderId: data.folderId,
          note: data.note,
          createdAt: new Date().toISOString(),
          filters: { ...filters, enabledCategories: { ...filters.enabledCategories } },
        };
        setPresetStore((prev) => ({
          ...prev,
          presets: [newPreset, ...prev.presets],
        }));
        setActivePresetId(newPreset.id);
        notify(`Saved preset "${data.name}"`, 'success');
      }
    },
    [filters, notify]
  );

  const handleLoadPreset = useCallback(
    (preset: SavedPreset) => {
      setFilters({
        ...preset.filters,
        enabledCategories: { ...preset.filters.enabledCategories },
        selectedBaseCurrencies: [...preset.filters.selectedBaseCurrencies],
      });
      setActivePresetId(preset.id);
      notify(`Loaded preset "${preset.name}"`, 'info');
    },
    [notify]
  );

  const handleDeletePreset = useCallback(
    (presetId: string) => {
      setPresetStore((prev) => ({
        ...prev,
        presets: prev.presets.filter((p) => p.id !== presetId),
      }));
      if (activePresetId === presetId) setActivePresetId(null);
      notify('Preset deleted', 'info');
    },
    [activePresetId, notify]
  );

  const handleCreateFolder = useCallback(
    (name: string) => {
      const id = `folder_${Date.now()}`;
      setPresetStore((prev) => ({
        ...prev,
        folders: [...prev.folders, { id, name, collapsed: false }],
      }));
      notify(`Created folder "${name}"`, 'success');
    },
    [notify]
  );

  const handleToggleFolder = useCallback((folderId: string) => {
    setPresetStore((prev) => ({
      ...prev,
      folders: prev.folders.map((f) =>
        f.id === folderId ? { ...f, collapsed: !f.collapsed } : f
      ),
    }));
  }, []);

  const handleDeleteFolder = useCallback(
    (folderId: string) => {
      setPresetStore((prev) => {
        if (prev.folders.length <= 1) return prev;
        const remainingFolders = prev.folders.filter((f) => f.id !== folderId);
        const fallbackId = remainingFolders[0].id;
        return {
          folders: remainingFolders,
          presets: prev.presets.map((p) =>
            p.folderId === folderId ? { ...p, folderId: fallbackId } : p
          ),
        };
      });
      notify('Folder removed (presets moved to first folder)', 'info');
    },
    [notify]
  );

  const handleExportJson = useCallback(() => {
    const json = serializePresetBackup(
      presetStore,
      customGoldFees,
      categoryGoldFees
    );
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `exileflip-presets-v${APP_VERSION}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported presets & Gold fee overrides to .json', 'success');
  }, [presetStore, customGoldFees, categoryGoldFees, notify]);

  const handleImportJson = useCallback(
    (rawText: string) => {
      const imported = parseImportedPresetBackup(rawText);
      if (!imported) {
        notify('Invalid presets JSON file', 'warning');
        return;
      }
      setPresetStore(imported.store);
      if (imported.customGoldFees) {
        setCustomGoldFees(imported.customGoldFees);
      }
      if (imported.categoryGoldFees) {
        setCategoryGoldFees(imported.categoryGoldFees);
      }
      const goldSuffix =
        imported.customGoldFees || imported.categoryGoldFees
          ? ' & Gold fee overrides'
          : '';
      notify(
        `Imported ${imported.store.presets.length} presets${goldSuffix}`,
        'success'
      );
    },
    [notify]
  );

  const handleUpdateGoldFee = useCallback(
    (itemId: string, fee: number | null) => {
      setCustomGoldFees((prev) => {
        const copy = { ...prev };
        if (fee === null) {
          delete copy[itemId];
        } else {
          copy[itemId] = fee;
        }
        return copy;
      });
    },
    []
  );

  const handleUpdateCategoryGoldFee = useCallback(
    (category: ItemCategory, fee: number | null) => {
      setCategoryGoldFees((prev) => {
        const copy = { ...prev };
        if (fee === null) {
          delete copy[category];
        } else {
          copy[category] = fee;
        }
        return copy;
      });
    },
    []
  );

  const handleResetAllGoldFees = useCallback(() => {
    setCustomGoldFees({});
    setCategoryGoldFees({});
    notify('Reset all Ange Gold fees to poe2db defaults', 'info');
  }, [notify]);

  const handleRecheckBridge = useCallback(async () => {
    setCheckingBridge(true);
    try {
      const status = await pingTradeBridge(1000);
      if (status.connected) {
        notify(`Trade Bridge connected (v${status.version ?? '1.0.0'})`, 'success');
      } else {
        notify('Tampermonkey Bridge not detected on this tab', 'warning');
      }
    } finally {
      setCheckingBridge(false);
    }
  }, [notify]);

  const handleStartBulkTradeScan = useCallback(async () => {
    if (tradeScanProgress.running) return;
    tradeScanAbortRef.current?.abort();
    const controller = new AbortController();
    tradeScanAbortRef.current = controller;

    const result = await runBulkTradeScan({
      league: selectedLeague,
      snapshot,
      config: tradeScanConfig,
      enabledCategories: filters.enabledCategories,
      budgetEx: filters.budgetEx,
      signal: controller.signal,
      onProgress: (p) => setTradeScanProgress(p),
      onEdgesUpdate: (partialEdges) => {
        setLiveTradeEdges(partialEdges);
        setLiveTradeScannedAt(new Date().toISOString());
      },
    });

    if (result.edges.length > 0) {
      setLiveTradeEdges(result.edges);
      setLiveTradeScannedAt(result.scannedAt);
      await saveCachedTradeEdges(selectedLeague, result.edges, result.scannedAt);
      notify(
        `Merged ${result.edges.length} live TRADE pair${
          result.edges.length === 1 ? '' : 's'
        } for ${selectedLeague}`,
        'success'
      );
    } else if (result.progress.stopTone === 'error') {
      notify(result.progress.stopReason ?? 'Bulk Trade scan stopped', 'warning');
    }
  }, [
    tradeScanProgress.running,
    selectedLeague,
    snapshot,
    tradeScanConfig,
    filters.enabledCategories,
    filters.budgetEx,
    notify,
  ]);

  const handleAbortBulkTradeScan = useCallback(() => {
    tradeScanAbortRef.current?.abort();
  }, []);

  const handleClearTradeData = useCallback(async () => {
    tradeScanAbortRef.current?.abort();
    await clearCachedTradeEdges(selectedLeague);
    setLiveTradeEdges([]);
    setLiveTradeScannedAt(null);
    setTradeScanProgress((prev) => ({
      ...prev,
      running: false,
      completedPairs: 0,
      totalPairs: 0,
      edgesAddedCount: 0,
      offersFoundTotal: 0,
      skippedCount: 0,
      errorCount: 0,
      stopReason: null,
      stopTone: 'none',
      logs: [],
    }));
    notify(`Cleared live TRADE pairs for ${selectedLeague}`, 'info');
  }, [selectedLeague, notify]);

  const topLoop = scanResult.loops[0] ?? null;

  return (
    <div className="w-full max-w-[1920px] mx-auto flex min-h-screen bg-[#0b0d11] text-[#e5e7eb]">
      {/* LEFT SIDEBAR: Saved Presets */}
      <LeftPresetsSidebar
        collapsed={uiPrefs.leftSidebarCollapsed}
        onToggleCollapse={() =>
          setUiPrefs((prev) => ({
            ...prev,
            leftSidebarCollapsed: !prev.leftSidebarCollapsed,
          }))
        }
        presetStore={presetStore}
        activePresetId={activePresetId}
        onOpenSavePresetModal={(editing) =>
          setPresetModalState({ open: true, editing: editing ?? null })
        }
        onLoadPreset={handleLoadPreset}
        onDeletePreset={handleDeletePreset}
        onCreateFolder={handleCreateFolder}
        onToggleFolder={handleToggleFolder}
        onDeleteFolder={handleDeleteFolder}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
      />

      {/* CENTER COLUMN: Single Natural Browser Scroll */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        <CenterTopBar
          leftSidebarCollapsed={uiPrefs.leftSidebarCollapsed}
          onExpandLeftSidebar={() =>
            setUiPrefs((prev) => ({ ...prev, leftSidebarCollapsed: false }))
          }
          snapshot={effectiveSnapshot}
          dataSourceMode={dataSourceMode}
          onChangeDataSourceMode={handleChangeDataSourceMode}
          isRefreshing={isRefreshing}
          hasBestLoop={Boolean(topLoop)}
          onInspectBestLoop={() => {
            if (topLoop) setSelectedLoopKey(topLoop.loopKey);
          }}
          onOpenGoldFees={() => setGoldFeeModalOpen(true)}
          onCopyLink={handleCopyLink}
          onOpenShareModal={() => setShareModalOpen(true)}
          onOpenSavePreset={() =>
            setPresetModalState({ open: true, editing: null })
          }
          onOpenHelp={() => setHelpModalOpen(true)}
          onUpdateData={handleUpdateData}
          liveTradeEdgeCount={liveTradeEdges.length}
          isScanningTrade={tradeScanProgress.running}
          bridgeConnected={bridgeStatus.connected}
          onOpenTradeSync={() => setTradeSyncModalOpen(true)}
        />

        <main className="flex-1 px-4 py-3 space-y-3">
          <WorkspaceControlsBar
            baseCurrencies={baseCurrencies}
            selectedBaseCurrencies={filters.selectedBaseCurrencies}
            routeSearch={filters.routeSearch}
            pinnedAndEditedLoops={pinnedAndEditedLoops}
            onToggleBaseCurrency={handleToggleBaseCurrency}
            onChangeRouteSearch={(val) =>
              handleChangeFilters((prev) => ({ ...prev, routeSearch: val }))
            }
            onOpenLoop={(key) => setSelectedLoopKey(key)}
            onTogglePin={handleTogglePin}
            onResetLoopOverrides={handleResetLoopOverrides}
            onClearAllPinnedAndEdited={handleClearAllPinnedAndEdited}
          />

          <OpportunityTable
            loops={scanResult.loops}
            diagnostics={scanResult.diagnostics}
            filters={filters}
            divineRefPriceEx={divineRefPriceEx}
            selectedLoopKey={selectedLoopKey}
            pinnedSet={pinnedSet}
            loopOverridesMap={loopOverridesMap}
            sortField={filters.sortField}
            sortDirection={filters.sortDirection}
            isRefreshing={isRefreshing}
            onChangeSort={handleChangeSort}
            onSelectLoop={(key) => setSelectedLoopKey(key)}
            onTogglePin={handleTogglePin}
            onResetFilters={handleResetFilters}
            onQuickFixBudget={(budgetEx) => {
              handleChangeFilters((prev) => ({ ...prev, budgetEx }));
              notify(`Budget updated to ${budgetEx.toLocaleString('en-US')} Ex`, 'info');
            }}
            onQuickFixMinLiq={(minHourlyVolumeEx) => {
              handleChangeFilters((prev) => ({ ...prev, minHourlyVolumeEx }));
              notify(`Min Liq. lowered to ${minHourlyVolumeEx} Ex/h`, 'info');
            }}
            onQuickClearMaxGold={() => {
              handleChangeFilters((prev) => ({ ...prev, maxGold: null }));
              notify('Cleared Max Gold limit', 'info');
            }}
          />
        </main>

        {/* Subtle Center Footer matching ExileWeight */}
        <footer className="mt-auto border-t border-[#1f2430] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#647084]">
          <span>
            {snapshot.source === 'live-poeninja'
              ? 'Live Ange Snapshot (poe.ninja)'
              : snapshot.source === 'live-poe2scout'
                ? 'Live Ange Snapshot (poe2scout)'
                : snapshot.isFallback
                  ? 'Mock Fallback Snapshot'
                  : 'Mock Market Snapshot'}{' '}
            · PoE 2 Arbitrage Radar · Not affiliated with Grinding Gear Games
          </span>

          <div className="flex items-center gap-2.5">
            <span className="num text-[#8b95a8]">v{APP_VERSION}</span>
            <span className="text-[#2b3142]">|</span>
            <div className="relative">
              <button
                ref={devButtonRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={devMenuOpen}
                onClick={() => setDevMenuOpen((v) => !v)}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                  devMenuOpen || diagnosticsOpen
                    ? 'bg-[#1a1f2b] text-[#e8b04b]'
                    : 'text-[#8b95a8] hover:text-[#e5e7eb]'
                }`}
              >
                <Terminal className="w-3 h-3" />
                <span>Dev</span>
                <ChevronUp
                  className={`w-3 h-3 transition-transform ${
                    devMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <DevMenuPopover
                open={devMenuOpen}
                anchorRef={devButtonRef}
                onClose={() => setDevMenuOpen(false)}
                onOpenDiagnostics={() => setDiagnosticsOpen(true)}
              />
            </div>
          </div>
        </footer>
      </div>

      {/* RIGHT SIDEBAR: Arbitrage Engine & Quick Radar Filters */}
      <RightEngineSidebar
        filters={filters}
        onChangeFilters={handleChangeFilters}
        onResetFilters={handleResetFilters}
        topLoop={topLoop}
        diagnostics={scanResult.diagnostics}
        leagues={leagues}
        selectedLeague={selectedLeague}
        isRefreshingLeagues={isRefreshingLeagues}
        onSelectLeague={handleSelectLeague}
        onRefreshLeagues={handleRefreshLeagues}
        isLiveAngeOnlySnapshot={isLiveAngeOnlySnapshot}
        liveTradeEdgeCount={liveTradeEdges.length}
        liveTradeScannedAt={liveTradeScannedAt}
        divineRefPriceEx={divineRefPriceEx}
      />

      {/* Slide-Over Chain Calculator Drawer */}
      <ChainCalculatorDrawer
        loop={activeDrawerLoop}
        baselineLoop={activeBaselineLoop}
        league={selectedLeague}
        isPinned={Boolean(selectedLoopKey && pinnedSet.has(selectedLoopKey))}
        overrides={
          selectedLoopKey ? loopOverridesMap[selectedLoopKey] : undefined
        }
        defaultBudgetUnits={activeDefaultBudgetUnits}
        onClose={() => setSelectedLoopKey(null)}
        onTogglePin={handleTogglePin}
        onUpdateOverrides={handleUpdateLoopOverrides}
        onResetOverrides={handleResetLoopOverrides}
        onNotify={notify}
      />

      {/* Modals & Upward Dev Popover */}
      <BulkTradeSyncModal
        open={tradeSyncModalOpen}
        league={selectedLeague}
        bridgeStatus={bridgeStatus}
        checkingBridge={checkingBridge}
        staticTagCount={staticTagCount}
        config={tradeScanConfig}
        estimatedPairCount={estimatedTradePairCount}
        progress={tradeScanProgress}
        activeTradeEdgeCount={liveTradeEdges.length}
        lastScannedAt={liveTradeScannedAt}
        onChangeConfig={setTradeScanConfig}
        onRecheckBridge={handleRecheckBridge}
        onStartScan={handleStartBulkTradeScan}
        onAbortScan={handleAbortBulkTradeScan}
        onClearTradeData={handleClearTradeData}
        onNotify={notify}
        onClose={() => setTradeSyncModalOpen(false)}
      />

      <GoldFeeModal
        open={goldFeeModalOpen}
        items={effectiveSnapshot.items}
        customGoldFees={customGoldFees}
        categoryGoldFees={categoryGoldFees}
        goldFeesMeta={effectiveSnapshot.apiDiagnostics?.goldFeesMeta}
        onUpdateGoldFee={handleUpdateGoldFee}
        onUpdateCategoryGoldFee={handleUpdateCategoryGoldFee}
        onResetAllGoldFees={handleResetAllGoldFees}
        onClose={() => setGoldFeeModalOpen(false)}
      />

      <HelpModal open={helpModalOpen} onClose={() => setHelpModalOpen(false)} />

      <ShareModal
        open={shareModalOpen}
        filters={filters}
        onClose={() => setShareModalOpen(false)}
        onNotify={notify}
      />

      <PresetModal
        open={presetModalState.open}
        folders={presetStore.folders}
        editingPreset={presetModalState.editing}
        onSave={handleSavePreset}
        onClose={() => setPresetModalState({ open: false, editing: null })}
      />

      <DevDiagnosticsPopover
        open={diagnosticsOpen}
        snapshot={effectiveSnapshot}
        diagnostics={scanResult.diagnostics}
        dataSourceMode={dataSourceMode}
        selectedLeague={selectedLeague}
        onClose={() => setDiagnosticsOpen(false)}
        onResetCache={handleResetCache}
        onImportSnapshotJson={handleImportSnapshotJson}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((item) => item.id !== id))
        }
      />
    </div>
  );
}
