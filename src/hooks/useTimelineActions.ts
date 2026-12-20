import { useCallback } from 'react';
import { getDatabase } from '../data/db/database';
import { SQLiteDocumentRepo } from '../data/repositories/SQLiteDocumentRepo';
import { SQLiteFuelRepo } from '../data/repositories/SQLiteFuelRepo';
import { SQLiteKmUpdateRepo } from '../data/repositories/SQLiteKmUpdateRepo';
import { SQLiteServiceEntryRepo } from '../data/repositories/SQLiteServiceEntryRepo';
import { SQLiteVehicleCostRepo } from '../data/repositories/SQLiteVehicleCostRepo';
import type { TimelineItem } from '../domain/entities/TimelineItem';
import { deleteEncryptedImage } from '../security/imageEncryption';
import { recalculateVehicleOdometer } from '../utils/updateVehicleOdometer';
import { syncNotifications } from '@/notifications/syncNotifications';

/**
 * Deletes a timeline entry in its owning repository, including the same
 * side effects (odometer recalculation, image cleanup, notifications) as the
 * dedicated screens.
 */
export function useTimelineActions() {
  const deleteItem = useCallback(async (item: Pick<TimelineItem, 'type' | 'id'>) => {
    const db = await getDatabase();

    switch (item.type) {
      case 'fuel': {
        const repo = new SQLiteFuelRepo(db);
        const existing = await repo.getById(item.id);
        await repo.delete(item.id);
        if (existing) await recalculateVehicleOdometer(db, existing.vehicleId);
        break;
      }
      case 'service': {
        const repo = new SQLiteServiceEntryRepo(db);
        const existing = await repo.getById(item.id);
        const documentRepo = new SQLiteDocumentRepo(db);

        if (existing?.groupId) {
          const group = await repo.getGroup(existing.groupId);
          const documents = await documentRepo.getForServiceEntry(item.id);
          await repo.deleteGroup(existing.groupId);
          const imagePaths = new Set([
            ...group.flatMap((entry) => entry.imagePaths),
            ...documents.flatMap((document) => document.pages.map((page) => page.path))
          ]);
          await Promise.all([...imagePaths].map(deleteEncryptedImage));
        } else {
          const documents = await documentRepo.getForOwner('service', item.id);
          await repo.delete(item.id);
          const imagePaths = new Set([
            ...(existing?.imagePaths ?? []),
            ...documents.flatMap((document) => document.pages.map((page) => page.path))
          ]);
          await Promise.all([...imagePaths].map(deleteEncryptedImage));
        }

        if (existing) await recalculateVehicleOdometer(db, existing.vehicleId);
        break;
      }
      case 'cost': {
        const repo = new SQLiteVehicleCostRepo(db);
        const [cost, documents] = await Promise.all([repo.getById(item.id), new SQLiteDocumentRepo(db).getForOwner('cost', item.id)]);
        await repo.delete(item.id);
        const imagePaths = new Set([
          ...(cost?.imagePaths ?? []),
          ...documents.flatMap((document) => document.pages.map((page) => page.path))
        ]);
        await Promise.all([...imagePaths].map(deleteEncryptedImage));
        break;
      }
      case 'km': {
        const repo = new SQLiteKmUpdateRepo(db);
        const existing = await repo.getById(item.id);
        await repo.delete(item.id);
        if (existing) await recalculateVehicleOdometer(db, existing.vehicleId);
        break;
      }
    }

    await syncNotifications();
  }, []);

  return { deleteItem };
}
