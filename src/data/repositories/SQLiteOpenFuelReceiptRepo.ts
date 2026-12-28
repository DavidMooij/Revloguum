import type * as SQLite from 'expo-sqlite';
import { MAX_FUEL_RECEIPT_PHOTOS, type OpenFuelReceipt } from '@/domain/entities/OpenFuelReceipt';

interface OpenFuelReceiptRow {
  id: string;
  vehicle_id: string;
  captured_at: number;
  photo_paths: string;
  notification_id: string | null;
  reminder_opened_at: number | null;
  created_at: number;
}

function parsePhotoPaths(raw: string): string[] | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > MAX_FUEL_RECEIPT_PHOTOS) return null;
    if (!parsed.every((path) => typeof path === 'string' && path.length > 0)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function rowToReceipt(row: OpenFuelReceiptRow): OpenFuelReceipt | null {
  const photoPaths = parsePhotoPaths(row.photo_paths);
  if (!photoPaths) return null;

  return {
    id: row.id,
    vehicleId: row.vehicle_id,
    capturedAt: row.captured_at,
    photoPaths,
    notificationId: row.notification_id,
    reminderOpenedAt: row.reminder_opened_at,
    createdAt: row.created_at
  };
}

export class SQLiteOpenFuelReceiptRepo {
  constructor(private db: SQLite.SQLiteDatabase) {}

  async getAll(filter?: { vehicleId?: string }): Promise<OpenFuelReceipt[]> {
    const rows = filter?.vehicleId
      ? await this.db.getAllAsync<OpenFuelReceiptRow>(
          'SELECT * FROM open_fuel_receipts WHERE vehicle_id = ? ORDER BY captured_at ASC, created_at ASC;',
          [filter.vehicleId]
        )
      : await this.db.getAllAsync<OpenFuelReceiptRow>('SELECT * FROM open_fuel_receipts ORDER BY captured_at ASC, created_at ASC;');

    return rows.flatMap((row) => {
      const receipt = rowToReceipt(row);
      return receipt ? [receipt] : [];
    });
  }

  async getById(id: string): Promise<OpenFuelReceipt | null> {
    const row = await this.db.getFirstAsync<OpenFuelReceiptRow>('SELECT * FROM open_fuel_receipts WHERE id = ?;', [id]);
    return row ? rowToReceipt(row) : null;
  }

  async getPhotoPathsForVehicle(vehicleId: string): Promise<string[]> {
    const receipts = await this.getAll({ vehicleId });
    return receipts.flatMap((receipt) => receipt.photoPaths);
  }

  async insert(receipt: OpenFuelReceipt): Promise<void> {
    if (receipt.photoPaths.length < 1 || receipt.photoPaths.length > MAX_FUEL_RECEIPT_PHOTOS) {
      throw new Error('An open fuel receipt requires between one and five photos.');
    }

    await this.db.runAsync(
      `INSERT INTO open_fuel_receipts
        (id, vehicle_id, captured_at, photo_paths, notification_id, reminder_opened_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?);`,
      [
        receipt.id,
        receipt.vehicleId,
        receipt.capturedAt,
        JSON.stringify(receipt.photoPaths),
        receipt.notificationId,
        receipt.reminderOpenedAt,
        receipt.createdAt
      ]
    );
  }

  async delete(id: string): Promise<void> {
    await this.db.runAsync('DELETE FROM open_fuel_receipts WHERE id = ?;', [id]);
  }

  async setNotificationIdForAll(notificationId: string | null): Promise<void> {
    await this.db.runAsync('UPDATE open_fuel_receipts SET notification_id = ?;', [notificationId]);
  }

  async setNotificationIds(assignments: { receiptId: string; notificationId: string | null }[]): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync('UPDATE open_fuel_receipts SET notification_id = NULL;');
      for (const assignment of assignments) {
        await this.db.runAsync('UPDATE open_fuel_receipts SET notification_id = ? WHERE id = ?;', [
          assignment.notificationId,
          assignment.receiptId
        ]);
      }
    });
  }

  async markReminderOpened(ids: string[]): Promise<void> {
    const uniqueIds = [...new Set(ids.filter(Boolean))];
    if (uniqueIds.length === 0) return;
    await this.db.withTransactionAsync(async () => {
      for (const id of uniqueIds) {
        await this.db.runAsync('UPDATE open_fuel_receipts SET reminder_opened_at = ?, notification_id = NULL WHERE id = ?;', [
          Date.now(),
          id
        ]);
      }
    });
  }

  async resetReminderOpened(): Promise<void> {
    await this.db.runAsync('UPDATE open_fuel_receipts SET reminder_opened_at = NULL;');
  }
}
