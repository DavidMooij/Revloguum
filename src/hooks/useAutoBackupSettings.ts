import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { SecureStoreAutoBackupRepo } from '@/data/repositories/SecureStoreAutoBackupRepo';
import { acquireBackupLock } from '@/data/backupLock';
import { defaultAutoBackupSettings, type AutoBackupSettings } from '@/domain/entities/AutoBackupSettings';

export function useAutoBackupSettings() {
  const repo = useRef(new SecureStoreAutoBackupRepo()).current;
  const [settings, setSettings] = useState<AutoBackupSettings>(defaultAutoBackupSettings());
  const settingsRef = useRef<AutoBackupSettings>(defaultAutoBackupSettings());
  const [hasPassword, setHasPassword] = useState(false);
  const [loading, setLoading] = useState(true);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());

  const reload = useCallback(async () => {
    await saveQueue.current.catch(() => {});
    const [loaded, password] = await Promise.all([repo.getSettings(), repo.getPassword()]);
    settingsRef.current = loaded;
    setSettings(loaded);
    setHasPassword(password !== null);
    setLoading(false);
  }, [repo]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  const update = useCallback(
    (patch: Partial<AutoBackupSettings>) => {
      const next = { ...settingsRef.current, ...patch };
      settingsRef.current = next;
      setSettings(next);
      saveQueue.current = saveQueue.current.then(() => repo.saveSettings(next)).catch(() => {});
    },
    [repo]
  );

  const setPassword = useCallback(
    async (password: string, saltHex: string, keyId: string): Promise<boolean> => {
      const release = acquireBackupLock();
      if (!release) return false;
      try {
        await repo.savePassword(password);
        setHasPassword(true);
        update({ saltHex, keyId });
        await saveQueue.current.catch(() => {});
        return true;
      } finally {
        release();
      }
    },
    [repo, update]
  );

  return { settings, hasPassword, loading, update, setPassword, reload };
}
