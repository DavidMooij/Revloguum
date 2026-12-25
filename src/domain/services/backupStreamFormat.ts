/**
 * Portable streaming container for password-protected backups.
 *
 * File layout:
 *   header (see BACKUP_HEADER_BYTES)
 *   block frames: [flags: 1 byte][ciphertext length: uint32 BE][AES-256-GCM ciphertext + tag]
 *
 * Every block uses its own nonce (random prefix from the header + block counter).
 * The header bytes, the block index and the final-block marker are authenticated
 * as additional data, so truncation, reordering and header tampering are rejected.
 */

export const BACKUP_STREAM_MAGIC = 'RVLGSTREAM';
export const BACKUP_STREAM_VERSION = 1;
export const BACKUP_SALT_BYTES = 32;
export const BACKUP_NONCE_PREFIX_BYTES = 8;
export const BACKUP_TAG_BYTES = 16;
export const BACKUP_FRAME_PREFIX_BYTES = 5;
export const BACKUP_BLOCK_BYTES = 4 * 1024 * 1024;
export const BACKUP_MAX_BLOCK_BYTES = 16 * 1024 * 1024;
export const BACKUP_DEFAULT_ITERATIONS = 650000;
export const BACKUP_MIN_ITERATIONS = 100000;
export const BACKUP_MAX_ITERATIONS = 5000000;

/** Header KDF identifiers. Only PBKDF2-HMAC-SHA256 exists today; Argon2id can follow without a format break. */
export const BACKUP_KDF_PBKDF2_SHA256 = 1;

const MAGIC_BYTES = new TextEncoder().encode(BACKUP_STREAM_MAGIC);
const VERSION_OFFSET = MAGIC_BYTES.length;
const KDF_TYPE_OFFSET = VERSION_OFFSET + 1;
const ITERATIONS_OFFSET = KDF_TYPE_OFFSET + 1;
const BLOCK_BYTES_OFFSET = ITERATIONS_OFFSET + 4;
const SALT_OFFSET = BLOCK_BYTES_OFFSET + 4;
const NONCE_PREFIX_OFFSET = SALT_OFFSET + BACKUP_SALT_BYTES;
export const BACKUP_HEADER_BYTES = NONCE_PREFIX_OFFSET + BACKUP_NONCE_PREFIX_BYTES;

const FINAL_FLAG = 1;

export interface BackupStreamHeader {
  version: number;
  kdfType: number;
  iterations: number;
  blockBytes: number;
  salt: Uint8Array;
  noncePrefix: Uint8Array;
}

export type BackupHeaderDecodeResult =
  { ok: true; header: BackupStreamHeader } | { ok: false; reason: 'invalid' | 'unsupported-kdf' | 'unsupported-version' };

export interface BackupSource {
  size(): Promise<number>;
  read(position: number, length: number): Promise<Uint8Array>;
}

export interface BackupSink {
  write(chunk: Uint8Array): Promise<void>;
}

export interface BackupProgress {
  processedBytes: number;
  totalBytes: number;
}

export type BackupErrorCode =
  | 'header'
  | 'kdf-unsupported'
  | 'version-unsupported'
  | 'truncated'
  | 'frame'
  | 'auth'
  | 'trailing-data'
  | 'block-limit'
  | 'finalized'
  | 'aborted';

export class BackupStreamError extends Error {
  code: BackupErrorCode;

  constructor(code: BackupErrorCode) {
    super(`Backup stream error: ${code}`);
    this.name = 'BackupStreamError';
    this.code = code;
  }
}

function writeUint32(target: Uint8Array, offset: number, value: number): void {
  target[offset] = (value >>> 24) & 0xff;
  target[offset + 1] = (value >>> 16) & 0xff;
  target[offset + 2] = (value >>> 8) & 0xff;
  target[offset + 3] = value & 0xff;
}

function readUint32(source: Uint8Array, offset: number): number {
  return ((source[offset] << 24) | (source[offset + 1] << 16) | (source[offset + 2] << 8) | source[offset + 3]) >>> 0;
}

/**
 * TS 6 types typed arrays by buffer kind and WebCrypto asks for `ArrayBufferView<ArrayBuffer>`.
 * Every Uint8Array is a valid BufferSource at runtime, so this narrows locally.
 */
