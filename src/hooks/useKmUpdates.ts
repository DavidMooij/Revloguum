import { useCallback, useEffect, useState } from 'react';
import { getDatabase } from '../data/db/database';
import { SQLiteKmUpdateRepo } from '../data/repositories/SQLiteKmUpdateRepo';
import { SQLiteVehicleRepo } from '../data/repositories/SQLiteVehicleRepo';
import type { KmUpdate, CreateKmUpdateInput, UpdateKmUpdateInput } from '../domain/entities/KmUpdate';
import { readCurrentOdometer, recalculateVehicleOdometer } from '../utils/updateVehicleOdometer';
import { useAppStore } from '../store/appStore';
import { syncNotifications } from '@/notifications/syncNotifications';

export function useKmUpdates(vehicleId: string | null) {
  const [entries, setEntries] = useState<KmUpdate[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!vehicleId) {
      setEntries([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const db = await getDatabase();
      const rows = await new SQLiteKmUpdateRepo(db).fetchForVehicle(vehicleId);
      setEntries(rows);
    } finally {
      setLoading(false);
    }
  }, [vehicleId]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Stand used to warn about readings below the current odometer (ignores the entry being edited). */
  const getReferenceOdometer = useCallback(
    async (excludeKmUpdateId?: string): Promise<number> => {
      if (!vehicleId) return 0;
      const db = await getDatabase();
      return readCurrentOdometer(db, vehicleId, excludeKmUpdateId ? { excludeKmUpdateId } : undefined);
    },
    [vehicleId]
  );

  const afterMutation = useCallback(
    async (db: Awaited<ReturnType<typeof getDatabase>>, mutatedVehicleId: string) => {
      await recalculateVehicleOdometer(db, mutatedVehicleId);
      const all = await new SQLiteVehicleRepo(db).getAll();
      useAppStore.getState().setVehicles(all);
      await load();
      void syncNotifications().catch(() => {});
    },
    [load]
  );

  const addUpdate = useCallback(
    async (input: CreateKmUpdateInput) => {
      const db = await getDatabase();
      await new SQLiteKmUpdateRepo(db).insert(input);
      await afterMutation(db, input.vehicleId);
    },
    [afterMutation]
  );

  const updateEntry = useCallback(
    async (id: string, input: UpdateKmUpdateInput) => {
      const db = await getDatabase();
      const repo = new SQLiteKmUpdateRepo(db);
      const existing = await repo.getById(id);
      await repo.update(id, input);
      if (existing) {
        await afterMutation(db, existing.vehicleId);
      }
    },
    [afterMutation]
  );

  const deleteEntry = useCallback(
    async (id: string) => {
      const db = await getDatabase();
      const repo = new SQLiteKmUpdateRepo(db);
      const existing = await repo.getById(id);
      await repo.delete(id);
      if (existing) {
        await afterMutation(db, existing.vehicleId);
      }
    },
    [afterMutation]
  );

  return {
    entries,
    loading,
    refresh: load,
    getReferenceOdometer,
    addUpdate,
    updateEntry,
    deleteEntry
  };
}
