import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computePaymentDueSummary, pickBestUnpaidDueForPayment } from '../src/domain/services/paymentDue.ts';
import type { VehicleCost } from '../src/domain/entities/VehicleCost.ts';

function makeInterval(overrides: Partial<VehicleCost> = {}): VehicleCost {
  return {
    id: 'interval-1',
    vehicleId: 'v1',
    kind: 'interval',
    category: 'insurance',
    amount: 1200,
    dateTs: new Date(2026, 6, 1, 12, 0, 0, 0).getTime(),
    intervalType: 'yearly',
    intervalDays: 365,
    paymentIntervalId: null,
    intervalDueTs: null,
    notes: null,
    imagePaths: [],
    createdAt: 1,
    ...overrides
  };
}

function makePayment(intervalId: string, intervalDueTs: number, dateTs: number): VehicleCost {
  return {
    id: 'payment-1',
    vehicleId: 'v1',
    kind: 'history',
    category: 'insurance',
    amount: 1200,
    dateTs,
    intervalType: null,
    intervalDays: null,
    paymentIntervalId: intervalId,
    intervalDueTs,
    notes: null,
    imagePaths: [],
    createdAt: 2
  };
}

test('the payment interval start date is the first due date', () => {
  const interval = makeInterval();
  const summary = computePaymentDueSummary({
    intervals: [interval],
    historyEntries: [],
    nowTs: new Date(2026, 5, 15, 12, 0, 0, 0).getTime()
  });

  assert.equal(summary.upcoming[0]?.dueTs, interval.dateTs);
  assert.equal(summary.upcoming[0]?.daysUntilDue, 16);
});

test('paying shortly after the start date settles the first occurrence', () => {
  const interval = makeInterval();
  const paymentDateTs = new Date(2026, 6, 2, 12, 0, 0, 0).getTime();

  const dueTs = pickBestUnpaidDueForPayment({
    interval,
    historyEntries: [],
    paymentDateTs,
    nowTs: paymentDateTs
  });
  assert.equal(dueTs, interval.dateTs);

  const summary = computePaymentDueSummary({
    intervals: [interval],
    historyEntries: [makePayment(interval.id, dueTs, paymentDateTs)],
    nowTs: paymentDateTs
  });

  assert.equal(summary.upcoming[0]?.dueTs, new Date(2027, 6, 1, 12, 0, 0, 0).getTime());
});

test('an unpaid start date is reported as overdue', () => {
  const interval = makeInterval();
  const nowTs = new Date(2026, 6, 10, 12, 0, 0, 0).getTime();
  const summary = computePaymentDueSummary({ intervals: [interval], historyEntries: [], nowTs });

  assert.equal(summary.overdue[0]?.dueTs, interval.dateTs);
  assert.equal(summary.overdue[0]?.daysOverdue, 9);
});

test('monthly intervals also start on their start date', () => {
  const interval = makeInterval({ intervalType: 'monthly', intervalDays: 30 });
  const paymentDateTs = new Date(2026, 6, 3, 12, 0, 0, 0).getTime();
  const dueTs = pickBestUnpaidDueForPayment({ interval, historyEntries: [], paymentDateTs, nowTs: paymentDateTs });

  assert.equal(dueTs, interval.dateTs);
  const summary = computePaymentDueSummary({
    intervals: [interval],
    historyEntries: [makePayment(interval.id, dueTs, paymentDateTs)],
    nowTs: paymentDateTs
  });
  assert.equal(summary.upcoming[0]?.dueTs, new Date(2026, 6, 31, 12, 0, 0, 0).getTime());
});

test('a payment settles the oldest overdue occurrence before a closer upcoming one', () => {
  const monthly = makeInterval({ intervalType: 'monthly', intervalDays: 30 });
  const paymentDateTs = new Date(2026, 6, 29, 12, 0, 0, 0).getTime();

  assert.equal(
    pickBestUnpaidDueForPayment({ interval: monthly, historyEntries: [], paymentDateTs, nowTs: paymentDateTs }),
    monthly.dateTs
  );

  const yearly = makeInterval();
  const nextYearPayment = new Date(2027, 5, 20, 12, 0, 0, 0).getTime();
  assert.equal(
    pickBestUnpaidDueForPayment({ interval: yearly, historyEntries: [], paymentDateTs: nextYearPayment, nowTs: nextYearPayment }),
    yearly.dateTs
  );

  const custom = makeInterval({ intervalType: 'custom', intervalDays: 90, dateTs: new Date(2026, 0, 1, 12, 0, 0, 0).getTime() });
  const customPayment = new Date(2026, 2, 30, 12, 0, 0, 0).getTime();
  assert.equal(
    pickBestUnpaidDueForPayment({ interval: custom, historyEntries: [], paymentDateTs: customPayment, nowTs: customPayment }),
    custom.dateTs
  );
});