function asBufferSource(bytes: Uint8Array): BufferSource {
  return bytes as BufferSource;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

/** True when the first bytes belong to the streaming format instead of the legacy JSON envelope. */
export function looksLikeBackupStream(head: Uint8Array): boolean {
  return head.length >= MAGIC_BYTES.length && MAGIC_BYTES.every((byte, index) => head[index] === byte);
}

export function createBackupStreamHeader(
  randomBytes: (length: number) => Uint8Array,
  iterations: number = BACKUP_DEFAULT_ITERATIONS,
  blockBytes: number = BACKUP_BLOCK_BYTES
): BackupStreamHeader {
  if (!Number.isFinite(iterations) || iterations < BACKUP_MIN_ITERATIONS || iterations > BACKUP_MAX_ITERATIONS) {
    throw new BackupStreamError('header');
  }
  if (!Number.isFinite(blockBytes) || blockBytes < 1 || blockBytes > BACKUP_MAX_BLOCK_BYTES) {
    throw new BackupStreamError('block-limit');
  }

  return {
    version: BACKUP_STREAM_VERSION,
    kdfType: BACKUP_KDF_PBKDF2_SHA256,
    iterations: Math.floor(iterations),
    blockBytes: Math.floor(blockBytes),
    salt: randomBytes(BACKUP_SALT_BYTES),
    noncePrefix: randomBytes(BACKUP_NONCE_PREFIX_BYTES)
  };
}

export function encodeBackupStreamHeader(header: BackupStreamHeader): Uint8Array {
  if (header.salt.length !== BACKUP_SALT_BYTES || header.noncePrefix.length !== BACKUP_NONCE_PREFIX_BYTES) {
    throw new BackupStreamError('header');
  }

  const bytes = new Uint8Array(BACKUP_HEADER_BYTES);
  bytes.set(MAGIC_BYTES, 0);
  bytes[VERSION_OFFSET] = header.version;
  bytes[KDF_TYPE_OFFSET] = header.kdfType;
  writeUint32(bytes, ITERATIONS_OFFSET, header.iterations);
  writeUint32(bytes, BLOCK_BYTES_OFFSET, header.blockBytes);
  bytes.set(header.salt, SALT_OFFSET);
  bytes.set(header.noncePrefix, NONCE_PREFIX_OFFSET);
  return bytes;
}

export function decodeBackupStreamHeader(bytes: Uint8Array): BackupHeaderDecodeResult {
  if (bytes.length < BACKUP_HEADER_BYTES) return { ok: false, reason: 'invalid' };

  for (let i = 0; i < MAGIC_BYTES.length; i++) {
    if (bytes[i] !== MAGIC_BYTES[i]) return { ok: false, reason: 'invalid' };
  }

  const version = bytes[VERSION_OFFSET];
  if (version !== BACKUP_STREAM_VERSION) return { ok: false, reason: 'unsupported-version' };

  const kdfType = bytes[KDF_TYPE_OFFSET];
  if (kdfType !== BACKUP_KDF_PBKDF2_SHA256) return { ok: false, reason: 'unsupported-kdf' };

  const iterations = readUint32(bytes, ITERATIONS_OFFSET);
  if (iterations < BACKUP_MIN_ITERATIONS || iterations > BACKUP_MAX_ITERATIONS) return { ok: false, reason: 'invalid' };

  const blockBytes = readUint32(bytes, BLOCK_BYTES_OFFSET);
  if (blockBytes < 1 || blockBytes > BACKUP_MAX_BLOCK_BYTES) return { ok: false, reason: 'invalid' };

  return {
    ok: true,
    header: {
      version,
      kdfType,
      iterations,
      blockBytes,
      salt: bytes.slice(SALT_OFFSET, SALT_OFFSET + BACKUP_SALT_BYTES),
      noncePrefix: bytes.slice(NONCE_PREFIX_OFFSET, NONCE_PREFIX_OFFSET + BACKUP_NONCE_PREFIX_BYTES)
    }
  };
}

export function backupBlockNonce(noncePrefix: Uint8Array, index: number): Uint8Array {
  if (noncePrefix.length !== BACKUP_NONCE_PREFIX_BYTES) throw new BackupStreamError('header');
  if (!Number.isInteger(index) || index < 0 || index > 0xffffffff) throw new BackupStreamError('block-limit');

  const nonce = new Uint8Array(12);
  nonce.set(noncePrefix, 0);
  writeUint32(nonce, BACKUP_NONCE_PREFIX_BYTES, index);
  return nonce;
}

export function backupBlockAdditionalData(headerBytes: Uint8Array, index: number, isFinal: boolean): Uint8Array {
  const aad = new Uint8Array(headerBytes.length + 5);
  aad.set(headerBytes, 0);
  writeUint32(aad, headerBytes.length, index);
  aad[headerBytes.length + 4] = isFinal ? FINAL_FLAG : 0;
  return aad;
}

export async function deriveBackupStreamKey(subtle: SubtleCrypto, password: string, header: BackupStreamHeader): Promise<CryptoKey> {
  if (header.kdfType !== BACKUP_KDF_PBKDF2_SHA256) throw new BackupStreamError('kdf-unsupported');

  const base = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt: asBufferSource(header.salt), iterations: header.iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBackupBlock(
  subtle: SubtleCrypto,
  key: CryptoKey,
  nonce: Uint8Array,
  additionalData: Uint8Array,
  plaintext: Uint8Array
): Promise<Uint8Array> {
  const ciphertext = await subtle.encrypt(
    { name: 'AES-GCM', iv: asBufferSource(nonce), additionalData: asBufferSource(additionalData), tagLength: 128 },
    key,
    asBufferSource(plaintext)
  );
  return new Uint8Array(ciphertext);
}

export async function decryptBackupBlock(
  subtle: SubtleCrypto,
  key: CryptoKey,
  nonce: Uint8Array,
  additionalData: Uint8Array,
  ciphertext: Uint8Array
): Promise<Uint8Array> {
  try {
    const plaintext = await subtle.decrypt(
      { name: 'AES-GCM', iv: asBufferSource(nonce), additionalData: asBufferSource(additionalData), tagLength: 128 },
      key,
      asBufferSource(ciphertext)
    );
    return new Uint8Array(plaintext);
  } catch {
    throw new BackupStreamError('auth');
  }
}

export function encodeBackupBlockFrame(isFinal: boolean, ciphertext: Uint8Array): Uint8Array {
  const frame = new Uint8Array(BACKUP_FRAME_PREFIX_BYTES + ciphertext.length);
  frame[0] = isFinal ? FINAL_FLAG : 0;
  writeUint32(frame, 1, ciphertext.length);
  frame.set(ciphertext, BACKUP_FRAME_PREFIX_BYTES);
  return frame;
}

export function decodeBackupBlockFramePrefix(prefix: Uint8Array): { isFinal: boolean; length: number } | null {
  if (prefix.length < BACKUP_FRAME_PREFIX_BYTES) return null;
  if ((prefix[0] & ~FINAL_FLAG) !== 0) return null;

  const length = readUint32(prefix, 1);
  if (length < BACKUP_TAG_BYTES || length > BACKUP_MAX_BLOCK_BYTES + BACKUP_TAG_BYTES) return null;

  return { isFinal: (prefix[0] & FINAL_FLAG) !== 0, length };
}

async function readExact(source: BackupSource, position: number, length: number): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let readBytes = 0;

  while (readBytes < length) {
    const chunk = await source.read(position + readBytes, length - readBytes);
    if (chunk.length === 0) throw new BackupStreamError('truncated');
    parts.push(chunk);
    readBytes += chunk.length;
  }

  return parts.length === 1 ? parts[0] : concatBytes(parts);
}

function defaultRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

/** Gives the UI and progress indicators a chance to render between blocks. */
export function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export interface EncryptBackupStreamOptions {
  blockBytes?: number;
  iterations?: number;
  randomBytes?: (length: number) => Uint8Array;
  onProgress?: (progress: BackupProgress) => void;
}

export interface BackupStreamWriter {
  header: BackupStreamHeader;
  write(chunk: Uint8Array): Promise<void>;
  finalize(): Promise<void>;
}

export interface CreateBackupStreamWriterOptions {
  blockBytes?: number;
  iterations?: number;
  randomBytes?: (length: number) => Uint8Array;
  onProgress?: (processedBytes: number) => void;
  /** Checked after every block so a running export can be cancelled. */
  shouldAbort?: () => boolean;
  /** Pre-derived key for a backup set; avoids a PBKDF2 run per file. */
  key?: CryptoKey;
  /** Pre-configured header (same salt as the rest of the backup set). */
  header?: BackupStreamHeader;
}

/**
 * Incremental writer for the streaming format. Callers can produce data on the
 * fly (for example table rows) instead of materializing the whole file first.
 */
export async function createBackupStreamWriter(
  subtle: SubtleCrypto,
  sink: BackupSink,
  password: string,
  options: CreateBackupStreamWriterOptions = {}
): Promise<BackupStreamWriter> {
  const blockBytes = Math.floor(options.blockBytes ?? options.header?.blockBytes ?? BACKUP_BLOCK_BYTES);
  if (blockBytes < 1 || blockBytes > BACKUP_MAX_BLOCK_BYTES) throw new BackupStreamError('block-limit');

  const header =
    options.header ??
    createBackupStreamHeader(options.randomBytes ?? defaultRandomBytes, options.iterations ?? BACKUP_DEFAULT_ITERATIONS, blockBytes);
  const headerBytes = encodeBackupStreamHeader(header);
  const key = options.key ?? (await deriveBackupStreamKey(subtle, password, header));
  const buffer = new Uint8Array(blockBytes);

  let filled = 0;
  let index = 0;
  let processedBytes = 0;
  let finalized = false;

  const flush = async (isFinal: boolean): Promise<void> => {
    const nonce = backupBlockNonce(header.noncePrefix, index);
    const additionalData = backupBlockAdditionalData(headerBytes, index, isFinal);
    const ciphertext = await encryptBackupBlock(subtle, key, nonce, additionalData, buffer.subarray(0, filled));

    await sink.write(encodeBackupBlockFrame(isFinal, ciphertext));
    processedBytes += filled;
    index += 1;
    filled = 0;
    options.onProgress?.(processedBytes);
    await yieldToEventLoop();
    if (options.shouldAbort?.()) throw new BackupStreamError('aborted');
  };

  await sink.write(headerBytes);

  return {
    header,
    async write(chunk: Uint8Array): Promise<void> {
      if (finalized) throw new BackupStreamError('finalized');

      let offset = 0;
      while (offset < chunk.length) {
        const take = Math.min(blockBytes - filled, chunk.length - offset);
        buffer.set(chunk.subarray(offset, offset + take), filled);
        filled += take;
        offset += take;
        if (filled === blockBytes) await flush(false);
      }
    },
    async finalize(): Promise<void> {
      if (finalized) return;
      finalized = true;
      await flush(true);
    }
  };
}

export async function encryptBackupStream(
  subtle: SubtleCrypto,
  source: BackupSource,
  sink: BackupSink,
  password: string,
  options: EncryptBackupStreamOptions = {}
): Promise<BackupStreamHeader> {
  const totalBytes = await source.size();
  const blockBytes = Math.floor(options.blockBytes ?? BACKUP_BLOCK_BYTES);
  const writer = await createBackupStreamWriter(subtle, sink, password, {
    ...options,
    onProgress: (processedBytes) => options.onProgress?.({ processedBytes, totalBytes })
  });

  let position = 0;
  while (position < totalBytes) {
    const chunk = await readAtMost(source, position, blockBytes);
    if (chunk.length === 0) break;
    await writer.write(chunk);
    position += chunk.length;
  }

  await writer.finalize();
  return writer.header;
}

async function readAtMost(source: BackupSource, position: number, length: number): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let readBytes = 0;

  while (readBytes < length) {
    const chunk = await source.read(position + readBytes, length - readBytes);
    if (chunk.length === 0) break;
    parts.push(chunk);
    readBytes += chunk.length;
  }

  return parts.length === 1 ? parts[0] : concatBytes(parts);
}

