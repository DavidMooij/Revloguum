export type AutoBackupInterval = 'daily' | 'weekly';

export interface AutoBackupSettings {
  enabled: boolean;
  folderUri: string | null;
  folderName: string | null;
  interval: AutoBackupInterval;
  saltHex: string | null;
  keyId: string | null;
  lastSuccessAt: number | null;
  lastSuccessBytes: number | null;
  lastAttemptAt: number | null;
  /** 1 = one retry allowed on the next start, 2 = wait for the next due period. */
  failureCount: number;
}

export function defaultAutoBackupSettings(): AutoBackupSettings {
  return {
    enabled: false,
    folderUri: null,
    folderName: null,
    interval: 'weekly',
    saltHex: null,
    keyId: null,
    lastSuccessAt: null,
    lastSuccessBytes: null,
    lastAttemptAt: null,
    failureCount: 0
  };
}
