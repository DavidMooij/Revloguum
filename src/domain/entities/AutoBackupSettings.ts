export type AutoBackupInterval = 'daily' | 'weekly';

export interface AutoBackupSettings {
  enabled: boolean;
  folderUri: string | null;
  folderName: string | null;
  interval: AutoBackupInterval;
  /** Salt of the backup key set; all files of one set share it. */
  saltHex: string | null;
  /** Identifies the key set. A changed ID means every image must be rewritten. */
  keyId: string | null;
  lastSuccessAt: number | null;
  lastSuccessBytes: number | null;
  /** Last failed/attempted run, used to back off when no backup has succeeded yet. */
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