export interface DecryptBackupStreamOptions {
  onProgress?: (progress: BackupProgress) => void;
  /** Pre-derived key for a backup set; avoids a PBKDF2 run per file. */
  key?: CryptoKey;
}

export async function decryptBackupStream(
  subtle: SubtleCrypto,
  source: BackupSource,
  sink: BackupSink,
  password: string,
  options: DecryptBackupStreamOptions = {}
): Promise<BackupStreamHeader> {
  const totalBytes = await source.size();
  const headerBytes = await readExact(source, 0, BACKUP_HEADER_BYTES);
  const decoded = decodeBackupStreamHeader(headerBytes);
  if (!decoded.ok) {
    if (decoded.reason === 'unsupported-kdf') throw new BackupStreamError('kdf-unsupported');
    if (decoded.reason === 'unsupported-version') throw new BackupStreamError('version-unsupported');
    throw new BackupStreamError('header');
  }
  const header = decoded.header;

  const key = options.key ?? (await deriveBackupStreamKey(subtle, password, header));

  let position = BACKUP_HEADER_BYTES;
  let index = 0;
  let processedBytes = 0;

  for (;;) {
    const prefix = await readExact(source, position, BACKUP_FRAME_PREFIX_BYTES);
    position += BACKUP_FRAME_PREFIX_BYTES;
    const frame = decodeBackupBlockFramePrefix(prefix);
    if (!frame || frame.length > header.blockBytes + BACKUP_TAG_BYTES) throw new BackupStreamError('frame');

    const ciphertext = await readExact(source, position, frame.length);
    position += frame.length;

    const nonce = backupBlockNonce(header.noncePrefix, index);
    const additionalData = backupBlockAdditionalData(headerBytes, index, frame.isFinal);
    const plaintext = await decryptBackupBlock(subtle, key, nonce, additionalData, ciphertext);

    await sink.write(plaintext);
    processedBytes += plaintext.length;
    options.onProgress?.({ processedBytes, totalBytes });
    index += 1;

    if (frame.isFinal) {
      if (position !== totalBytes) throw new BackupStreamError('trailing-data');
      return header;
    }

    if (position >= totalBytes) throw new BackupStreamError('truncated');
    await yieldToEventLoop();
  }
}
