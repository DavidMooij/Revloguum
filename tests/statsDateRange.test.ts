import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultCustomRange, resolveStatsDateRange } from '../src/utils/statsDateRange.ts';

test('custom stats range normalizes to full local days and sorts reversed inputs', () => {
  const first = new Date(2026, 0, 20, 15, 30).getTime();
  const second = new Date(2026, 0, 5, 8, 15).getTime();

  const range = resolveStatsDateRange('custom', first, second);

  assert.equal(range.from, new Date(2026, 0, 5, 0, 0, 0, 0).getTime());
  assert.equal(range.to, new Date(2026, 0, 20, 23, 59, 59, 999).getTime());
});

test('default custom range covers the last 30 calendar days', () => {
  const now = new Date(2026, 5, 15, 14, 0).getTime();
  const { fromTs, toTs } = defaultCustomRange(now);

  assert.equal(fromTs, new Date(2026, 4, 17, 0, 0, 0, 0).getTime());
  assert.equal(toTs, new Date(2026, 5, 15, 23, 59, 59, 999).getTime());
});

test('preset ranges use the shared date presets', () => {
  const before = Date.now();
  const range = resolveStatsDateRange('last30', 0, 0);
  const after = Date.now();

  assert.ok(range.from !== undefined);
  assert.ok(range.to !== undefined);
  assert.ok(range.to - range.from >= 29 * 86400000);
  assert.ok(range.to >= before);
  assert.ok(range.to <= after);

  assert.deepEqual(resolveStatsDateRange('all', 0, 0), { from: undefined, to: undefined });
});
