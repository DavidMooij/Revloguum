import * as FileSystem from 'expo-file-system/legacy';
import { fromByteArray, toByteArray } from 'react-native-quick-base64';
import {
  BACKUP_BLOCK_BYTES,
  BACKUP_DEFAULT_ITERATIONS,
  createBackupStreamWriter,
  decryptBackupStream,
  encryptBackupStream,
  type BackupProgress,
  type BackupSink,
  type BackupSource,
  type BackupStreamHeader,
  type BackupStreamWriter
} from '@/domain/services/backupStreamFormat';
import { decryptImage, encryptImage } from '@/security/imageEncryption';

const BASE64 = FileSystem.EncodingType.Base64;

class FileBackupSource implements BackupSource {
  uri: string;

  constructor(uri: string) {
    this.uri = uri;
  }

  async size(): Promise<number> {
    const info = await FileSystem.getInfoAsync(this.uri);
    if (!info.exists || info.isDirectory) throw new Error('Backup source file not found');
    return info.size ?? 0;
  }

  async read(position: number, length: number): Promise<Uint8Array> {
    const base64 = await FileSystem.readAsStringAsync(this.uri, { encoding: BASE64, position, length });
    return toByteArray(base64);
  }
}

class FileBackupSink implements BackupSink {
  uri: string;
  started = false;

  constructor(uri: string) {
    this.uri = uri;
  }

  async write(chunk: Uint8Array): Promise<void> {
    // SAF documents are created empty and only support appending.
    const isSaf = this.uri.startsWith('content://');
    await FileSystem.writeAsStringAsync(this.uri, fromByteArray(chunk), {
      encoding: BASE64,
      append: isSaf || this.started
    });
    this.started = true;
  }
}

class BytesBackupSource implements BackupSource {
  bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  async size(): Promise<number> {
    return this.bytes.length;
  }

  async read(position: number, length: number): Promise<Uint8Array> {
    return this.bytes.slice(position, position + length);
  }
}

export interface FileBackupOptions {
  blockBytes?: number;
  iterations?: number;
  onProgress?: (progress: BackupProgress) => void;
}

export interface ImageBackupOptions extends FileBackupOptions {
  /** Preloaded device key, so bulk image backup does not hit the Keystore per image. */
  cachedKeyHex?: string;
}

export function createFileBackupSource(uri: string): BackupSource {
  return new FileBackupSource(uri);
}

export function createFileBackupSink(uri: string): BackupSink {
  return new FileBackupSink(uri);
}

export interface BackupFileWriterOptions {
  blockBytes?: number;
  iterations?: number;
  onProgress?: (processedBytes: number) => void;
  shouldAbort?: () => boolean;
}

export async function createBackupFileWriter(
  destUri: string,
  password: string,
  options: BackupFileWriterOptions = {}
): Promise<BackupStreamWriter> {
  return createBackupStreamWriter(crypto.subtle, new FileBackupSink(destUri), password, {
    blockBytes: options.blockBytes ?? BACKUP_BLOCK_BYTES,
    iterations: options.iterations ?? BACKUP_DEFAULT_ITERATIONS,
    onProgress: options.onProgress,
    shouldAbort: options.shouldAbort
  });
}

/** Writer that reuses an already derived backup-set key instead of running PBKDF2 again. */
export async function createKeyedBackupFileWriter(
  destUri: string,
  header: BackupStreamHeader,
  key: CryptoKey,
  options: Pick<BackupFileWriterOptions, 'onProgress' | 'shouldAbort'> = {}
): Promise<BackupStreamWriter> {
  return createBackupStreamWriter(crypto.subtle, new FileBackupSink(destUri), '', {
    header,
    key,
    blockBytes: header.blockBytes,
    onProgress: options.onProgress,
    shouldAbort: options.shouldAbort
  });
}

export function createBytesBackupSource(bytes: Uint8Array): BackupSource {
  return new BytesBackupSource(bytes);
}

/** Decrypts an in-memory backup file (small files such as manifests). */
export async function decryptBackupBytes(bytes: Uint8Array, key: CryptoKey): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  await decryptBackupStream(
    crypto.subtle,
    new BytesBackupSource(bytes),
    {
      write: async (chunk) => {
        chunks.push(chunk);
      }
    },
    '',
    { key }
  );

  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

/** Encrypt any local file into the portable streaming backup format. */
export async function encryptFileToBackupFile(
  sourceUri: string,
  destUri: string,
  password: string,
  options: FileBackupOptions = {}
): Promise<BackupStreamHeader> {
  return encryptBackupStream(crypto.subtle, new FileBackupSource(sourceUri), new FileBackupSink(destUri), password, {
    blockBytes: options.blockBytes ?? BACKUP_BLOCK_BYTES,
    iterations: options.iterations ?? BACKUP_DEFAULT_ITERATIONS,
    onProgress: options.onProgress
  });
}

/** Decrypt a portable streaming backup file to a local file. */
export async function decryptBackupFileToFile(
  sourceUri: string,
  destUri: string,
  password: string,
  options: FileBackupOptions = {}
): Promise<BackupStreamHeader> {
  return decryptBackupStream(crypto.subtle, new FileBackupSource(sourceUri), new FileBackupSink(destUri), password, {
    onProgress: options.onProgress
  });
}

/**
 * Re-encrypt an app image with the backup password so the backup stays
 * restorable on another device without the local database key.
 */
export async function encryptImageForBackup(
  imageUri: string,
  destUri: string,
  password: string,
  options: ImageBackupOptions = {}
): Promise<BackupStreamHeader> {
  const plaintextUri = imageUri.endsWith('.enc') ? await decryptImage(imageUri, options.cachedKeyHex) : imageUri;
  return encryptFileToBackupFile(plaintextUri, destUri, password, options);
}

/**
 * Decrypt a backed-up image and persist it again with this device's database key.
 * The temporary plaintext file is removed even when encryption fails.
 */
export async function restoreBackupImageToAppStorage(
  sourceUri: string,
  password: string,
  options: ImageBackupOptions = {}
): Promise<string> {
  const tempUri = `${FileSystem.cacheDirectory}revloguum_restore_${Date.now()}_${Math.random().toString(36).slice(2)}.img`;

  try {
    await decryptBackupFileToFile(sourceUri, tempUri, password, options);
    return await encryptImage(tempUri, options.cachedKeyHex);
  } finally {
    await FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => {});
  }
}
