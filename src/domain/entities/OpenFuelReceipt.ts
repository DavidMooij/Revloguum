import type { FuelReceiptRetentionDays } from './FuelSettings';
import { MS_PER_DAY } from '../constants';

export const MAX_FUEL_RECEIPT_PHOTOS = 5;

export interface OpenFuelReceipt {
  id: string;
  vehicleId: string;
  capturedAt: number;
  photoPaths: string[];
  notificationId: string | null;
  reminderOpenedAt: number | null;
  createdAt: number;
}

export interface CreateOpenFuelReceiptInput {
  vehicleId: string;
  capturedAt: number;
  photoPaths: string[];
}

export function fuelReceiptExpiresAt(receipt: Pick<OpenFuelReceipt, 'capturedAt'>, retentionDays: FuelReceiptRetentionDays): number | null {
  return retentionDays === null ? null : receipt.capturedAt + retentionDays * MS_PER_DAY;
}
