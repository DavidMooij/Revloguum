import * as SecureStore from 'expo-secure-store';
import { defaultAutoBackupSettings, type AutoBackupSettings } from '@/domain/entities/AutoBackupSettings';

const SETTINGS_KEY = 'revloguum.autoBackupSettings';
const PASSWORD_KEY = 'revloguum.autoBackupPassword';

function sanitize(value: Partial<AutoBackupSettings>): AutoBackupSettings {
  return {
    enabled: value.enabled === true,
    folderUri: typeof value.folderUri === 'string' && value.folderUri.length > 0 ? value.folderUri : null,
    folderName: typeof value.folderName === 'string' && value.folderName.length > 0 ? value.folderName : null,
    interval: value.interval === 'daily' ? 'daily' : 'weekly',
    saltHex: typeof value.saltHex === 'string' && /^[0-9a-f]+$/i.test(value.saltHex) ? value.saltHex.toLowerCase() : null,
    keyId: typeof value.keyId === 'string' && value.keyId.length > 0 ? value.keyId : null,
    lastSuccessAt: typeof value.lastSuccessAt === 'number' && Number.isFinite(value.lastSuccessAt) ? value.lastSuccessAt : null,
    lastSuccessBytes: typeof value.lastSuccessBytes === 'number' && Number.isFinite(value.lastSuccessBytes) ? value.lastSuccessBytes : null,
    lastAttemptAt: typeof value.lastAttemptAt === 'number' && Number.isFinite(value.lastAttemptAt) ? value.lastAttemptAt : null,
    failureCount:
      typeof value.failureCount === 'number' && Number.isFinite(value.failureCount) ? Math.max(0, Math.floor(value.failureCount)) : 0
  };
}

export class SecureStoreAutoBackupRepo {
  async getSettings(): Promise<AutoBackupSettings> {
    try {
      const raw = await SecureStore.getItemAsync(SETTINGS_KEY);
      if (!raw) return defaultAutoBackupSettings();
      return sanitize(JSON.parse(raw) as Partial<AutoBackupSettings>);
    } catch {
      return defaultAutoBackupSettings();
    }
  }

  async saveSettings(settings: AutoBackupSettings): Promise<void> {
    await SecureStore.setItemAsync(SETTINGS_KEY, JSON.stringify(sanitize(settings)));
  }

  /** Stored without biometric prompt: the backup must be able to read it in the background. */
  async getPassword(): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(PASSWORD_KEY);
    } catch {
      return null;
    }
  }

  async savePassword(password: string): Promise<void> {
    await SecureStore.setItemAsync(PASSWORD_KEY, password);
  }

  async clearPassword(): Promise<void> {
    await SecureStore.deleteItemAsync(PASSWORD_KEY).catch(() => {});
  }
}
