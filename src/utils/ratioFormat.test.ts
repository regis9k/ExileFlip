import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeRateDeltaPct,
  formatAlvaMarketRatio,
  formatAngeMarketRatio,
  formatUnitValue,
  needsUnitNormalization,
  normalizeToUnitRatio,
  parseDecimalInput,
  ratiosApproximatelyEqual,
  roundSmart,
} from './ratioFormat';

test('roundSmart rounds >=1000 to integer and <1000 to up to 2 decimal places', () => {
  assert.equal(roundSmart(1000.4), 1000);
  assert.equal(roundSmart(1250.6), 1251);
  assert.equal(roundSmart(80 / 9), 8.89);
  assert.equal(roundSmart(65 / 6), 10.83);
  assert.equal(roundSmart(31 / 3), 10.33);
  assert.equal(roundSmart(4), 4);
  assert.equal(roundSmart(0), 1);
  assert.equal(roundSmart(Number.NaN), 1);
});

test('normalizeToUnitRatio normalizes smaller side to 1 matching Ange Market Ratio rules', () => {
  assert.deepEqual(normalizeToUnitRatio(80, 9), {
    unitGive: 8.89,
    unitGet: 1,
    variableSide: 'give',
    valid: true,
  });

  assert.deepEqual(normalizeToUnitRatio(65, 6), {
    unitGive: 10.83,
    unitGet: 1,
    variableSide: 'give',
    valid: true,
  });

  assert.deepEqual(normalizeToUnitRatio(3, 31), {
    unitGive: 1,
    unitGet: 10.33,
    variableSide: 'get',
    valid: true,
  });

  assert.deepEqual(normalizeToUnitRatio(1, 1000), {
    unitGive: 1,
    unitGet: 1000,
    variableSide: 'get',
    valid: true,
  });

  assert.deepEqual(normalizeToUnitRatio(1000.4, 1), {
    unitGive: 1000,
    unitGet: 1,
    variableSide: 'give',
    valid: true,
  });

  assert.deepEqual(normalizeToUnitRatio(4, 1), {
    unitGive: 4,
    unitGet: 1,
    variableSide: 'give',
    valid: true,
  });

  assert.deepEqual(normalizeToUnitRatio(1, 1), {
    unitGive: 1,
    unitGet: 1,
    variableSide: 'equal',
    valid: true,
  });

  assert.deepEqual(normalizeToUnitRatio(0, 5), {
    unitGive: 1,
    unitGet: 1,
    variableSide: 'equal',
    valid: false,
  });
});

test('formatUnitValue strips trailing zeros cleanly', () => {
  assert.equal(formatUnitValue(4), '4');
  assert.equal(formatUnitValue(4.0), '4');
  assert.equal(formatUnitValue(10.33), '10.33');
  assert.equal(formatUnitValue(8.89), '8.89');
  assert.equal(formatUnitValue(1000), '1000');
  assert.equal(formatUnitValue(1.5), '1.5');
  assert.equal(formatUnitValue(0), '0');
});

test('formatAngeMarketRatio displays Want : Have (Get : Give) normalized to 1', () => {
  assert.equal(formatAngeMarketRatio(8.89, 1), '1 : 8.89');
  assert.equal(formatAngeMarketRatio(1, 1000), '1000 : 1');
  assert.equal(formatAngeMarketRatio(80, 9), '1 : 8.89');
  assert.equal(formatAngeMarketRatio(3, 31), '10.33 : 1');
  assert.equal(formatAngeMarketRatio(1, 1), '1 : 1');
  assert.equal(formatAngeMarketRatio(0, 5), '— : —');
  // Backward-compat alias stays identical
  assert.equal(formatAlvaMarketRatio(80, 9), formatAngeMarketRatio(80, 9));
});

test('parseDecimalInput accepts both dot and comma decimal separators and rejects junk', () => {
  assert.equal(parseDecimalInput('10,33'), 10.33);
  assert.equal(parseDecimalInput('8.89'), 8.89);
  assert.equal(parseDecimalInput('  4,5  '), 4.5);
  assert.equal(parseDecimalInput(''), 0);
  assert.equal(parseDecimalInput('abc'), null);
  assert.equal(parseDecimalInput('10..5'), null);
  assert.equal(parseDecimalInput('-5'), null);
});

test('computeRateDeltaPct, ratiosApproximatelyEqual, and needsUnitNormalization behave accurately', () => {
  // Paying less Give (8 instead of 10 for 1 Get) is +25% better
  const betterGive = computeRateDeltaPct(8, 1, 10, 1);
  assert.ok(betterGive !== null && Math.abs(betterGive - 25) < 1e-6);

  // Paying more Give (12 instead of 10 for 1 Get) is -16.67% worse
  const worseGive = computeRateDeltaPct(12, 1, 10, 1);
  assert.ok(worseGive !== null && Math.abs(worseGive - -16.6666667) < 1e-4);

  // Receiving more Get (11 instead of 10 for 1 Give) is +10% better
  const betterGet = computeRateDeltaPct(1, 11, 1, 10);
  assert.ok(betterGet !== null && Math.abs(betterGet - 10) < 1e-6);

  // Epsilon tolerance & normalized equivalence
  assert.equal(ratiosApproximatelyEqual(8.89, 1, 8.89004, 1), true);
  assert.equal(ratiosApproximatelyEqual(80, 9, 8.89, 1), true);
  assert.equal(ratiosApproximatelyEqual(8.89, 1, 8.9, 1), false);

  // needsUnitNormalization
  assert.equal(needsUnitNormalization(31, 3), true);
  assert.equal(needsUnitNormalization(80, 9), true);
  assert.equal(needsUnitNormalization(10.33, 1), false);
  assert.equal(needsUnitNormalization(1, 2.75), false);
  assert.equal(needsUnitNormalization(1, 1), false);
  assert.equal(needsUnitNormalization(0, 5), false);
});
