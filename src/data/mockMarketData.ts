import type { Item, MarketEdge, MarketSnapshot } from '../types/market';
import { resolveDefaultItemGoldFee } from './goldFees';
import { normalizeToUnitRatio } from '../utils/ratioFormat';
import { SCHEMA_VERSION } from '../version';

type RawMockItem = Omit<Item, 'defaultGoldFeePerUnit' | 'goldFeePerUnit' | 'goldFeeSource'>;

const RAW_MOCK_ITEMS: RawMockItem[] = [
  // Base Currencies (11) — Exalted & Divine enabled by default
  { id: 'exalted', name: 'Exalted Orb', shortName: 'Ex', category: 'currency', isBaseCurrency: true, refPriceEx: 1 },
  { id: 'divine', name: 'Divine Orb', shortName: 'Div', category: 'currency', isBaseCurrency: true, refPriceEx: 150 },
  { id: 'chaos', name: 'Chaos Orb', shortName: 'Chaos', category: 'currency', isBaseCurrency: true, refPriceEx: 4 },
  { id: 'vaal', name: 'Vaal Orb', shortName: 'Vaal', category: 'currency', isBaseCurrency: true, refPriceEx: 2 },
  { id: 'regal', name: 'Regal Orb', shortName: 'Regal', category: 'currency', isBaseCurrency: true, refPriceEx: 0.5 },
  { id: 'alchemy', name: 'Orb of Alchemy', shortName: 'Alch', category: 'currency', isBaseCurrency: true, refPriceEx: 0.8 },
  { id: 'annul', name: 'Orb of Annulment', shortName: 'Annul', category: 'currency', isBaseCurrency: true, refPriceEx: 18 },
  { id: 'chance', name: 'Orb of Chance', shortName: 'Chance', category: 'currency', isBaseCurrency: true, refPriceEx: 6 },
  { id: 'transmute', name: 'Orb of Transmutation', shortName: 'Transm', category: 'currency', isBaseCurrency: true, refPriceEx: 0.05 },
  { id: 'augment', name: 'Orb of Augmentation', shortName: 'Aug', category: 'currency', isBaseCurrency: true, refPriceEx: 0.04 },
  { id: 'mirror', name: 'Mirror of Kalandra', shortName: 'Mirror', category: 'currency', isBaseCurrency: true, refPriceEx: 32000 },

  // Essences (3)
  { id: 'ess_elec', name: 'Greater Essence of Electricity', shortName: 'G.Elec', category: 'essences', isBaseCurrency: false, refPriceEx: 15 },
  { id: 'ess_haste', name: 'Greater Essence of Haste', shortName: 'G.Haste', category: 'essences', isBaseCurrency: false, refPriceEx: 22 },
  { id: 'ess_ruin', name: 'Greater Essence of Ruin', shortName: 'G.Ruin', category: 'essences', isBaseCurrency: false, refPriceEx: 12 },

  // Omens (3)
  { id: 'omen_whittling', name: 'Omen of Whittling', shortName: 'Whittling', category: 'omens', isBaseCurrency: false, refPriceEx: 240 },
  { id: 'omen_erasure', name: 'Omen of Dextral Erasure', shortName: 'D.Erasure', category: 'omens', isBaseCurrency: false, refPriceEx: 180 },
  { id: 'omen_amelioration', name: 'Omen of Amelioration', shortName: 'Amelior.', category: 'omens', isBaseCurrency: false, refPriceEx: 40 },

  // Catalysts (3)
  { id: 'cat_neural', name: 'Neural Catalyst', shortName: 'Neural', category: 'catalysts', isBaseCurrency: false, refPriceEx: 10 },
  { id: 'cat_adaptive', name: 'Adaptive Catalyst', shortName: 'Adaptive', category: 'catalysts', isBaseCurrency: false, refPriceEx: 12 },
  { id: 'cat_flesh', name: 'Flesh Catalyst', shortName: 'Flesh', category: 'catalysts', isBaseCurrency: false, refPriceEx: 3 },

  // Distilled Emotions (3)
  { id: 'dist_isolation', name: 'Distilled Isolation', shortName: 'D.Isol', category: 'distilled', isBaseCurrency: false, refPriceEx: 360 },
  { id: 'dist_suffering', name: 'Distilled Suffering', shortName: 'D.Suffer', category: 'distilled', isBaseCurrency: false, refPriceEx: 60 },
  { id: 'dist_paranoia', name: 'Distilled Paranoia', shortName: 'D.Para', category: 'distilled', isBaseCurrency: false, refPriceEx: 10 },

  // Fragments (4)
  { id: 'frag_breach', name: 'Breachstone', shortName: 'Breachst', category: 'fragments', isBaseCurrency: false, refPriceEx: 40 },
  { id: 'frag_simu', name: 'Simulacrum', shortName: 'Simulac', category: 'fragments', isBaseCurrency: false, refPriceEx: 72 },
  { id: 'frag_audience', name: 'Audience with the King', shortName: 'Audience', category: 'fragments', isBaseCurrency: false, refPriceEx: 480 },
  { id: 'frag_crisis', name: 'Crisis Fragment', shortName: 'Crisis', category: 'fragments', isBaseCurrency: false, refPriceEx: 30 },

  // Runes & Soul Cores (3)
  { id: 'rune_azcapa', name: 'Soul Core of Azcapa', shortName: 'Azcapa', category: 'runes', isBaseCurrency: false, refPriceEx: 160 },
  { id: 'rune_zalatl', name: 'Soul Core of Zalatl', shortName: 'Zalatl', category: 'runes', isBaseCurrency: false, refPriceEx: 28 },
  { id: 'rune_iron', name: 'Iron Rune', shortName: 'Iron Rune', category: 'runes', isBaseCurrency: false, refPriceEx: 1 },
];

