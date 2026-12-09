import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultFilters,
  decodeFiltersFromHash,
  encodeFiltersToHash,
  parseImportedPresetBackup,
  sanitizeFilters,
  serializePresetBackup,
  validateImportedPresetStore,
} from './storageService';
import { importRawSnapshotJson } from './marketService';

test('URL hash encodes and decodes RadarFilters accurately', () => {
  const filters = {
    ...createDefaultFilters(),
    maxSteps: 4 as const,
    budgetEx: 1000,
    marketStrategy: 'ANGE_ONLY' as const,
    minHourlyVolumeEx: 250,
    maxGold: 15000,
    liqWarnPct: 75,
    selectedBaseCurrencies: ['exalted', 'divine', 'chaos'],
    routeSearch: 'breach',
  };

  const hash = encodeFiltersToHash(filters);
  assert.ok(hash.startsWith('#s='));

  const decoded = decodeFiltersFromHash(hash);
  assert.ok(decoded);
  assert.equal(decoded.maxSteps, 4);
  assert.equal(decoded.budgetEx, 1000);
  assert.equal(decoded.marketStrategy, 'ANGE_ONLY');
  assert.equal(decoded.minHourlyVolumeEx, 250);
  assert.equal(decoded.maxGold, 15000);
  assert.equal(decoded.liqWarnPct, 75);
  assert.deepEqual(decoded.selectedBaseCurrencies, ['exalted', 'divine', 'chaos']);
  assert.equal(decoded.routeSearch, 'breach');
});

test('corrupted hash payloads and invalid JSON imports fail safely without throwing', () => {
  assert.equal(decodeFiltersFromHash('#s=%%%not-valid-base64%%%'), null);
  assert.equal(decodeFiltersFromHash('#unrelated=123'), null);
  assert.equal(validateImportedPresetStore('{not valid json'), null);
  assert.equal(validateImportedPresetStore('{"folders": "bad"}'), null);

  const sanitized = sanitizeFilters({
    budgetEx: -500,
    maxSteps: 99,
    minHourlyVolumeEx: Number.NaN,
  });
  assert.equal(sanitized.budgetEx, 300);
  assert.equal(sanitized.maxSteps, 3);
  assert.equal(sanitized.minHourlyVolumeEx, 100);
  // Legacy presets missing liqWarnPct default cleanly to 20
  assert.equal(sanitized.liqWarnPct, 20);

  // Out-of-bounds liqWarnPct values are clamped to 1..1000
  assert.equal(sanitizeFilters({ liqWarnPct: 0 }).liqWarnPct, 1);
  assert.equal(sanitizeFilters({ liqWarnPct: -10 }).liqWarnPct, 1);
  assert.equal(sanitizeFilters({ liqWarnPct: 5000 }).liqWarnPct, 1000);
  assert.equal(sanitizeFilters({ liqWarnPct: 100 }).liqWarnPct, 100);
});

test('importRawSnapshotJson normalizes valid /api/prices payloads and rejects invalid JSON', () => {
  const validPayload = JSON.stringify({
    source: 'live-poeninja',
    league: 'Rise of the Abyssal',
    fetchedAt: '2026-12-07T12:00:00.000Z',
    items: [
      {
        id: 'exalted',
        name: 'Exalted Orb',
        shortName: 'Ex',
        category: 'currency',
        isBaseCurrency: true,
        defaultGoldFeePerUnit: 25,
        refPriceEx: 1,
      },
      {
        id: 'divine',
        name: 'Divine Orb',
        shortName: 'Div',
        category: 'currency',
        isBaseCurrency: true,
        defaultGoldFeePerUnit: 120,
        refPriceEx: 145,
      },
    ],
    edges: [
      {
        id: 'e1',
        from: 'exalted',
        to: 'divine',
        market: 'ALVA',
        instantGive: 145,
        instantGet: 1,
        hourlyVolumeEx: 5000,
      },
      {
        id: 'e2',
        from: 'divine',
        to: 'exalted',
        market: 'ALVA',
        instantGive: 1,
        instantGet: 152,
        hourlyVolumeEx: 5000,
      },
    ],
    diagnostics: {
      provider: 'poeninja',
      elapsedMs: 184,
      totalItems: 2,
      totalEdges: 2,
      dualSideEdges: 2,
      endpointResults: [],
    },
  });

  const ok = importRawSnapshotJson(validPayload, 'Standard');
  assert.ok(ok.snapshot);
  assert.equal(ok.snapshot.source, 'live-poeninja');
  assert.equal(ok.snapshot.isFallback, false);
  assert.equal(ok.snapshot.items.length, 2);
  assert.equal(ok.snapshot.edges.length, 2);
  // Legacy 'ALVA' edges in imported JSON auto-normalize to 'ANGE'
  assert.ok(ok.snapshot.edges.every((e) => e.market === 'ANGE'));
  assert.equal(ok.snapshot.apiDiagnostics?.dualSideEdges, 2);

  const badJson = importRawSnapshotJson('{invalid', 'Standard');
  assert.equal(badJson.snapshot, null);
  assert.ok(badJson.error);

  const emptyEdges = importRawSnapshotJson('{"items":[],"edges":[]}', 'Standard');
  assert.equal(emptyEdges.snapshot, null);
  assert.ok(emptyEdges.error);
});

test('legacy ALVA_ONLY / alva-only / Alva Only Zero-Trade auto-migrate to ANGE_ONLY and backup JSON preserves Gold fees', () => {
  assert.equal(sanitizeFilters({ marketStrategy: 'ALVA_ONLY' }).marketStrategy, 'ANGE_ONLY');
  assert.equal(sanitizeFilters({ marketStrategy: 'alva-only' }).marketStrategy, 'ANGE_ONLY');
  assert.equal(sanitizeFilters({ marketStrategy: 'ANGE_ONLY' }).marketStrategy, 'ANGE_ONLY');

  const legacyPresetJson = JSON.stringify({
    folders: [{ id: 'f1', name: 'Starter', collapsed: false }],
    presets: [
      {
        id: 'preset_alva_pure',
        name: 'Alva Only Zero-Trade',
        folderId: 'f1',
        createdAt: '2026-12-01T00:00:00.000Z',
        note: 'Pure in-game Alva loops with 0 whisper friction.',
        filters: { marketStrategy: 'ALVA_ONLY', budgetEx: 500 },
      },
    ],
  });

  const migrated = validateImportedPresetStore(legacyPresetJson);
  assert.ok(migrated);
  assert.equal(migrated.presets[0].name, 'Ange Only Zero-Trade');
  assert.equal(migrated.presets[0].filters.marketStrategy, 'ANGE_ONLY');
  assert.ok(migrated.presets[0].note?.includes('Ange'));

  // Round-trip export/import with customGoldFees + categoryGoldFees
  const exported = serializePresetBackup(
    migrated,
    { exalted: 150, divine: 900 },
    { omens: 750, runes: 300 }
  );
  const parsed = parseImportedPresetBackup(exported);
  assert.ok(parsed);
  assert.equal(parsed.store.presets.length, 1);
  assert.deepEqual(parsed.customGoldFees, { exalted: 150, divine: 900 });
  assert.deepEqual(parsed.categoryGoldFees, { omens: 750, runes: 300 });
});


