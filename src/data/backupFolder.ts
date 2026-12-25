import * as FileSystem from 'expo-file-system/legacy';
import { DB_BACKUP_FILE_PATTERN } from '@/domain/services/autoBackup';

export interface BackupFolderFile {
  name: string;
  uri: string;
}

/**
 * Storage abstraction for a backup destination. The SAF implementation is used
 * today; a Drive implementation can follow without changing the runner.
 */
export interface BackupFolder {
  list(): Promise<BackupFolderFile[]>;
  makeDirectory(name: string): Promise<string>;
  createFile(name: string): Promise<string>;
  writeBase64(uri: string, base64: string, append: boolean): Promise<void>;
  readBase64(uri: string): Promise<string>;
  readBase64Range(uri: string, position: number, length: number): Promise<string>;
  delete(uri: string): Promise<void>;
}

const MIME_TYPE = 'application/octet-stream';

function fileNameFromUri(uri: string): string {
  const raw = uri.split('/').filter(Boolean).pop() ?? uri;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // Keep the raw segment when it is not valid percent-encoding.
  }

  // SAF URIs encode the whole document path, e.g. "primary:Revloguum/images".
  const parts = decoded.split(/[/:]/).filter(Boolean);
  return parts[parts.length - 1] ?? decoded;
}

export function createSafBackupFolder(directoryUri: string): BackupFolder {
  const saf = FileSystem.StorageAccessFramework;

  return {
    async list() {
      const uris = await saf.readDirectoryAsync(directoryUri);
      return uris.map((uri) => ({ uri, name: fileNameFromUri(uri) }));
    },
    makeDirectory(name) {
      return saf.makeDirectoryAsync(directoryUri, name);
    },
    createFile(name) {
      return saf.createFileAsync(directoryUri, name, MIME_TYPE);
    },
    writeBase64(uri, base64, append) {
      return FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64, append });
    },
    readBase64(uri) {
      return FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    },
    readBase64Range(uri, position, length) {
      return FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
        position,
        length
      });
    },
    delete(uri) {
      return FileSystem.deleteAsync(uri, { idempotent: true });
    }
  };
}

/** Database backups in a folder, newest first. */
export async function listDatabaseBackups(folder: BackupFolder): Promise<BackupFolderFile[]> {
  return (await folder.list())
    .filter((file) => DB_BACKUP_FILE_PATTERN.test(file.name))
    .sort((first, second) => second.name.localeCompare(first.name));
}

export async function ensureBackupSubdirectory(folder: BackupFolder, name: string): Promise<BackupFolder> {
  const existing = (await folder.list()).find((file) => file.name === name);
  const uri = existing?.uri ?? (await folder.makeDirectory(name));
  return createSafBackupFolder(uri);
}
