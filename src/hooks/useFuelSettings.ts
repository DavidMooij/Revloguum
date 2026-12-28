import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { SecureStoreFuelSettingsRepo } from '@/data/repositories/SecureStoreFuelSettingsRepo';
import type { FuelSettings } from '@/domain/entities/FuelSettings';
import { syncOpenFuelReceiptNotifications } from '@/notifications/syncOpenFuelReceiptNotifications';
import { getDatabase } from '@/data/db/database';
import { SQLiteOpenFuelReceiptRepo } from '@/data/repositories/SQLiteOpenFuelReceiptRepo';
import { useAppStore } from '@/store/appStore';

export function useFuelSettings() {
  const settings = useAppStore((state) => state.fuelSettings);
  const setSettings = useAppStore((state) => state.setFuelSettings);
  const [loading, setLoading] = useState(true);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void new SecureStoreFuelSettingsRepo().get().then((loaded) => {
        if (!active) return;
        setSettings(loaded);
        setLoading(false);
      });
      return () => {
        active = false;
      };
    }, [setSettings])
  );

  const updateSettings = useCallback(
    (patch: Partial<FuelSettings>): Promise<void> => {
      const next = { ...useAppStore.getState().fuelSettings, ...patch };
      setSettings(next);

      const operation = saveQueueRef.current.then(async () => {
        await new SecureStoreFuelSettingsRepo().save(next);
        const db = await getDatabase();
        await new SQLiteOpenFuelReceiptRepo(db).resetReminderOpened();
        await syncOpenFuelReceiptNotifications();
      });
      saveQueueRef.current = operation.catch(() => {});
      return operation;
    },
    [setSettings]
  );

  return { settings, loading, updateSettings };
}