export const MOCK_ITEMS: Item[] = RAW_MOCK_ITEMS.map((item) => {
  const { goldFeePerUnit, goldFeeSource } = resolveDefaultItemGoldFee(
    item.name,
    item.category
  );
  return {
    ...item,
    defaultGoldFeePerUnit: goldFeePerUnit,
    goldFeePerUnit,
    goldFeeSource,
  };
});

interface RawEdge {
  from: string;
  to: string;
  market: 'ANGE' | 'TRADE';
  give: number;
  get: number;
  vol: number;
  minStock?: number;
}

const RAW_EDGES: RawEdge[] = [
  // =========================================================================
  // 1. CORE CURRENCY PAIR SPREADS (Normal ~2.5% - 5% spread, non-profitable alone)
  // =========================================================================
  { from: 'exalted', to: 'divine', market: 'ANGE', give: 154, get: 1, vol: 5800 },
  { from: 'divine', to: 'exalted', market: 'ANGE', give: 1, get: 148, vol: 5400 },
  { from: 'exalted', to: 'divine', market: 'TRADE', give: 153, get: 1, vol: 3400, minStock: 3 },
  { from: 'divine', to: 'exalted', market: 'TRADE', give: 1, get: 147, vol: 3100, minStock: 200 },

  { from: 'exalted', to: 'chaos', market: 'ANGE', give: 9, get: 2, vol: 4100 },
  { from: 'chaos', to: 'exalted', market: 'ANGE', give: 1, get: 4, vol: 3800 },
  { from: 'divine', to: 'chaos', market: 'ANGE', give: 1, get: 36, vol: 2600 },
  { from: 'chaos', to: 'divine', market: 'ANGE', give: 39, get: 1, vol: 2400 },

  { from: 'exalted', to: 'vaal', market: 'ANGE', give: 2, get: 1, vol: 2800 },
  { from: 'vaal', to: 'exalted', market: 'ANGE', give: 11, get: 21, vol: 2400 },
  { from: 'chaos', to: 'vaal', market: 'ANGE', give: 1, get: 2, vol: 1650 },
  { from: 'vaal', to: 'chaos', market: 'ANGE', give: 9, get: 4, vol: 1450 },

  { from: 'exalted', to: 'regal', market: 'ANGE', give: 5, get: 11, vol: 2500 },
  { from: 'regal', to: 'exalted', market: 'ANGE', give: 11, get: 5, vol: 2600 },
  { from: 'exalted', to: 'alchemy', market: 'ANGE', give: 5, get: 6, vol: 1900 },
  { from: 'alchemy', to: 'exalted', market: 'ANGE', give: 5, get: 4, vol: 1850 },

  { from: 'exalted', to: 'annul', market: 'ANGE', give: 18, get: 1, vol: 1600 },
  { from: 'annul', to: 'exalted', market: 'ANGE', give: 1, get: 17, vol: 1550 },
  { from: 'divine', to: 'annul', market: 'ANGE', give: 1, get: 8, vol: 1200 },
  { from: 'annul', to: 'divine', market: 'ANGE', give: 9, get: 1, vol: 1150 },

  { from: 'exalted', to: 'chance', market: 'ANGE', give: 8, get: 1, vol: 1800 },
  { from: 'chance', to: 'exalted', market: 'ANGE', give: 1, get: 7, vol: 1900 },
  { from: 'exalted', to: 'transmute', market: 'ANGE', give: 1, get: 20, vol: 2200 },
  { from: 'transmute', to: 'exalted', market: 'ANGE', give: 22, get: 1, vol: 1800 },
  { from: 'transmute', to: 'augment', market: 'ANGE', give: 4, get: 5, vol: 1900 },
  { from: 'augment', to: 'transmute', market: 'ANGE', give: 7, get: 5, vol: 1500 },
  { from: 'exalted', to: 'augment', market: 'ANGE', give: 1, get: 20, vol: 1400 },
  { from: 'augment', to: 'exalted', market: 'ANGE', give: 24, get: 1, vol: 1300 },

  { from: 'divine', to: 'mirror', market: 'ANGE', give: 225, get: 1, vol: 420 },
  { from: 'mirror', to: 'divine', market: 'ANGE', give: 1, get: 210, vol: 380 },
  { from: 'divine', to: 'mirror', market: 'TRADE', give: 215, get: 1, vol: 650, minStock: 1 },
  { from: 'mirror', to: 'divine', market: 'TRADE', give: 1, get: 205, vol: 520, minStock: 205 },

  // =========================================================================
  // 2. HYBRID ARBITRAGE LOOPS (<= 1 TRADE step, 5%-22% ROI, healthy liquidity)
  // =========================================================================
  // Hybrid 1 (2-step): Ex -> [TRADE] Breachstone -> [ANGE] Ex (+13.9% ROI, 1950 Ex/h)
  { from: 'exalted', to: 'frag_breach', market: 'TRADE', give: 36, get: 1, vol: 1950, minStock: 8 },
  { from: 'frag_breach', to: 'exalted', market: 'ANGE', give: 1, get: 41, vol: 2200 },
  { from: 'exalted', to: 'frag_breach', market: 'ANGE', give: 42, get: 1, vol: 2100 },
  { from: 'frag_breach', to: 'divine', market: 'ANGE', give: 4, get: 1, vol: 1750 },
  { from: 'divine', to: 'frag_breach', market: 'ANGE', give: 1, get: 3, vol: 1650 },

  // Hybrid 2 (2-step): Ex -> [TRADE] G.Elec -> [ANGE] Ex (+14.3% ROI, 1680 Ex/h)
  { from: 'exalted', to: 'ess_elec', market: 'TRADE', give: 14, get: 1, vol: 1680, minStock: 15 },
  { from: 'ess_elec', to: 'exalted', market: 'ANGE', give: 1, get: 16, vol: 1900 },
  { from: 'exalted', to: 'ess_elec', market: 'ANGE', give: 17, get: 1, vol: 1800 },
  { from: 'ess_elec', to: 'divine', market: 'ANGE', give: 10, get: 1, vol: 1200 },
  { from: 'divine', to: 'ess_elec', market: 'ANGE', give: 1, get: 9, vol: 1150 },

  // Hybrid 3 (3-step + Integer Floor test at 100 Ex!):
  // Ex -> [TRADE] Simulacrum (68:1) -> [ANGE] Divine (2:1) -> [ANGE] Ex (1:148)
  // At 100 Ex: 1 Simu -> 0 Div (eliminated!). At 300 Ex: 4 Simu -> 2 Div -> 296 Ex (+24 Ex, +8.8% ROI)
  { from: 'exalted', to: 'frag_simu', market: 'TRADE', give: 68, get: 1, vol: 1750, minStock: 4 },
  { from: 'frag_simu', to: 'divine', market: 'ANGE', give: 2, get: 1, vol: 2100 },
  { from: 'divine', to: 'frag_simu', market: 'ANGE', give: 1, get: 2, vol: 1900 },
  { from: 'exalted', to: 'frag_simu', market: 'ANGE', give: 77, get: 1, vol: 1600 },
  { from: 'frag_simu', to: 'exalted', market: 'ANGE', give: 1, get: 67, vol: 1500 },

  // Hybrid 4 (3-step with moderate vol = 1120 -> Liq Warning at 300 Ex):
  // Ex -> [TRADE] G.Haste (20:1) -> [ANGE] Chaos (1:6) -> [ANGE] Ex (1:4) (+20.0% ROI)
  { from: 'exalted', to: 'ess_haste', market: 'TRADE', give: 20, get: 1, vol: 1120, minStock: 10 },
  { from: 'ess_haste', to: 'chaos', market: 'ANGE', give: 1, get: 6, vol: 1400 },
  { from: 'chaos', to: 'ess_haste', market: 'ANGE', give: 7, get: 1, vol: 1250 },
  { from: 'exalted', to: 'ess_haste', market: 'ANGE', give: 25, get: 1, vol: 1450 },
  { from: 'ess_haste', to: 'exalted', market: 'ANGE', give: 1, get: 19, vol: 1350 },

  // Hybrid 5 (3-step): Ex -> [ANGE] Vaal (2:1) -> [TRADE] Neural Catalyst (5:1) -> [ANGE] Ex (1:11) (+10.0% ROI)
  { from: 'vaal', to: 'cat_neural', market: 'TRADE', give: 5, get: 1, vol: 1550, minStock: 20 },
  { from: 'cat_neural', to: 'exalted', market: 'ANGE', give: 1, get: 11, vol: 1800 },
  { from: 'exalted', to: 'cat_neural', market: 'ANGE', give: 12, get: 1, vol: 1700 },
  { from: 'cat_neural', to: 'vaal', market: 'ANGE', give: 1, get: 5, vol: 1100 },

  // Divine-start Hybrid Loop (High-budget integer-floor test!):
  // Div -> [TRADE] Adaptive Catalyst (1:14) -> [ANGE] Div (12:1) (+16.7% raw, 0 Div at 300 Ex, +1 Div at 1000 Ex!)
  { from: 'divine', to: 'cat_adaptive', market: 'TRADE', give: 1, get: 14, vol: 2100, minStock: 28 },
  { from: 'cat_adaptive', to: 'divine', market: 'ANGE', give: 12, get: 1, vol: 2300 },
  { from: 'exalted', to: 'cat_adaptive', market: 'ANGE', give: 13, get: 1, vol: 1750 },
  { from: 'cat_adaptive', to: 'exalted', market: 'ANGE', give: 1, get: 11, vol: 1680 },

  // Divine-start Hybrid Loop 2 (Omen of Amelioration, profitable at 5k Ex):
  // Div -> [TRADE] Amelior. (1:4) -> [ANGE] Div (7:2) (+14.3% raw)
  { from: 'divine', to: 'omen_amelioration', market: 'TRADE', give: 1, get: 4, vol: 1600, minStock: 8 },
  { from: 'omen_amelioration', to: 'divine', market: 'ANGE', give: 7, get: 2, vol: 1800 },
  { from: 'exalted', to: 'omen_amelioration', market: 'ANGE', give: 44, get: 1, vol: 1300 },
  { from: 'omen_amelioration', to: 'exalted', market: 'ANGE', give: 1, get: 37, vol: 1250 },

  // =========================================================================
  // 3. PURE ANGE 3-STEP LOOPS (Smaller margins 5%-9.3%, higher Gold costs)
  // =========================================================================
  // Pure ANGE 1: Ex -> [ANGE] Distilled Paranoia (10:1) -> [ANGE] Chaos (4:11) -> [ANGE] Ex (1:4) (+9.3% ROI)
  { from: 'exalted', to: 'dist_paranoia', market: 'ANGE', give: 10, get: 1, vol: 1900 },
  { from: 'dist_paranoia', to: 'chaos', market: 'ANGE', give: 4, get: 11, vol: 1650 },
  { from: 'chaos', to: 'dist_paranoia', market: 'ANGE', give: 3, get: 1, vol: 1400 },
  { from: 'dist_paranoia', to: 'exalted', market: 'ANGE', give: 1, get: 9, vol: 1700 },

  // Pure ANGE 2: Ex -> [ANGE] Flesh Catalyst (3:1) -> [ANGE] Regal (1:7) -> [ANGE] Ex (11:5) (+6.0% ROI)
  { from: 'exalted', to: 'cat_flesh', market: 'ANGE', give: 3, get: 1, vol: 2100 },
  { from: 'cat_flesh', to: 'regal', market: 'ANGE', give: 1, get: 7, vol: 1750 },
  { from: 'regal', to: 'cat_flesh', market: 'ANGE', give: 8, get: 1, vol: 1300 },
  { from: 'cat_flesh', to: 'exalted', market: 'ANGE', give: 2, get: 5, vol: 1600 },

  // Pure ANGE 3: Ex -> [ANGE] Annul (18:1) -> [ANGE] Vaal (1:10) -> [ANGE] Ex (11:21) (+5.9% ROI)
  { from: 'annul', to: 'vaal', market: 'ANGE', give: 1, get: 10, vol: 1550 },
  { from: 'vaal', to: 'annul', market: 'ANGE', give: 11, get: 1, vol: 1200 },

  // =========================================================================
  // 4. 0-GOLD PURE TRADE LOOP (Revealed when Market Strategy = 'ANY')
  // =========================================================================
  { from: 'exalted', to: 'frag_crisis', market: 'TRADE', give: 28, get: 1, vol: 1620, minStock: 10 },
  { from: 'frag_crisis', to: 'exalted', market: 'TRADE', give: 1, get: 31, vol: 1540, minStock: 250 },
  { from: 'exalted', to: 'frag_crisis', market: 'ANGE', give: 32, get: 1, vol: 1700 },
  { from: 'frag_crisis', to: 'exalted', market: 'ANGE', give: 1, get: 27, vol: 1650 },
  { from: 'frag_crisis', to: 'divine', market: 'ANGE', give: 6, get: 1, vol: 1200 },
  { from: 'divine', to: 'frag_crisis', market: 'ANGE', give: 1, get: 5, vol: 1150 },

  // =========================================================================
  // 5. 4-STEP LOOPS (Revealed when Max Steps = 4)
  // =========================================================================
  // 4-Step Hybrid: Ex -> [TRADE] Iron Rune (1:1) -> [ANGE] Alch (2:3) -> [ANGE] Chance (9:1) -> [ANGE] Ex (1:7)
  { from: 'exalted', to: 'rune_iron', market: 'TRADE', give: 1, get: 1, vol: 2400, minStock: 100 },
  { from: 'rune_iron', to: 'alchemy', market: 'ANGE', give: 2, get: 3, vol: 1800 },
  { from: 'alchemy', to: 'chance', market: 'ANGE', give: 9, get: 1, vol: 1650 },
  { from: 'chance', to: 'alchemy', market: 'ANGE', give: 1, get: 8, vol: 1200 },
  { from: 'exalted', to: 'rune_iron', market: 'ANGE', give: 6, get: 5, vol: 1700 },
  { from: 'rune_iron', to: 'exalted', market: 'ANGE', give: 5, get: 4, vol: 1650 },

  // 4-Step Pure ANGE: Ex -> [ANGE] Transm (1:20) -> [ANGE] Aug (4:5) -> [ANGE] G.Ruin (250:1) -> [ANGE] Ex (1:12)
  { from: 'augment', to: 'ess_ruin', market: 'ANGE', give: 250, get: 1, vol: 1600 },
  { from: 'ess_ruin', to: 'exalted', market: 'ANGE', give: 1, get: 12, vol: 1750 },
  { from: 'exalted', to: 'ess_ruin', market: 'ANGE', give: 13, get: 1, vol: 1650 },
  { from: 'ess_ruin', to: 'chaos', market: 'ANGE', give: 1, get: 3, vol: 1200 },

  // =========================================================================
  // 6. PHANTOM TRAP LOOPS (Huge ROI +150% to +220%, tiny liquidity 15 / 28 Ex/h)
  // =========================================================================
  // Phantom Trap 1 (Hybrid): Ex -> [TRADE] D.Erasure (95:1, vol: 15) -> [ANGE] Ex (1:240, vol: 180)
  { from: 'exalted', to: 'omen_erasure', market: 'TRADE', give: 95, get: 1, vol: 15, minStock: 2 },
  { from: 'omen_erasure', to: 'exalted', market: 'ANGE', give: 1, get: 240, vol: 180 },
  { from: 'exalted', to: 'omen_erasure', market: 'ANGE', give: 255, get: 1, vol: 220 },
  { from: 'omen_erasure', to: 'divine', market: 'ANGE', give: 1, get: 1, vol: 190 },

  // Phantom Trap 2 (Pure ANGE): Ex -> [ANGE] Azcapa (55:1, vol: 28) -> [ANGE] Ex (1:175, vol: 420)
  { from: 'exalted', to: 'rune_azcapa', market: 'ANGE', give: 55, get: 1, vol: 28 },
  { from: 'rune_azcapa', to: 'exalted', market: 'ANGE', give: 1, get: 175, vol: 420 },
  { from: 'divine', to: 'rune_azcapa', market: 'ANGE', give: 5, get: 4, vol: 340 },
  { from: 'rune_azcapa', to: 'divine', market: 'ANGE', give: 1, get: 1, vol: 310 },

  // =========================================================================
  // 7. ADDITIONAL REALISTIC MARKET EDGES (Graph density + normal spreads)
  // =========================================================================
  { from: 'exalted', to: 'omen_whittling', market: 'ANGE', give: 255, get: 1, vol: 980 },
  { from: 'omen_whittling', to: 'exalted', market: 'ANGE', give: 1, get: 235, vol: 920 },
  { from: 'divine', to: 'omen_whittling', market: 'ANGE', give: 9, get: 5, vol: 1100 },
  { from: 'omen_whittling', to: 'divine', market: 'ANGE', give: 2, get: 3, vol: 1050 },

  { from: 'exalted', to: 'dist_isolation', market: 'ANGE', give: 380, get: 1, vol: 840 },
  { from: 'dist_isolation', to: 'exalted', market: 'ANGE', give: 1, get: 350, vol: 790 },
  { from: 'divine', to: 'dist_isolation', market: 'ANGE', give: 5, get: 2, vol: 950 },
  { from: 'dist_isolation', to: 'divine', market: 'ANGE', give: 1, get: 2, vol: 910 },

  { from: 'exalted', to: 'dist_suffering', market: 'ANGE', give: 63, get: 1, vol: 1420 },
  { from: 'dist_suffering', to: 'exalted', market: 'ANGE', give: 1, get: 58, vol: 1380 },
  { from: 'divine', to: 'dist_suffering', market: 'ANGE', give: 2, get: 5, vol: 1200 },
  { from: 'dist_suffering', to: 'divine', market: 'ANGE', give: 3, get: 1, vol: 1150 },

  { from: 'exalted', to: 'frag_audience', market: 'ANGE', give: 505, get: 1, vol: 760 },
  { from: 'frag_audience', to: 'exalted', market: 'ANGE', give: 1, get: 465, vol: 720 },
  { from: 'divine', to: 'frag_audience', market: 'ANGE', give: 7, get: 2, vol: 880 },
  { from: 'frag_audience', to: 'divine', market: 'ANGE', give: 1, get: 3, vol: 860 },

  { from: 'exalted', to: 'rune_zalatl', market: 'ANGE', give: 30, get: 1, vol: 1450 },
  { from: 'rune_zalatl', to: 'exalted', market: 'ANGE', give: 1, get: 27, vol: 1390 },
  { from: 'exalted', to: 'rune_zalatl', market: 'TRADE', give: 28, get: 1, vol: 1250, minStock: 10 },
  { from: 'rune_zalatl', to: 'chaos', market: 'ANGE', give: 1, get: 6, vol: 1100 },
  { from: 'chaos', to: 'rune_zalatl', market: 'ANGE', give: 8, get: 1, vol: 1050 },

  { from: 'chaos', to: 'frag_breach', market: 'ANGE', give: 11, get: 1, vol: 1120 },
  { from: 'frag_breach', to: 'chaos', market: 'ANGE', give: 1, get: 9, vol: 1080 },
  { from: 'chaos', to: 'ess_elec', market: 'ANGE', give: 4, get: 1, vol: 980 },
  { from: 'ess_elec', to: 'chaos', market: 'ANGE', give: 3, get: 11, vol: 960 },
  { from: 'vaal', to: 'cat_flesh', market: 'ANGE', give: 2, get: 1, vol: 890 },
  { from: 'cat_flesh', to: 'vaal', market: 'ANGE', give: 3, get: 4, vol: 850 },
];

export function createMockSnapshot(
  updatedAt = '2026-12-07T19:20:00.000Z',
  league = 'Forbidden Rites',
  options?: {
    isFallback?: boolean;
    statusReason?: string;
    lastApiError?: MarketSnapshot['lastApiError'];
  }
): MarketSnapshot {
  const edges: MarketEdge[] = RAW_EDGES.map((raw, idx) => {
    const norm = normalizeToUnitRatio(raw.give, raw.get);
    return {
      id: `e_${idx + 1}_${raw.from}_${raw.to}_${raw.market.toLowerCase()}`,
      from: raw.from,
      to: raw.to,
      market: raw.market,
      instantGive: norm.unitGive,
      instantGet: norm.unitGet,
      limitGive: null,
      limitGet: null,
      hourlyVolumeEx: raw.vol,
      minBulkStock: raw.minStock,
      updatedAt,
    };
  });

  return {
    version: SCHEMA_VERSION,
    source: 'mock',
    league,
    updatedAt,
    fetchedAt: updatedAt,
    isFallback: options?.isFallback ?? false,
    statusReason: options?.statusReason,
    ...(options?.lastApiError ? { lastApiError: options.lastApiError } : {}),
    items: MOCK_ITEMS,
    edges,
  };
}
