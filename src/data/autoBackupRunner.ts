import { AppState } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { fromByteArray, toByteArray } from 'react-native-quick-base64';
import i18n from '@/i18n';
import {
  isBackupCancelRequested,
  startBackupNotification,
  stopBackupNotification,
  subscribeBackupCancel,
  updateBackupNotification
} from '@/native/backupService';
import { getDatabase } from '@/data/db/database';
import { acquireBackupLock } from '@/data/backupLock';
import { clearBackupRunStatus, markBackupRunRunning } from '@/data/backupRunStatus';
import { ensureBackupSubdirectory, createSafBackupFolder, type BackupFolder, type BackupFolderFile } from '@/data/backupFolder';
import { SecureStoreAutoBackupRepo } from '@/data/repositories/SecureStoreAutoBackupRepo';
import { getDatabaseKey } from '@/security/keyManager';
import { decryptImage } from '@/security/imageEncryption';
import { createKeyedBackupFileWriter, decryptBackupBytes, createBytesBackupSource } from '@/security/streamingBackup';
import {
  BackupStreamError,
  BACKUP_DEFAULT_ITERATIONS,
  BACKUP_HEADER_BYTES,
  BACKUP_KDF_PBKDF2_SHA256,
  BACKUP_STREAM_VERSION,
  createBackupStreamWriter,
  decodeBackupStreamHeader,
  decryptBackupStream,
  deriveBackupStreamKey,
  type BackupSink,
  type BackupStreamHeader,
  type BackupStreamWriter
} from '@/domain/services/backupStreamFormat';
import { BackupRecordParser, encodeBackupRecord } from '@/domain/services/backupRecordStream';
import { writeDatabaseRecords } from '@/data/backupRecords';
import {
  backupKeyId,
  buildManifest,
  DB_BACKUP_FILE_PATTERN,
  dbBackupsToDelete,
  diffBackupImages,
  imageFileKeyId,
  imageFileName,
  imageId,
  isAutoBackupDue,
  shouldRunAutoBackup,
  type BackupManifest,
  type CurrentImage
} from '@/domain/services/autoBackup';
import type { AutoBackupSettings } from '@/domain/entities/AutoBackupSettings';

const BLOCK_BYTES = 4 * 1024 * 1024;
const ITERATIONS = BACKUP_DEFAULT_ITERATIONS;
const IMAGE_CHUNK_BYTES = 1024 * 1024;
const MIN_FREE_BYTES = 32 * 1024 * 1024;
const IMAGES_DIRECTORY = 'images';

class MemoryBackupSink implements BackupSink {
  private chunks: Uint8Array[] = [];

  async write(chunk: Uint8Array): Promise<void> {
    this.chunks.push(chunk);
  }

  toBytes(): Uint8Array {
    const total = this.chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const result = new Uint8Array(total);
    let offset = 0;
    for (const chunk of this.chunks) {
      result.set(chunk, offset);
      offset += chunk.length;
    }
    return result;
  }
}

export type AutoBackupErrorCode = 'missingPassword' | 'folderUnavailable' | 'missingImage' | 'diskFull' | 'verifyFailed' | 'unknown';

export class AutoBackupError extends Error {
  code: AutoBackupErrorCode;

  constructor(code: AutoBackupErrorCode) {
    super(code);
    this.name = 'AutoBackupError';
    this.code = code;
  }
}

export interface AutoBackupProgress {
  phase: 'db' | 'images' | 'manifest';
  done: number;
  total: number;
}

export interface AutoBackupRunOptions {
  force?: boolean;
  shouldAbort?: () => boolean;
  onProgress?: (progress: AutoBackupProgress) => void;
}

export interface AutoBackupRunResult {
  status: 'success' | 'skipped' | 'failed' | 'cancelled';
  durationMs: number;
  newImages: number;
  bytes: number;
  error?: AutoBackupErrorCode;
}

