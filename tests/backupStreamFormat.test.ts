import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_FRAME_PREFIX_BYTES,
  BACKUP_HEADER_BYTES,
  BACKUP_MIN_ITERATIONS,
  BACKUP_TAG_BYTES,
  BackupStreamError,
  createBackupStreamHeader,
  decodeBackupStreamHeader,
  decryptBackupStream,
  encodeBackupStreamHeader,
  encryptBackupStream,
  looksLikeBackupStream
} from '../src/domain/services/backupStreamFormat.ts';

const subtle = globalThis.crypto.subtle;
const PASSWORD = 'correct horse battery staple';
const ITERATIONS = BACKUP_MIN_ITERATIONS;

function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

class MemorySource {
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

class MemorySink {
  chunks: Uint8Array[];

  constructor() {
    this.chunks = [];
  }

  async write(chunk: Uint8Array): Promise<void> {
    this.chunks.push(chunk);
  }

  bytes(): Uint8Array {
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

function payload(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i++) bytes[i] = (i * 37 + 11) % 256;
  return bytes;
}

async function encrypt(bytes: Uint8Array, blockBytes = 16): Promise<Uint8Array> {
  const sink = new MemorySink();
  await encryptBackupStream(subtle, new MemorySource(bytes), sink, PASSWORD, {
    blockBytes,
    iterations: ITERATIONS,
    randomBytes
  });
  return sink.bytes();
}

async function decrypt(bytes: Uint8Array, password = PASSWORD): Promise<Uint8Array> {
  const sink = new MemorySink();
  await decryptBackupStream(subtle, new MemorySource(bytes), sink, password);
  return sink.bytes();
}

async function rejects(encrypted: Uint8Array, password = PASSWORD): Promise<void> {
  await assert.rejects(decryptBackupStream(subtle, new MemorySource(encrypted), new MemorySink(), password), BackupStreamError);
}

async function rejectsWithCode(encrypted: Uint8Array, code: string): Promise<void> {
  await assert.rejects(
    decryptBackupStream(subtle, new MemorySource(encrypted), new MemorySink(), PASSWORD),
    (error: BackupStreamError) => error instanceof BackupStreamError && error.code === code
  );
}

function expectEqual(actual: Uint8Array, expected: Uint8Array): void {
  assert.deepEqual(Array.from(actual), Array.from(expected));
}

test('roundtrip: empty file still has one authenticated block', async () => {
  const encrypted = await encrypt(new Uint8Array(0));
  expectEqual(await decrypt(encrypted), new Uint8Array(0));
});

test('roundtrip: small payload', async () => {
  const data = payload(5);
  expectEqual(await decrypt(await encrypt(data)), data);
});

test('roundtrip: exactly one block', async () => {
  const data = payload(16);
  expectEqual(await decrypt(await encrypt(data)), data);
});

test('roundtrip: exactly at a block boundary (two full blocks)', async () => {
  const data = payload(32);
  const encrypted = await encrypt(data);
  assert.ok(encrypted.length > BACKUP_HEADER_BYTES + 2 * (BACKUP_FRAME_PREFIX_BYTES + BACKUP_TAG_BYTES));
  expectEqual(await decrypt(encrypted), data);
});

test('roundtrip: multi-block payload', async () => {
  const data = payload(37);
  expectEqual(await decrypt(await encrypt(data)), data);
});

test('rejects a truncated file (missing final block)', async () => {
  const encrypted = await encrypt(payload(37));
  await rejects(encrypted.slice(0, encrypted.length - 1));
});

test('rejects reordered blocks', async () => {
  const blockBytes = 16;
  const encrypted = await encrypt(payload(blockBytes * 2 + 1), blockBytes);
  const frameLength = BACKUP_FRAME_PREFIX_BYTES + blockBytes + BACKUP_TAG_BYTES;
  const first = encrypted.slice(BACKUP_HEADER_BYTES, BACKUP_HEADER_BYTES + frameLength);
  const second = encrypted.slice(BACKUP_HEADER_BYTES + frameLength, BACKUP_HEADER_BYTES + frameLength * 2);
  const rest = encrypted.slice(BACKUP_HEADER_BYTES + frameLength * 2);

  const reordered = new Uint8Array(encrypted.length);
  reordered.set(encrypted.slice(0, BACKUP_HEADER_BYTES), 0);
  reordered.set(second, BACKUP_HEADER_BYTES);
  reordered.set(first, BACKUP_HEADER_BYTES + frameLength);
  reordered.set(rest, BACKUP_HEADER_BYTES + frameLength * 2);

  await rejects(reordered);
});

test('rejects a tampered header', async () => {
  const encrypted = await encrypt(payload(20));
  const tampered = new Uint8Array(encrypted);
  tampered[20] ^= 0xff;
  await rejects(tampered);
});

test('rejects a wrong password', async () => {
  const encrypted = await encrypt(payload(20));
  await rejects(encrypted, 'wrong password');
});

test('rejects tampered ciphertext', async () => {
  const encrypted = await encrypt(payload(20));
  const tampered = new Uint8Array(encrypted);
  tampered[BACKUP_HEADER_BYTES + BACKUP_FRAME_PREFIX_BYTES + 2] ^= 0xff;
  await rejects(tampered);
});

test('rejects a block that is falsely marked as final', async () => {
  const encrypted = await encrypt(payload(37));
  const tampered = new Uint8Array(encrypted);
  tampered[BACKUP_HEADER_BYTES] = 1;
  await rejects(tampered);
});

test('detects the streaming format and leaves legacy JSON backups alone', async () => {
  const encrypted = await encrypt(payload(4));
  assert.equal(looksLikeBackupStream(encrypted.slice(0, 12)), true);

  const legacy = new TextEncoder().encode('{"version":2,"salt":"ab"');
  assert.equal(looksLikeBackupStream(legacy), false);
  assert.equal(looksLikeBackupStream(new Uint8Array(0)), false);
});

test('rejects a newer container version with a clear code', async () => {
  const encrypted = await encrypt(payload(20));
  const tampered = new Uint8Array(encrypted);
  tampered[10] = 2; // magic (10 bytes), then the format version
  await rejectsWithCode(tampered, 'version-unsupported');
});

test('rejects an unknown KDF type with a clear code', async () => {
  const encrypted = await encrypt(payload(20));
  const tampered = new Uint8Array(encrypted);
  tampered[11] = 2; // magic (10 bytes) + format version (1 byte)
  await rejectsWithCode(tampered, 'kdf-unsupported');
});

test('rejects a missing final marker', async () => {
  const encrypted = await encrypt(payload(20));
  const tampered = new Uint8Array(encrypted);
  const finalFlagOffset = tampered.length - (BACKUP_FRAME_PREFIX_BYTES + 4 + BACKUP_TAG_BYTES);
  assert.equal(tampered[finalFlagOffset], 1);
  tampered[finalFlagOffset] = 0;
  await rejects(tampered);
});

test('rejects headers below the minimum PBKDF2 iteration count', () => {
  assert.throws(() => createBackupStreamHeader(randomBytes, BACKUP_MIN_ITERATIONS - 1), BackupStreamError);

  const header = createBackupStreamHeader(randomBytes, BACKUP_MIN_ITERATIONS);
  const bytes = encodeBackupStreamHeader(header);
  assert.equal(decodeBackupStreamHeader(bytes).ok, true);

  const weak = new Uint8Array(bytes);
  new DataView(weak.buffer, weak.byteOffset, weak.byteLength).setUint32(12, BACKUP_MIN_ITERATIONS - 1);
  assert.deepEqual(decodeBackupStreamHeader(weak), { ok: false, reason: 'invalid' });
});
