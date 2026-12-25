import { runBackupIfDue } from '@/data/autoBackupRunner';

export const AUTO_BACKUP_DEBOUNCE_MS = 20000;

let timer: ReturnType<typeof setTimeout> | null = null;

/**
 * Schedules a due-check after a data change. Repeated calls debounce into one
 * run. The check is cheap and does nothing when no backup is due.
 */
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
