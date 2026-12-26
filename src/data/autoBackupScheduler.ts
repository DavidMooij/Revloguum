import { runBackupIfDue } from '@/data/autoBackupRunner';

export const AUTO_BACKUP_DEBOUNCE_MS = 20_000;

let timer: ReturnType<typeof setTimeout> | null = null;

export function scheduleAutoBackupAfterChange(delayMs = AUTO_BACKUP_DEBOUNCE_MS): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void runBackupIfDue().catch(() => {});
  }, delayMs);
}

export function cancelScheduledAutoBackup(): void {
  if (timer) clearTimeout(timer);
  timer = null;
}
