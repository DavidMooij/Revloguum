import { useCallback, useEffect, useState } from 'react';
import { generateUUID } from '@/utils/uuid';
import { getDatabase } from '@/data/db/database';
import { SQLiteOpenFuelReceiptRepo } from '@/data/repositories/SQLiteOpenFuelReceiptRepo';
import { SQLiteFuelRepo } from '@/data/repositories/SQLiteFuelRepo';
import type { CreateFuelEntryInput } from '@/domain/entities/FuelEntry';
import { MAX_FUEL_RECEIPT_PHOTOS, type CreateOpenFuelReceiptInput, type OpenFuelReceipt } from '@/domain/entities/OpenFuelReceipt';
import { deleteEncryptedImage } from '@/security/imageEncryption';
import { recalculateVehicleOdometer } from '@/utils/updateVehicleOdometer';
import { syncOpenFuelReceiptNotifications } from '@/notifications/syncOpenFuelReceiptNotifications';
import { cleanupExpiredOpenFuelReceipts } from '@/data/openFuelReceiptCleanup';

export function useOpenFuelReceipts(vehicleId?: string) {
  const [receipts, setReceipts] = useState<OpenFuelReceipt[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const db = await getDatabase();
    const rows = await new SQLiteOpenFuelReceiptRepo(db).getAll(vehicleId ? { vehicleId } : undefined);
    setReceipts(rows);
    setLoading(false);
  }, [vehicleId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const createReceipt = useCallback(
    async (input: CreateOpenFuelReceiptInput) => {
      if (input.photoPaths.length < 1 || input.photoPaths.length > MAX_FUEL_RECEIPT_PHOTOS) {
        throw new Error('An open fuel receipt requires between one and five photos.');
      }

      await cleanupExpiredOpenFuelReceipts();
      const db = await getDatabase();
      const receipt: OpenFuelReceipt = {
        id: generateUUID(),
        vehicleId: input.vehicleId,
        capturedAt: input.capturedAt,
        photoPaths: input.photoPaths,
        notificationId: null,
        reminderOpenedAt: null,
        createdAt: Date.now()
      };
      await new SQLiteOpenFuelReceiptRepo(db).insert(receipt);
      await syncOpenFuelReceiptNotifications();
      await refresh().catch(() => {});
      return receipt;
    },
    [refresh]
  );

  const discardReceipt = useCallback(
    async (receipt: OpenFuelReceipt) => {
      const db = await getDatabase();
      await new SQLiteOpenFuelReceiptRepo(db).delete(receipt.id);
      await Promise.all(receipt.photoPaths.map((path) => deleteEncryptedImage(path).catch(() => {})));
      await syncOpenFuelReceiptNotifications();
      await refresh().catch(() => {});
    },
    [refresh]
  );

  const completeReceipt = useCallback(
    async (receipt: OpenFuelReceipt, input: CreateFuelEntryInput) => {
      const db = await getDatabase();
      const receiptRepo = new SQLiteOpenFuelReceiptRepo(db);
      const fuelRepo = new SQLiteFuelRepo(db);

      await db.withTransactionAsync(async () => {
        await fuelRepo.insert(input);
        await receiptRepo.delete(receipt.id);
        await recalculateVehicleOdometer(db, input.vehicleId);
      });
      await Promise.all(receipt.photoPaths.map((path) => deleteEncryptedImage(path).catch(() => {})));
      await syncOpenFuelReceiptNotifications();
      await refresh().catch(() => {});
    },
    [refresh]
  );

  return { receipts, loading, refresh, createReceipt, discardReceipt, completeReceipt };
}
