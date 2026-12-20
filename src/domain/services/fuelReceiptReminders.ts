import type { FuelSettings } from '@/domain/entities/FuelSettings';
import type { OpenFuelReceipt } from '@/domain/entities/OpenFuelReceipt';

export interface FuelReceiptReminderEvent {
  triggerTs: number;
  receiptIds: string[];
}

export function outsideQuietHours(timestamp: number): number {
  const date = new Date(timestamp);
  if (date.getHours() >= 22) {
    date.setDate(date.getDate() + 1);
    date.setHours(8, 0, 0, 0);
  } else if (date.getHours() < 8) {
    date.setHours(8, 0, 0, 0);
  }
  return date.getTime();
}

export function reminderTimesForReceipt(receipt: Pick<OpenFuelReceipt, 'capturedAt'>, settings: FuelSettings): [number, number] {
  let primary: Date;

  if (settings.reminderMode === 'afterCapture') {
    primary = new Date(receipt.capturedAt + settings.reminderHours * 3600000);
  } else {
    const [hours, minutes] = settings.reminderTime.split(':').map(Number);
    primary = new Date(receipt.capturedAt);
    primary.setHours(hours, minutes, 0, 0);
    if (primary.getTime() <= receipt.capturedAt) primary.setDate(primary.getDate() + 1);
  }

  const followUp = new Date(primary.getTime());
  followUp.setDate(followUp.getDate() + 1);
  const primaryTs = outsideQuietHours(primary.getTime());
  const followUpTs = outsideQuietHours(followUp.getTime());
  return [primaryTs, followUpTs];
}

/** One combined notification per distinct trigger time, covering every open receipt. */
export function upcomingReceiptReminderEvents(
  receipts: OpenFuelReceipt[],
  settings: FuelSettings,
  nowTs = Date.now()
): FuelReceiptReminderEvent[] {
  const eventsByTime = new Map<number, string[]>();

  for (const receipt of receipts) {
    if (receipt.reminderOpenedAt !== null) continue;
    const times = reminderTimesForReceipt(receipt, settings);

    for (const triggerTs of new Set(times)) {
      if (triggerTs <= nowTs + 1000) continue;
      const receiptIds = eventsByTime.get(triggerTs) ?? [];
      receiptIds.push(receipt.id);
      eventsByTime.set(triggerTs, receiptIds);
    }
  }

  return [...eventsByTime.entries()]
    .map(([triggerTs, receiptIds]) => ({ triggerTs, receiptIds }))
    .sort((a, b) => a.triggerTs - b.triggerTs);
}
