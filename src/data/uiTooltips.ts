export interface UiTooltipExample {
  heading: string;
  body: string;
  tip?: string;
}

export interface UiTooltipEntry {
  title: string;
  description: string;
  example?: UiTooltipExample;
  defaultValue?: string;
}

export const UI_TOOLTIPS = {
  // 1. Top Action Bar
  top_expand_sidebar: {
    title: 'Expand Saved Presets Sidebar',
    description:
      'Restores the left preset library panel for loading, organizing, and exporting saved radar setups.',
  },
  top_data_mode: {
    title: 'Live / Mock Data Source',
    description:
      'Switch between live poe.ninja Ange Currency Exchange snapshots and the deterministic local mock market dataset.',
    defaultValue: 'Live',
  },
  top_inspect_best: {
    title: 'Inspect Best Loop',
    description:
      'Opens the top-ranked matching arbitrage chain directly in the exact integer Chain Calculator drawer.',
  },
  top_gold_fees: {
    title: 'Ange Gold Fees Table',
    description:
      'Inspect or customize per-item Ange Currency Exchange gold fees (synced from poe2db.tw/Currency_Exchange) and category fallback defaults.',
  },
  top_copy_link: {
    title: 'Copy Setup Link',
    description:
      'Encodes your current filters, budget, base currencies, and strategy into a shareable URL hash and copies it to clipboard.',
  },
  top_share_setup: {
    title: 'Share Setup Code',
    description:
      'Opens the Share & Import modal to copy a compact setup string or paste a setup shared by another player.',
  },
  top_save_preset: {
    title: 'Save Preset',
    description:
      'Saves your current filter configuration into the left preset sidebar with an optional note and folder.',
  },
  top_help: {
    title: 'Formulas & Arbitrage Guide',
    description:
      'Explains exact integer step simulation, stash dust handling, liquidity warnings, and Ange Gold fee math.',
  },
  top_update_data: {
    title: 'Update Market Data',
    description:
      'Forces a fresh snapshot fetch for the selected PoE 2 league, bypassing the 5-minute IndexedDB cache.',
  },
  top_trade_sync: {
    title: 'Bulk Trade Sync (Tampermonkey Bridge)',
    description:
      'Scans live PoE 2 Bulk Item Exchange listings through your browser session and merges 0-Gold TRADE pairs into the arbitrage graph.',
    defaultValue: 'ANGE only until synced',
  },

  // 2. Left Sidebar
  left_collapse_sidebar: {
    title: 'Collapse Sidebar',
    description:
      'Hides the Saved Presets sidebar to give the Opportunity Radar table maximum horizontal space.',
  },
  left_new_folder: {
    title: 'New Preset Folder',
    description:
      'Creates a collapsible folder to group flipping setups by budget tier, league phase, or strategy.',
  },
  left_save_current: {
    title: 'Save Current Setup',
    description:
      'Stores all active Right Sidebar filters and Base Currencies as a 1-click loadable preset.',
  },
  left_export_json: {
    title: 'Export Backup (.json)',
    description:
      'Downloads all saved folders, presets, and custom Ange Gold fee overrides as a portable JSON backup file.',
  },
  left_import_json: {
    title: 'Import Backup (.json)',
    description:
      'Restores folders, presets, and any custom Ange Gold fee overrides from an EXILEFLIP JSON backup file.',
  },

  // 3. Center Workspace Controls & Table Headers
  ws_base_currencies: {
    title: 'Base Currencies (Start & End)',
    description:
      'Loops must both start and end in one of the selected currencies so net profit is measured cleanly in liquid currency.',
    defaultValue: 'Exalted + Divine',
  },
  ws_base_exalted: {
    title: 'Exalted Orb Base',
    description:
      'Include arbitrage loops starting and ending in Exalted Orbs. Budget is used directly in Exalted units.',
    defaultValue: 'ON',
  },
  ws_base_divine: {
    title: 'Divine Orb Base',
    description:
      'Include arbitrage loops starting and ending in Divine Orbs. Requires budget >= 1 Divine in Exalted equivalent.',
    defaultValue: 'ON',
  },
  ws_base_other: {
    title: 'Other Base Currencies',
    description:
      'Add secondary base currencies (Chaos, Vaal, Alchemy, Regal, etc.) as valid loop start and end points.',
    defaultValue: 'None selected',
  },
  ws_route_search: {
    title: 'Filter Route / Item',
    description:
      'Filters displayed loops by item name, short name, or market tag (e.g. "Breach", "Div", "Ange", "Trade").',
  },
  ws_pinned_strip: {
    title: 'Pinned / Manually Edited Loops',
    description:
      'Tracks loops you pinned or manually adjusted in the Chain Calculator, even if current radar filters hide them.',
  },
  col_route: {
    title: 'Arbitrage Route',
    description:
      'Exact sequence of swaps from Start currency back to Start currency, tagged per hop with ANGE or TRADE execution.',
  },
  col_budget_used: {
    title: 'Budget Used',
    description:
      'Actual integer units deployed on Step 1 versus your total converted budget. Unspent remainder stays safely in stash.',
  },
  col_net_profit: {
    title: 'Net Profit',
    description:
      'Exact integer profit in the loop’s start currency after flooring every hop. Intermediate leftover dust is excluded.',
  },
  col_roi: {
    title: 'Real ROI %',
    description:
      'Net Profit divided by actual Deployed Capital on Step 1, accounting for integer rounding on every trade.',
  },
  col_gold_cost: {
    title: 'Total Gold Cost',
    description:
      'Combined Ange Currency Exchange gold fees across all ANGE steps. Conventional Bulk Trade steps cost 0 Gold.',
  },
  col_profit_per_1k_gold: {
    title: 'Profit / 1k Gold',
    description:
      'Currency earned per 1,000 Gold spent at Ange — the key efficiency metric when Gold is your bottleneck.',
  },
  col_liquidity: {
    title: 'Bottleneck Liquidity (Ex/h)',
    description:
      'Lowest estimated hourly volume (Ex/h) across all hops in the chain. Warns when budget exceeds your configured Liq. Warn %.',
  },

  // 4. Right Sidebar — Arbitrage Engine & Quick Radar Filters
  eng_mode_instant: {
    title: 'Instant (Taker) Mode',
    description:
      'Simulates immediate market execution against current Ange instant exchange ratios with zero wait time.',
    defaultValue: 'Instant (Taker)',
  },
  eng_mode_limit: {
    title: 'Limit (Maker) Mode',
    description:
      'Orderbook bid/ask spread placement where you wait for fills. Scheduled for a future stage.',
  },
  eng_max_steps: {
    title: 'Max Steps (2–4 Hops)',
    description:
      'Maximum number of swaps per closed loop. 3 steps finds triangular flips; 4 steps unlocks deeper cross-category chains.',
    defaultValue: '3',
  },
  eng_budget: {
    title: 'Budget (Ex equiv.)',
    description:
      'Capital per loop in Exalted equivalent. Automatically converts into integer units for Divine or other base currencies.',
    defaultValue: '300 Ex',
  },
  eng_kpi_matching: {
    title: 'Matching Loops',
    description:
      'Number of executable arbitrage chains passing all active strategy, liquidity, gold, and category filters.',
  },
  eng_kpi_top_net: {
    title: 'Top Net Profit / ROI',
    description:
      'Headline net profit and Real ROI % of the #1 ranked loop under your current Sort Order.',
  },
  eng_kpi_calc_time: {
    title: 'Engine Scan Time',
    description:
      'Total wall-clock time spent running O(1) Map-indexed DFS cycle discovery and exact integer simulation.',
  },
  flt_reset: {
    title: 'Reset Quick Filters',
    description:
      'Restores Max Steps, Budget, Strategy, Sort Order, Min Liq., Max Gold, Liq. Warn %, and Item Categories to recommended defaults.',
  },
  flt_league: {
    title: 'Active PoE 2 League',
    description:
      'Selects which Path of Exile 2 league economy to fetch prices for and link Bulk Trade searches against.',
    defaultValue: 'Current challenge league',
  },
  flt_league_refresh: {
    title: 'Refresh League List',
    description:
      'Re-queries live upstream endpoints to update the dropdown with currently active PoE 2 leagues.',
  },
  flt_strategy: {
    title: 'Market Strategy',
    description:
      'Controls whether loops may include conventional Bulk Trade hops: Hybrid (<= 1 Trade), Ange Only (0 Trade), or Any.',
    defaultValue: 'Hybrid ≤1T',
  },
  flt_sort_order: {
    title: 'Sort Order',
    description:
      'Ranks matching loops by Gold efficiency (Profit/1k g), raw Exalted-normalized Net Profit, or Real ROI %.',
    defaultValue: 'Profit/1k g',
  },
  flt_min_liq: {
    title: 'Min Liquidity (Ex/h)',
    description:
      'Excludes illiquid edges below this estimated hourly Exalted volume to filter out phantom low-volume traps.',
    defaultValue: '100',
  },
  flt_max_gold: {
    title: 'Max Gold Cap',
    description:
      'Hides loops whose total Ange Gold cost exceeds this cap. Leave blank for no upper Gold limit.',
    defaultValue: 'Any (blank)',
  },
  flt_liq_warn_pct: {
    title: 'Liquidity Slippage Limit (% of 1h Vol)',
    description:
      'Flags loops where your budget takes up too large a share of the market’s hourly trading volume — buying that much at once can push the price against you before you finish the chain.',
    example: {
      heading: 'Example (set to 20%):',
      body: 'If a step trades 1,000 Ex/h, budgets up to 200 Ex are safe. A 500 Ex budget (50% of hourly volume) triggers the warning.',
      tip: 'Tip: Raise to 50%–100% on slower leagues (e.g. Standard) or if you plan to split trades into smaller batches.',
    },
    defaultValue: '20%',
  },
  flt_profitable_only: {
    title: 'Profitable Only',
    description:
      'Shows only executable loops with strictly positive integer Net Profit (> 0). Turn OFF to inspect break-even paths.',
    defaultValue: 'ON',
  },
  flt_hide_liq_warn: {
    title: 'Hide Liquidity Warnings',
    description:
      'Hides loops where your budget exceeds your configured Liq. Warn % of the tightest step’s hourly volume (high slippage risk).',
    defaultValue: 'OFF',
  },
  flt_categories: {
    title: 'Item Categories',
    description:
      'Toggle which stackable PoE 2 item families the DFS scanner may route through as intermediate hops.',
    defaultValue: 'All 7 ON',
  },
  flt_categories_all_none: {
    title: 'Select All / None Categories',
    description:
      'Quickly enable all 7 stackable item categories or clear them before picking specific markets.',
  },
  flt_payload_preview: {
    title: 'Graph / Payload Preview',
    description:
      'Expands a compact JSON summary of your active filter payload and eligible graph edge counts.',
  },

  // 5. Chain Calculator Drawer
  calc_pin: {
    title: 'Pin Loop',
    description:
      'Pins this route into the Pinned / Manually Edited Loops strip so you can reopen it anytime.',
  },
  calc_reset: {
    title: 'Reset All Overrides',
    description:
      'Clears custom Loop Budget, manually typed ratios, market switches, and gold edits back to snapshot defaults.',
  },
  calc_budget: {
    title: 'Native Loop Budget',
    description:
      'Adjust how many integer units of the starting currency to simulate for this loop without changing your global sidebar budget.',
  },
  calc_market_switch: {
    title: 'Per-Step Market Switch (ANGE / TRADE)',
    description:
      'Override whether this hop executes at Ange (Gold fee) or via conventional PoE 2 Bulk Trade (0 Gold, live trade search).',
  },
  calc_ange_market_ratio: {
    title: 'Ange In-Game Market Ratio (Want : Have)',
    description:
      'Matches Ange’s in-game "Market Ratio" box where I WANT is on the left and I HAVE is on the right, with the smaller side normalized to 1.',
  },
  calc_ratio: {
    title: 'Unit-1 Exchange Ratio (I Want : I Have)',
    description:
      'Matches PoE 2 Ange’s exact left-to-right layout (I Want on the left, I Have on the right) normalized to 1 : X / X : 1. Accepts decimals with "." or ",".',
    example: {
      heading: 'Reading the direction hint:',
      body: 'On "1 : 8.89" (I Want : I Have), lower I Have on the right (↓) means paying fewer orbs per unit (better). On "1000 : 1", higher I Want on the left (↑) means receiving more orbs (better).',
      tip: 'Tip: If you type two non-1 numbers (e.g. 3 : 31), click "Normalize to 1" to snap to 1 : 10.33.',
    },
  },
  calc_gold_unit: {
    title: 'Step Gold Fee per Unit',
    description:
      'Ange Gold charged per received unit on this hop. Edit if in-game gold fee differs from the poe2db synced value.',
  },
  calc_check_bulk_trade: {
    title: 'Check Bulk Trade (0 Gold)',
    description:
      'Opens PoE 2 Official Bulk Trade pre-filled with this exact pair and minimum stock to check cheaper 0-Gold listings.',
  },
  calc_kept_in_stash: {
    title: 'Kept in Stash',
    description:
      'Unspent units of your starting currency on Step 1 due to integer ratio multiples — automatically returned in your final balance.',
  },
  calc_stash_dust: {
    title: 'Intermediate Stash Dust',
    description:
      'Leftover intermediate items that could not cleanly convert on the next hop. Conservatively excluded from Net Profit.',
  },
  calc_copy_item_name: {
    title: 'Copy Item Name',
    description:
      'Copies the exact item name to clipboard for instant Ctrl+V pasting into Ange’s Currency Exchange search bar.',
  },

  // 6. Bulk Trade Sync Modal & Active Trade Badge
  flt_market_trade_badge: {
    title: 'Live ANGE + TRADE Hybrid Graph',
    description:
      'Live conventional Bulk Trade pairs are merged alongside Ange Currency Exchange pairs. TRADE hops cost 0 Gold and unlock real cross-market arbitrage.',
    defaultValue: 'ANGE only until Trade Sync runs',
  },
  sync_scan_scope: {
    title: 'Bulk Trade Scan Scope',
    description:
      'Fast Safe fits inside one GGG 15/90s rate-limit window with zero cooldown. Standard and Deep / Active auto-pause between windows.',
    defaultValue: 'Fast Safe (12 queries · ~22s)',
  },
  sync_direction: {
    title: 'Scan Direction',
    description:
      'Buy on Trade scans Hub → Item (0-Gold entry to sell instantly at Ange). Both Directions also scans Item → Hub.',
    defaultValue: 'Buy on Trade (0g Entry)',
  },
  sync_hubs: {
    title: 'Hub Currencies',
    description:
      'Chooses which base currencies to query against target items. Always includes direct Exalted ↔ Divine and Chaos pairs.',
    defaultValue: 'Ex + Div',
  },
  sync_skip_top: {
    title: 'Skip Top Offers (Anti-Pricefixer)',
    description:
      'Ignores the cheapest N listings to filter fake undercutters and price-fixers, then takes the median of the next 5 valid offers.',
    defaultValue: '3',
  },
  sync_skip_afk: {
    title: 'Skip AFK Sellers',
    description:
      'Excludes listings whose seller account is currently marked AFK or DND on official PoE 2 Bulk Trade.',
    defaultValue: 'ON',
  },
} as const satisfies Record<string, UiTooltipEntry>;

export type UiTooltipKey = keyof typeof UI_TOOLTIPS;
