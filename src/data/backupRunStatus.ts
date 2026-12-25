import * as FileSystem from 'expo-file-system/legacy';

const STATUS_URI = `${FileSystem.documentDirectory}revloguum_backup_run.json`;

export interface BackupRunStatus {
  state: 'running' | 'interrupted';
  tempUri: string;
  startedAt: number;
}

async function writeStatus(status: BackupRunStatus): Promise<void> {
  await FileSystem.writeAsStringAsync(STATUS_URI, JSON.stringify(status));
}

export async function readBackupRunStatus(): Promise<BackupRunStatus | null> {
  try {
    const info = await FileSystem.getInfoAsync(STATUS_URI);
    if (!info.exists) return null;

    const parsed = JSON.parse(await FileSystem.readAsStringAsync(STATUS_URI)) as Partial<BackupRunStatus>;
    if ((parsed.state !== 'running' && parsed.state !== 'interrupted') || typeof parsed.tempUri !== 'string') return null;

    return {
      state: parsed.state,
      tempUri: parsed.tempUri,
      startedAt: typeof parsed.startedAt === 'number' ? parsed.startedAt : 0
    };
  } catch {
    return null;
  }
}

export async function markBackupRunRunning(tempUri: string): Promise<void> {
  await writeStatus({ state: 'running', tempUri, startedAt: Date.now() });
}

export async function clearBackupRunStatus(): Promise<void> {
  await FileSystem.deleteAsync(STATUS_URI, { idempotent: true }).catch(() => {});
}

/**
 * A "running" status left over from a previous process means the export was
 * killed (recents swipe, crash). Remove its partial file and flag it for the UI.
 */
export async function detectInterruptedBackupRun(): Promise<BackupRunStatus | null> {
  const status = await readBackupRunStatus();
  if (!status || status.state !== 'running') return null;

  await FileSystem.deleteAsync(status.tempUri, { idempotent: true }).catch(() => {});
  const interrupted: BackupRunStatus = { ...status, state: 'interrupted' };
  await writeStatus(interrupted).catch(() => {});
  return interrupted;
}
