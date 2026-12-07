import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultFilters,
  decodeFiltersFromHash,
  encodeFiltersToHash,
  sanitizeFilters,
  validateImportedPresetStore,
} from './storageService';

test('URL hash encodes and decodes RadarFilters accurately', () => {
  const filters = {
    ...createDefaultFilters(),
    maxSteps: 4 as const,
    budgetEx: 1000,
    marketStrategy: 'ALVA_ONLY' as const,
    minHourlyVolumeEx: 250,
    maxGold: 15000,
    selectedBaseCurrencies: ['exalted', 'divine', 'chaos'],
    routeSearch: 'breach',
  };

  const hash = encodeFiltersToHash(filters);
  assert.ok(hash.startsWith('#s='));

  const decoded = decodeFiltersFromHash(hash);
  assert.ok(decoded);
  assert.equal(decoded.maxSteps, 4);
  assert.equal(decoded.budgetEx, 1000);
  assert.equal(decoded.marketStrategy, 'ALVA_ONLY');
  assert.equal(decoded.minHourlyVolumeEx, 250);
  assert.equal(decoded.maxGold, 15000);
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
});
