import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reminderTimesForReceipt, upcomingReceiptReminderEvents } from '../src/domain/services/fuelReceiptReminders.ts';
import { defaultFuelSettings } from '../src/domain/entities/FuelSettings.ts';
import type { OpenFuelReceipt } from '../src/domain/entities/OpenFuelReceipt.ts';

function receipt(id: string, capturedAt: number, reminderOpenedAt: number | null = null): OpenFuelReceipt {
  return {
    id,
    vehicleId: 'v1',
    capturedAt,
    photoPaths: [`${id}.enc`],
    notificationId: null,
    reminderOpenedAt,
    createdAt: capturedAt
  };
}

test('reminder times keep the configured night time instead of shifting to 08:00', () => {
  const capturedAt = new Date(2026, 0, 10, 20, 0, 0, 0).getTime();
  const settings = { ...defaultFuelSettings(), reminderMode: 'afterCapture' as const, reminderHours: 3 };

  const [primary, followUp] = reminderTimesForReceipt({ capturedAt }, settings);

  assert.equal(primary, new Date(2026, 0, 10, 23, 0, 0, 0).getTime());
  assert.equal(followUp, new Date(2026, 0, 11, 23, 0, 0, 0).getTime());
});

test('daily reminder mode uses the configured time and keeps it at night', () => {
  const capturedAt = new Date(2026, 0, 10, 20, 0, 0, 0).getTime();
  const settings = { ...defaultFuelSettings(), reminderMode: 'daily' as const, reminderTime: '23:30' };

  const [primary, followUp] = reminderTimesForReceipt({ capturedAt }, settings);

  assert.equal(primary, new Date(2026, 0, 10, 23, 30, 0, 0).getTime());
  assert.equal(followUp, new Date(2026, 0, 11, 23, 30, 0, 0).getTime());
});

test('receipts are grouped only when their trigger time is identical', () => {
  const settings = { ...defaultFuelSettings(), reminderMode: 'afterCapture' as const, reminderHours: 3 };
  const t = new Date(2026, 0, 10, 10, 0, 0, 0).getTime();

  const events = upcomingReceiptReminderEvents(
    [receipt('a', t), receipt('b', t), receipt('c', t + 3600000), receipt('closed', t, t)],
    settings,
    t
  );

  assert.deepEqual(events, [
    { triggerTs: new Date(2026, 0, 10, 13, 0, 0, 0).getTime(), receiptIds: ['a', 'b'] },
    { triggerTs: new Date(2026, 0, 10, 14, 0, 0, 0).getTime(), receiptIds: ['c'] },
    { triggerTs: new Date(2026, 0, 11, 13, 0, 0, 0).getTime(), receiptIds: ['a', 'b'] },
    { triggerTs: new Date(2026, 0, 11, 14, 0, 0, 0).getTime(), receiptIds: ['c'] }
  ]);
});
