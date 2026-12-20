import * as FileSystem from 'expo-file-system/legacy';
import { getDatabase } from '@/data/db/database';
import { SecureStoreFuelSettingsRepo } from '@/data/repositories/SecureStoreFuelSettingsRepo';
import { SQLiteOpenFuelReceiptRepo } from '@/data/repositories/SQLiteOpenFuelReceiptRepo';
import { MAX_FUEL_RECEIPT_PHOTOS } from '@/domain/entities/OpenFuelReceipt';
import { deleteEncryptedImage } from '@/security/imageEncryption';
import { syncOpenFuelReceiptNotifications } from '@/notifications/syncOpenFuelReceiptNotifications';

const IMAGE_DIRECTORY = `${FileSystem.documentDirectory}revloguum_images/`;

interface ReceiptFileRow {
  id: string;
  captured_at: number;
  photo_paths: string;
}

function validPhotoPaths(raw: string): string[] | null {
  try {
    const value = JSON.parse(raw) as unknown;
    if (!Array.isArray(value) || value.length < 1 || value.length > MAX_FUEL_RECEIPT_PHOTOS) return null;
    if (!value.every((path) => typeof path === 'string' && path.length > 0)) return null;
    return value;
  } catch {
    return null;
  }
}

function pathsFromJson(raw: string): string[] {
  try {
    const value = JSON.parse(raw) as unknown;
    return Array.isArray(value) ? value.filter((path): path is string => typeof path === 'string' && path.length > 0) : [];
  } catch {
    return [];
  }
}

async function deleteFilesBestEffort(paths: Iterable<string>): Promise<void> {
  const uniquePaths = new Set(paths);
  await Promise.all([...uniquePaths].map((path) => deleteEncryptedImage(path).catch(() => {})));
}

export async function cleanupExpiredOpenFuelReceipts(nowTs = Date.now()): Promise<void> {
  const settings = await new SecureStoreFuelSettingsRepo().get();
  if (settings.retentionDays === null) return;

  const db = await getDatabase();
  const repo = new SQLiteOpenFuelReceiptRepo(db);
  const receipts = await repo.getAll();
  const cutoff = nowTs - settings.retentionDays * 86400000;
  const expired = receipts.filter((receipt) => receipt.capturedAt <= cutoff);
  if (expired.length === 0) return;

  await db.withTransactionAsync(async () => {
    for (const receipt of expired) await repo.delete(receipt.id);
  });
  await deleteFilesBestEffort(expired.flatMap((receipt) => receipt.photoPaths));
  await syncOpenFuelReceiptNotifications();
}

export async function cleanupOpenFuelReceiptFilesAtStartup(nowTs = Date.now()): Promise<void> {
  const db = await getDatabase();
  const settings = await new SecureStoreFuelSettingsRepo().get();
  const cutoff = settings.retentionDays === null ? null : nowTs - settings.retentionDays * 86400000;

  const [vehicleImages, serviceImages, costImages, documentImages, receiptRows] = await Promise.all([
    db.getAllAsync<{ path: string | null }>('SELECT photo_path AS path FROM vehicles WHERE photo_path IS NOT NULL;'),
    db.getAllAsync<{ paths: string | null }>('SELECT image_paths AS paths FROM service_entries WHERE image_paths IS NOT NULL;'),
    db.getAllAsync<{ paths: string | null }>('SELECT image_paths AS paths FROM vehicle_costs WHERE image_paths IS NOT NULL;'),
    db.getAllAsync<{ path: string }>('SELECT path FROM document_pages;'),
    db.getAllAsync<ReceiptFileRow>('SELECT id, captured_at, photo_paths FROM open_fuel_receipts;')
  ]);

  const referencedPaths = new Set<string>();
  for (const row of vehicleImages) if (row.path) referencedPaths.add(row.path);
  for (const row of documentImages) referencedPaths.add(row.path);
  for (const row of [...serviceImages, ...costImages]) {
    if (row.paths) for (const path of pathsFromJson(row.paths)) referencedPaths.add(path);
  }

  const invalidIds: string[] = [];
  const removedFiles = new Set<string>();

  for (const row of receiptRows) {
    const paths = validPhotoPaths(row.photo_paths);
    let invalid = paths === null || (cutoff !== null && row.captured_at <= cutoff);

    if (paths && !invalid) {
      for (const path of paths) {
        try {
          const info = await FileSystem.getInfoAsync(path);
          if (!info.exists) {
            invalid = true;
            break;
          }
        } catch {
          invalid = true;
          break;
        }
      }
    }

    if (invalid) {
      invalidIds.push(row.id);
      if (paths) for (const path of paths) removedFiles.add(path);
    } else if (paths) {
      for (const path of paths) referencedPaths.add(path);
    }
  }

  if (invalidIds.length > 0) {
    await db.withTransactionAsync(async () => {
      const repo = new SQLiteOpenFuelReceiptRepo(db);
      for (const id of invalidIds) await repo.delete(id);
    });
    await deleteFilesBestEffort([...removedFiles].filter((path) => !referencedPaths.has(path)));
  }

  try {
    const info = await FileSystem.getInfoAsync(IMAGE_DIRECTORY);
    if (!info.exists) return;
    const names = await FileSystem.readDirectoryAsync(IMAGE_DIRECTORY);
    const orphans = names
      .filter((name) => name.endsWith('.enc'))
      .map((name) => `${IMAGE_DIRECTORY}${name}`)
      .filter((path) => !referencedPaths.has(path));
    await deleteFilesBestEffort(orphans);
  } catch {
    // A failed orphan sweep must not prevent the app from opening.
  }
}