function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function backupTimestamp(ts: number): string {
  const date = new Date(ts);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function makeFileHeader(salt: Uint8Array): BackupStreamHeader {
  return {
    version: BACKUP_STREAM_VERSION,
    kdfType: BACKUP_KDF_PBKDF2_SHA256,
    iterations: ITERATIONS,
    blockBytes: BLOCK_BYTES,
    salt,
    noncePrefix: randomBytes(8)
  };
}

function manifestFileName(keyId: string): string {
  return `manifest-${keyId}.rvlgm`;
}

function parsePathList(value: unknown): string[] {
  let paths = value;
  if (typeof paths === 'string') {
    try {
      paths = JSON.parse(paths);
    } catch {
      return [];
    }
  }
  return Array.isArray(paths) ? paths.filter((path): path is string => typeof path === 'string') : [];
}

function parseManifest(raw: string): BackupManifest | null {
  try {
    const value = JSON.parse(raw) as Partial<BackupManifest>;
    if (value.version !== 1 || typeof value.keyId !== 'string' || !Array.isArray(value.images)) return null;
    const images = value.images.filter(
      (entry): entry is { id: string; size: number; keyId: string } =>
        typeof entry?.id === 'string' && typeof entry?.size === 'number' && typeof entry?.keyId === 'string'
    );
    return { version: 1, createdAt: typeof value.createdAt === 'number' ? value.createdAt : Date.now(), keyId: value.keyId, images };
  } catch {
    return null;
  }
}

async function collectCurrentImages(db: Awaited<ReturnType<typeof getDatabase>>): Promise<CurrentImage[]> {
  const [vehicleRows, serviceRows, costRows, pageRows] = await Promise.all([
    db.getAllAsync<{ path: string | null }>('SELECT photo_path AS path FROM vehicles WHERE photo_path IS NOT NULL;'),
    db.getAllAsync<{ paths: string | null }>('SELECT image_paths AS paths FROM service_entries WHERE image_paths IS NOT NULL;'),
    db.getAllAsync<{ paths: string | null }>('SELECT image_paths AS paths FROM vehicle_costs WHERE image_paths IS NOT NULL;'),
    db.getAllAsync<{ path: string }>('SELECT path FROM document_pages;')
  ]);

  const paths = new Set<string>();
  for (const row of vehicleRows) if (row.path) paths.add(row.path);
  for (const row of serviceRows) for (const path of parsePathList(row.paths)) paths.add(path);
  for (const row of costRows) for (const path of parsePathList(row.paths)) paths.add(path);
  for (const row of pageRows) paths.add(row.path);

  const images: CurrentImage[] = [];
  for (const path of paths) {
    const info = await FileSystem.getInfoAsync(path).catch(() => null);
    if (!info || !info.exists || info.isDirectory) continue;
    const size = info.size ?? 0;
    images.push({ id: imageId(path, size), path, size });
  }
  return images.sort((a, b) => a.path.localeCompare(b.path));
}

async function writeFileToWriter(sourceUri: string, writer: BackupStreamWriter): Promise<void> {
  const info = await FileSystem.getInfoAsync(sourceUri);
  const total = info.exists && !info.isDirectory ? (info.size ?? 0) : 0;

  for (let position = 0; position < total; position += IMAGE_CHUNK_BYTES) {
    const length = Math.min(IMAGE_CHUNK_BYTES, total - position);
    const base64 = await FileSystem.readAsStringAsync(sourceUri, {
      encoding: FileSystem.EncodingType.Base64,
      position,
      length
    });
    await writer.write(toByteArray(base64));
  }
}

/**
 * Decrypts the freshly written DB backup completely (every block tag is
 * authenticated) and checks that it contains a meta and an end record.
 */
async function verifyDatabaseBackup(folder: BackupFolder, uri: string, key: CryptoKey): Promise<void> {
  let hasMeta = false;
  let hasEnd = false;

  const parser = new BackupRecordParser((record) => {
    if (record.type === 'meta') hasMeta = true;
    if (record.type === 'end') hasEnd = true;
  });

  // Feed decrypted bytes in streamed blocks so large databases are not rejected by
  // the record-size limit and do not need a second full plaintext buffer in memory.
  await decryptBackupStream(
    crypto.subtle,
    createBytesBackupSource(toByteArray(await folder.readBase64(uri))),
    { write: (chunk) => parser.write(chunk) },
    '',
    { key }
  );
  await parser.end();

  if (!hasMeta || !hasEnd) throw new Error('Database backup verification failed');
}

async function buildEncryptedManifest(salt: Uint8Array, key: CryptoKey, keyId: string, current: CurrentImage[]): Promise<Uint8Array> {
  const sink = new MemoryBackupSink();
  const writer = await createBackupStreamWriter(crypto.subtle, sink, '', {
    header: makeFileHeader(salt),
    key
  });
  await writer.write(new TextEncoder().encode(JSON.stringify(buildManifest(current, keyId))));
  await writer.finalize();
  return sink.toBytes();
}

/** Key generations still referenced by retained DB backup files, or null if any file cannot be read. */
async function activeBackupKeyIds(folder: BackupFolder, files: BackupFolderFile[]): Promise<Set<string> | null> {
  const keyIds = new Set<string>();

  for (const file of files) {
    if (!DB_BACKUP_FILE_PATTERN.test(file.name)) continue;
    try {
      const headerBase64 = await folder.readBase64Range(file.uri, 0, BACKUP_HEADER_BYTES);
      const decoded = decodeBackupStreamHeader(toByteArray(headerBase64));
      if (!decoded.ok) return null;
      keyIds.add(backupKeyId(bytesToHex(decoded.header.salt), decoded.header.iterations));
    } catch {
      return null;
    }
  }

  return keyIds;
}

async function cleanupRetiredBackupKeys(
  folder: BackupFolder,
  imagesFolder: BackupFolder,
  files: BackupFolderFile[],
  currentKeyId: string
): Promise<void> {
  const active = await activeBackupKeyIds(folder, files);
  if (!active) return;
  active.add(currentKeyId);

  for (const file of files) {
    if (!file.name.startsWith('manifest-') || !file.name.endsWith('.rvlgm')) continue;
    const keyId = file.name.slice('manifest-'.length, -'.rvlgm'.length);
    if (/^[0-9a-f]{16}$/.test(keyId) && !active.has(keyId)) {
      await folder.delete(file.uri).catch(() => {});
    }
  }

  for (const file of await imagesFolder.list()) {
    const keyId = imageFileKeyId(file.name);
    if (keyId && !active.has(keyId)) {
      await imagesFolder.delete(file.uri).catch(() => {});
    }
  }
}

async function saveAutoBackupCompletion(
  repo: SecureStoreAutoBackupRepo,
  patch: Partial<Pick<AutoBackupSettings, 'lastSuccessAt' | 'lastSuccessBytes' | 'lastAttemptAt' | 'failureCount'>>
): Promise<void> {
  const latest = await repo.getSettings().catch(() => null);
  if (!latest) return;
  await repo.saveSettings({ ...latest, ...patch }).catch(() => {});
}

async function cleanupCreatedFiles(folder: BackupFolder | null, dbFileUri: string | null, imageUris: string[]): Promise<void> {
  for (const uri of imageUris) {
    await (folder ? folder.delete(uri) : FileSystem.deleteAsync(uri, { idempotent: true })).catch(() => {});
  }
  if (dbFileUri) {
    await (folder ? folder.delete(dbFileUri) : FileSystem.deleteAsync(dbFileUri, { idempotent: true })).catch(() => {});
  }
}

/**
 * Runs one backup into the configured folder.
 * `force: true` skips the due check; locking, rotation, manifest and error
 * handling stay identical.
 */
export async function runAutoBackup(options: AutoBackupRunOptions = {}): Promise<AutoBackupRunResult> {
  const startedAt = Date.now();
  const release = acquireBackupLock();
  if (!release) return { status: 'skipped', durationMs: 0, newImages: 0, bytes: 0 };

  const repo = new SecureStoreAutoBackupRepo();
  let settings: AutoBackupSettings = await repo.getSettings();
  let totalBytes = 0;
  let fileBytes = 0;
  let newImages = 0;
  let folder: BackupFolder | null = null;
  let createdDbFileUri: string | null = null;
  const createdImageUris: string[] = [];
  let backupCommitted = false;

  try {
    const folderUri = settings.folderUri;
    if (!folderUri) return { status: 'skipped', durationMs: 0, newImages: 0, bytes: 0 };
    if (!options.force && !shouldRunAutoBackup(settings)) return { status: 'skipped', durationMs: 0, newImages: 0, bytes: 0 };

    const password = await repo.getPassword();
    if (!password) throw new AutoBackupError('missingPassword');

    const free = await FileSystem.getFreeDiskStorageAsync().catch(() => null);
    if (free !== null && free < MIN_FREE_BYTES) throw new AutoBackupError('diskFull');

    const saltHex = settings.saltHex ?? bytesToHex(randomBytes(32));
    const keyId = backupKeyId(saltHex, ITERATIONS);
    if (saltHex !== settings.saltHex || keyId !== settings.keyId) {
      settings = { ...settings, saltHex, keyId };
      await repo.saveSettings(settings);
    }
    const salt = hexToBytes(saltHex);
    const key = await deriveBackupStreamKey(crypto.subtle, password, makeFileHeader(salt));

    const deviceKeyHex = await getDatabaseKey();
    const db = await getDatabase();
    folder = createSafBackupFolder(folderUri);

    let existing: Awaited<ReturnType<BackupFolder['list']>>;
    try {
      existing = await folder.list();
    } catch {
      throw new AutoBackupError('folderUnavailable');
    }

    // 1. Database records first.
    const dbFileUri = await folder.createFile(`revloguum-db-${backupTimestamp(startedAt)}.rvlg`);
    createdDbFileUri = dbFileUri;
    await markBackupRunRunning(dbFileUri).catch(() => {});
    const dbWriter = await createKeyedBackupFileWriter(dbFileUri, makeFileHeader(salt), key, {
      shouldAbort: options.shouldAbort,
      onProgress: (bytes) => {
        fileBytes = bytes;
        options.onProgress?.({ phase: 'db', done: bytes, total: 0 });
      }
    });

    await writeDatabaseRecords(db, dbWriter, async (image) => {
      const info = await FileSystem.getInfoAsync(image.path).catch(() => null);
      if (!info || !info.exists || info.isDirectory) throw new AutoBackupError('missingImage');
      await dbWriter.write(
        encodeBackupRecord({
          type: 'image-ref',
          key: image.key,
          source: image.source,
          location: image.location,
          id: imageId(image.path, info.size ?? 0)
        })
      );
    });
    await dbWriter.finalize();
    totalBytes += fileBytes;
    fileBytes = 0;

    // 2. Verify the new DB backup before anything is rotated or deleted.
    try {
      await verifyDatabaseBackup(folder, dbFileUri, key);
    } catch {
      throw new AutoBackupError('verifyFailed');
    }

    // 3. Images incrementally, manifest last. Image files are namespaced by key generation,
    // so old key sets and their retained DB backups stay restorable.
    const imagesFolder = await ensureBackupSubdirectory(folder, IMAGES_DIRECTORY);
    const manifestName = manifestFileName(keyId);
    const manifestFile = existing.find((file) => file.name === manifestName);
    let manifest: BackupManifest | null = null;

    if (manifestFile) {
      try {
        const raw = await folder.readBase64(manifestFile.uri);
        const decrypted = await decryptBackupBytes(toByteArray(raw), key);
        manifest = parseManifest(new TextDecoder().decode(decrypted));
      } catch {
        manifest = null;
      }
    }

    const current = await collectCurrentImages(db);
    const { toWrite } = diffBackupImages(manifest?.images ?? [], current, keyId);
    const existingImages = new Map((await imagesFolder.list()).map((file) => [file.name, file]));

    for (let index = 0; index < toWrite.length; index++) {
      if (options.shouldAbort?.()) throw new BackupStreamError('aborted');

      const image = toWrite[index];
      const fileName = imageFileName(image.id, keyId);
      const existingFile = existingImages.get(fileName);
      if (existingFile) {
        // Reuse a complete existing file for this key generation; replace an incomplete one.
        try {
          await decryptBackupBytes(toByteArray(await imagesFolder.readBase64(existingFile.uri)), key);
          options.onProgress?.({ phase: 'images', done: index + 1, total: toWrite.length });
          continue;
        } catch {
          await imagesFolder.delete(existingFile.uri).catch(() => {});
        }
      }

      const previewUri = image.path.endsWith('.enc') ? await decryptImage(image.path, deviceKeyHex) : image.path;
      try {
        const targetUri = await imagesFolder.createFile(fileName);
        createdImageUris.push(targetUri);
        const writer = await createKeyedBackupFileWriter(targetUri, makeFileHeader(salt), key, {
          shouldAbort: options.shouldAbort,
          onProgress: (bytes) => {
            fileBytes = bytes;
          }
        });
        await writeFileToWriter(previewUri, writer);
        await writer.finalize();
        totalBytes += fileBytes;
        fileBytes = 0;
        newImages += 1;
        options.onProgress?.({ phase: 'images', done: index + 1, total: toWrite.length });
      } finally {
        if (previewUri !== image.path) {
          await FileSystem.deleteAsync(previewUri, { idempotent: true }).catch(() => {});
        }
      }
    }

    // 4. Build, verify and only then replace the manifest.
    const manifestBytes = await buildEncryptedManifest(salt, key, keyId, current);
    const manifestBase64 = fromByteArray(manifestBytes);
    const previousManifestBase64 = manifestFile ? await folder.readBase64(manifestFile.uri).catch(() => null) : null;
    let manifestUri: string | null = null;
    try {
      if (manifestFile) await folder.delete(manifestFile.uri);
      manifestUri = await folder.createFile(manifestName);
      await folder.writeBase64(manifestUri, manifestBase64, false);
      const written = await folder.readBase64(manifestUri);
      const parsed = parseManifest(new TextDecoder().decode(await decryptBackupBytes(toByteArray(written), key)));
      if (!parsed || parsed.keyId !== keyId) throw new Error('Manifest verification failed');
    } catch {
      if (manifestUri) await folder.delete(manifestUri).catch(() => {});
      if (previousManifestBase64) {
        try {
          const restoredManifestUri = await folder.createFile(manifestName);
          await folder.writeBase64(restoredManifestUri, previousManifestBase64, false);
        } catch {
          // The previous manifest could not be restored; the next run rebuilds it from images.
        }
      }
      throw new AutoBackupError('verifyFailed');
    }
    totalBytes += manifestBytes.length;
    options.onProgress?.({ phase: 'manifest', done: 1, total: 1 });
    backupCommitted = true;

    // 5. Rotation only after the new backup is verified: one file per day.
    try {
      const afterRun = await folder.list();
      for (const name of dbBackupsToDelete(afterRun.map((file) => file.name))) {
        const file = afterRun.find((candidate) => candidate.name === name);
        if (file) await folder.delete(file.uri);
      }

      const afterRotation = await folder.list();
      await cleanupRetiredBackupKeys(folder, imagesFolder, afterRotation, keyId);
    } catch {
      // Rotation cleanup must not invalidate the already verified backup.
    }

    await saveAutoBackupCompletion(repo, {
      lastSuccessAt: Date.now(),
      lastSuccessBytes: totalBytes,
      lastAttemptAt: Date.now(),
      failureCount: 0
    });
    await clearBackupRunStatus().catch(() => {});

    return { status: 'success', durationMs: Date.now() - startedAt, newImages, bytes: totalBytes };
  } catch (error) {
    if (!backupCommitted) {
      await cleanupCreatedFiles(folder, createdDbFileUri, createdImageUris);
    }
    await clearBackupRunStatus().catch(() => {});
    const cancelled = error instanceof BackupStreamError && error.code === 'aborted';
    if (!cancelled) {
      const latest = await repo.getSettings().catch(() => settings);
      await saveAutoBackupCompletion(repo, {
        lastAttemptAt: Date.now(),
        failureCount: Math.min(2, latest.failureCount + 1)
      });
    }

    return {
      status: cancelled ? 'cancelled' : 'failed',
      durationMs: Date.now() - startedAt,
      newImages,
      bytes: totalBytes,
      error: cancelled ? undefined : error instanceof AutoBackupError ? error.code : 'unknown'
    };
  } finally {
    release();
  }
}

/** Trigger for app start and returning to the foreground. */
export async function runBackupIfDue(): Promise<AutoBackupRunResult> {
  const settings = await new SecureStoreAutoBackupRepo().getSettings();
  if (!isAutoBackupDue(settings) && settings.failureCount !== 1) {
    return { status: 'skipped', durationMs: 0, newImages: 0, bytes: 0 };
  }

  const useService = AppState.currentState === 'active';
  const cancelSubscription = useService
    ? subscribeBackupCancel()
    : { remove: () => {} };
  if (useService) {
    startBackupNotification(i18n.t('backup.runRunning'), '', i18n.t('common.cancel'));
  }

  try {
    return await runAutoBackup({
      shouldAbort: useService ? isBackupCancelRequested : undefined,
      onProgress: useService
        ? (progress) => {
            const detail =
              progress.phase === 'db'
                ? `${Math.round(progress.done / 1024)} KB`
                : progress.phase === 'images'
                  ? `${progress.done}/${progress.total}`
                  : '';
            updateBackupNotification(i18n.t('backup.runRunning'), detail);
          }
        : undefined
    });
  } finally {
    cancelSubscription.remove();
    if (useService) {
      stopBackupNotification('', '');
    }
  }
}
