import type { AutoBackupInterval, AutoBackupSettings } from '../entities/AutoBackupSettings';

export const AUTO_BACKUP_INTERVAL_MS: Record<AutoBackupInterval, number> = {
  daily: 86400000,
  weekly: 7 * 86400000
};

export const DB_BACKUP_FILE_PATTERN = /^revloguum-db-\d{8}-\d{6}\.rvlg$/;

/** Daily DB files of the last 30 days are kept, but at least the newest 3 backups. */
export const AUTO_BACKUP_RETENTION_DAYS = 30;
export const AUTO_BACKUP_MIN_BACKUPS = 3;
export const IMAGE_FILE_SUFFIX = '.rvlgimg';

export interface BackupImageEntry {
  id: string;
  size: number;
  keyId: string;
}

export interface BackupManifest {
  version: 1;
  createdAt: number;
  keyId: string;
  images: BackupImageEntry[];
}

export interface CurrentImage {
  id: string;
  path: string;
  size: number;
}

export function backupIntervalMs(interval: AutoBackupInterval): number {
  return AUTO_BACKUP_INTERVAL_MS[interval];
}

export function isAutoBackupDue(settings: AutoBackupSettings, nowTs = Date.now()): boolean {
  if (!settings.enabled || !settings.folderUri) return false;
  if (settings.lastSuccessAt === null) {
    if (settings.lastAttemptAt === null) return true;
    return nowTs - settings.lastAttemptAt >= backupIntervalMs(settings.interval);
  }
  return nowTs - settings.lastSuccessAt >= backupIntervalMs(settings.interval);
}

/** Warn when the last backup is older than two intervals. */
export function isAutoBackupTooOld(settings: AutoBackupSettings, nowTs = Date.now()): boolean {
  if (!settings.enabled || !settings.folderUri) return false;
  if (settings.lastSuccessAt === null) return false;
  return nowTs - settings.lastSuccessAt > 2 * backupIntervalMs(settings.interval);
}

/** Exactly one retry after a failure, then wait for the next due period. */
export function shouldRetryAutoBackup(settings: AutoBackupSettings): boolean {
  return settings.enabled && settings.folderUri !== null && settings.failureCount === 1;
}

export function shouldRunAutoBackup(settings: AutoBackupSettings, nowTs = Date.now()): boolean {
  return isAutoBackupDue(settings, nowTs) || shouldRetryAutoBackup(settings);
}

function backupDay(name: string): string | null {
  const match = /^revloguum-db-(\d{8})-\d{6}\.rvlg$/.exec(name);
  return match ? match[1] : null;
}

function dayStamp(ts: number): string {
  const date = new Date(ts);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

/**
 * Time-based rotation, applied only after a successful verified backup:
 * keeps one file per day for the last 30 days, but never fewer than the
 * newest 3 backup days. Everything else is returned for deletion.
 */
export function dbBackupsToDelete(fileNames: string[], nowTs = Date.now()): string[] {
  const backups = fileNames
    .filter((name) => DB_BACKUP_FILE_PATTERN.test(name))
    .sort()
    .reverse();
  const cutoffDay = dayStamp(nowTs - AUTO_BACKUP_RETENTION_DAYS * 86400000);
  const seenDays = new Set<string>();
  const daily: { name: string; day: string }[] = [];

  for (const name of backups) {
    const day = backupDay(name);
    if (!day || seenDays.has(day)) continue;
    seenDays.add(day);
    daily.push({ name, day });
  }

  const kept = new Set(daily.filter((entry) => entry.day >= cutoffDay).map((entry) => entry.name));
  for (const entry of daily.slice(0, AUTO_BACKUP_MIN_BACKUPS)) kept.add(entry.name);

  return backups.filter((name) => !kept.has(name));
}

/** FNV-1a 64 bit, good enough as a stable, dependency-free image ID. */
export function fnv1a64Hex(input: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;

  for (let i = 0; i < input.length; i++) {
    hash ^= BigInt(input.charCodeAt(i));
    hash = (hash * prime) & 0xffffffffffffffffn;
  }

  return hash.toString(16).padStart(16, '0');
}

export function backupKeyId(saltHex: string, iterations: number): string {
  return fnv1a64Hex(`${iterations}:${saltHex.toLowerCase()}`);
}

export function imageId(path: string, size: number): string {
  return fnv1a64Hex(`${path}:${size}`);
}

export function imageFileName(id: string, keyId?: string): string {
  return `${keyId ? `${keyId}_` : ''}${id}${IMAGE_FILE_SUFFIX}`;
}

/** Key generation encoded in a new image file name, or null for legacy unprefixed files. */
export function imageFileKeyId(fileName: string): string | null {
  const match = /^([0-9a-f]{16})_[0-9a-f]{16}\.rvlgimg$/.exec(fileName);
  return match ? match[1] : null;
}

/**
 * Missing images are written, entries with another key ID are rewritten
 * (password change), and images no longer referenced are deleted.
 */
export function diffBackupImages(
  manifestEntries: BackupImageEntry[],
  currentImages: CurrentImage[],
  keyId: string
): { toWrite: CurrentImage[]; toDelete: string[] } {
  const byId = new Map(manifestEntries.map((entry) => [entry.id, entry]));

  const toWrite = currentImages.filter((image) => {
    const existing = byId.get(image.id);
    return !existing || existing.keyId !== keyId;
  });

  const currentIds = new Set(currentImages.map((image) => image.id));
  const toDelete = manifestEntries.filter((entry) => !currentIds.has(entry.id)).map((entry) => entry.id);

  return { toWrite, toDelete };
}

export function buildManifest(currentImages: CurrentImage[], keyId: string, createdAt = Date.now()): BackupManifest {
  return {
    version: 1,
    createdAt,
    keyId,
    images: currentImages.map((image) => ({ id: image.id, size: image.size, keyId }))
  };
}
