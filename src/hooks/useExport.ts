/**
 * Export / Import via AES-256-GCM + PBKDF2.
 *
 * Encryption scheme:
 *   salt = 32 random bytes
 *   key  = PBKDF2(password, salt, 650_000 iterations, 32 bytes, SHA-256)
 *   iv   = 12 random bytes
 *   data = AES-256-GCM(key, iv, JSON payload)
 *   file = JSON { version, salt, iv, data }
 *
 * PBKDF2-HMAC-SHA256: 650,000 iterations
 * Header validation accepts 600,000 to 5,000,000 iterations.
 */
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Image } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import { getDatabase } from '../data/db/database';
import { migrateLegacyPurchaseCostsInTransaction } from '../data/db/migrations/v15_vehicle_purchase_price';
import { formatDate, todayTs } from '../utils/date';
import { recalculateVehicleOdometer } from '../utils/updateVehicleOdometer';
import { decryptImage, deleteEncryptedImage, encryptImage } from '@/security/imageEncryption';
import { syncNotifications } from '@/notifications/syncNotifications';
import { fromByteArray, toByteArray } from 'react-native-quick-base64';
import type { TFunction } from 'i18next';
import { getDatabaseKey } from '@/security/keyManager';
import {
  BACKUP_DEFAULT_ITERATIONS,
  BACKUP_HEADER_BYTES,
  BackupStreamError,
  decodeBackupStreamHeader,
  decryptBackupStream,
  deriveBackupStreamKey,
  looksLikeBackupStream,
  type BackupStreamWriter
} from '@/domain/services/backupStreamFormat';
import { clearBackupRunStatus, markBackupRunRunning, readBackupRunStatus } from '@/data/backupRunStatus';
import { acquireBackupLock } from '@/data/backupLock';
import {
  BACKUP_RECORD_APP,
  BACKUP_RECORD_FORMAT_VERSION,
  BACKUP_RECORD_MAX_BYTES,
  BackupRecordParser,
  encodeBackupRecord,
  isNewerBackupSchema
} from '@/domain/services/backupRecordStream';
import { BACKUP_TABLE_PAYLOAD_KEYS, classifyBackupTables } from '@/domain/services/backupTables';
import { writeDatabaseRecords } from '@/data/backupRecords';
import { createBackupFileWriter, createBytesBackupSource, createFileBackupSource, decryptBackupBytes } from '@/security/streamingBackup';
import { createSafBackupFolder, type BackupFolderFile } from '@/data/backupFolder';
import { SecureStoreAutoBackupRepo } from '@/data/repositories/SecureStoreAutoBackupRepo';
import { defaultAutoBackupSettings } from '@/domain/entities/AutoBackupSettings';
import { defaultFuelSettings } from '@/domain/entities/FuelSettings';
import { SecureStoreFuelSettingsRepo } from '@/data/repositories/SecureStoreFuelSettingsRepo';
import { cancelScheduledAutoBackup } from '@/data/autoBackupScheduler';
import { cleanupDecryptedPreviews } from '@/security/cleanupPreviewCache';
import { useAppStore } from '@/store/appStore';

export type ExportResult = { success: true; fileUri: string } | { success: false; error: string; cancelled?: true };

export interface ImportIssue {
  kind: 'image' | 'note' | 'table';
  source?: 'vehicle' | 'service' | 'cost' | 'document';
  location: string;
}

export interface ImportSummary {
  /** Which backup format was recognized. */
  format?: 'legacy' | 'streaming';
  counts: {
    vehicles: number;
    serviceEntries: number;
    fuelEntries: number;
    kmUpdates: number;
    costs: number;
    documents: number;
    serviceTypes: number;
    paymentTypes: number;
    images: number;
  };
  issues: ImportIssue[];
}

export type ImportResult = { success: true; summary: ImportSummary } | { success: false; error?: string; cancelled?: true };

type ClearAllDataResult = { success: true } | { success: false; error: string };

interface BackupPayload {
  version: number;
  exportedAt: number;
  vehicles: any[];
  serviceTypes?: any[];
  paymentTypes?: any[];
  serviceEntries: any[];
  fuelEntries: any[];
  kmUpdates?: any[];
  vehicleCosts: any[];
  documents?: any[];
  documentPages?: any[];
  images?: Record<string, unknown>;
}

interface EncryptedEnvelope {
  version: 2;
  salt: string; // hex, 32 bytes
  iv: string; // hex, 12 bytes
  data: string; // hex, ciphertext + 16-byte GCM tag appended by SubtleCrypto
}

type ImportImageReference = {
  key: string;
  source: NonNullable<ImportIssue['source']>;
  location: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasStringField(value: unknown, ...keys: string[]): boolean {
  return isRecord(value) && keys.some((key) => typeof value[key] === 'string' && value[key].trim().length > 0);
}

function hasNumberField(value: unknown, ...keys: string[]): boolean {
  return isRecord(value) && keys.some((key) => typeof value[key] === 'number' && Number.isFinite(value[key]));
}

function isBackupPayload(value: unknown): value is BackupPayload {
  if (!isRecord(value)) return false;
  if (
    !Array.isArray(value.vehicles) ||
    !Array.isArray(value.serviceEntries) ||
    !Array.isArray(value.fuelEntries) ||
    !Array.isArray(value.vehicleCosts)
  ) {
    return false;
  }

  const optionalArrays = ['serviceTypes', 'paymentTypes', 'kmUpdates', 'documents', 'documentPages'];
  if (optionalArrays.some((key) => value[key] != null && !Array.isArray(value[key]))) return false;
  if (
    !value.vehicles.every((vehicle) => hasStringField(vehicle, 'id') && hasStringField(vehicle, 'make') && hasStringField(vehicle, 'model'))
  ) {
    return false;
  }
  if (
    !value.serviceEntries.every(
      (entry) =>
        hasStringField(entry, 'id') &&
        hasStringField(entry, 'vehicle_id', 'vehicleId') &&
        hasStringField(entry, 'service_type_id', 'serviceTypeId') &&
        hasNumberField(entry, 'date_ts', 'dateTs') &&
        hasNumberField(entry, 'odometer_km', 'odometerKm')
    )
  ) {
    return false;
  }
  if (
    !value.fuelEntries.every(
      (entry) =>
        hasStringField(entry, 'id') &&
        hasStringField(entry, 'vehicle_id', 'vehicleId') &&
        hasNumberField(entry, 'date_ts', 'dateTs') &&
        hasNumberField(entry, 'odometer_km', 'odometerKm') &&
        hasNumberField(entry, 'liters')
    )
  ) {
    return false;
  }
  if (
    Array.isArray(value.kmUpdates) &&
    !value.kmUpdates.every(
      (update) =>
        hasStringField(update, 'id') &&
        hasStringField(update, 'vehicle_id', 'vehicleId') &&
        hasNumberField(update, 'date_ts', 'dateTs') &&
        hasNumberField(update, 'odometer_km', 'odometerKm')
    )
  ) {
    return false;
  }
  if (
    !value.vehicleCosts.every(
      (cost) =>
        hasStringField(cost, 'id') &&
        hasStringField(cost, 'vehicle_id', 'vehicleId') &&
        hasStringField(cost, 'category') &&
        hasNumberField(cost, 'amount') &&
        hasNumberField(cost, 'date_ts', 'dateTs')
    )
  ) {
    return false;
  }
  if (
    Array.isArray(value.serviceTypes) &&
    !value.serviceTypes.every((serviceType) => hasStringField(serviceType, 'id') && hasStringField(serviceType, 'name'))
  ) {
    return false;
  }
  if (
    Array.isArray(value.paymentTypes) &&
    !value.paymentTypes.every((paymentType) => hasStringField(paymentType, 'id') && hasStringField(paymentType, 'name'))
  ) {
    return false;
  }
  if (
    Array.isArray(value.documents) &&
    !value.documents.every(
      (document) =>
        hasStringField(document, 'id') &&
        hasStringField(document, 'vehicle_id', 'vehicleId') &&
        hasStringField(document, 'owner_type', 'ownerType') &&
        hasStringField(document, 'owner_id', 'ownerId') &&
        hasStringField(document, 'title')
    )
  ) {
    return false;
  }
  if (
    Array.isArray(value.documentPages) &&
    !value.documentPages.every((page) => hasStringField(page, 'id') && hasStringField(page, 'document_id', 'documentId'))
  ) {
    return false;
  }
  return value.images == null || isRecord(value.images);
}

function parseImagePaths(value: unknown): string[] {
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

function findBackupImageFile(files: Map<string, BackupFolderFile>, id: string): BackupFolderFile | undefined {
  const direct = files.get(`${id}.rvlgimg`);
  if (direct) return direct;
  for (const [name, file] of files) {
    if (name.endsWith(`_${id}.rvlgimg`)) return file;
  }
  return undefined;
}

function cleanLocation(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  return value.replace(/\s+/g, ' ').trim().slice(0, 64);
}

function recordLocation(label: unknown, fallback: string, record: any): string {
  const base = cleanLocation(label, fallback);
  const dateTs = record.date_ts ?? record.dateTs;
  return typeof dateTs === 'number' && Number.isFinite(dateTs) ? `${base} · ${formatDate(dateTs)}` : base;
}

function validateImageFile(uri: string): Promise<void> {
  return new Promise((resolve, reject) => {
    Image.getSize(uri, () => resolve(), reject);
  });
}

function normalizeNote(value: unknown, location: string, issues: ImportIssue[]): string | null {
  if (value == null) return null;
  if (typeof value === 'string') return value;
  issues.push({ kind: 'note', location });
  return null;
}

async function prepareImportImages(
  references: ImportImageReference[],
  images: Record<string, unknown> | null | undefined
): Promise<{ restored: Record<string, string>; encryptedPaths: string[] }> {
  const restored: Record<string, string> = {};
  const encryptedPaths: string[] = [];
  let tempIndex = 0;

  try {
    for (const reference of references) {
      const imageBase64 = images?.[reference.key];
      if (typeof imageBase64 !== 'string') continue;

      const tempPath = `${FileSystem.cacheDirectory}revloguum-import-${tempIndex++}.jpg`;
      try {
        await FileSystem.writeAsStringAsync(tempPath, imageBase64, {
          encoding: FileSystem.EncodingType.Base64
        });
        try {
          await validateImageFile(tempPath);
        } catch {
          continue;
        }

        const encryptedPath = await encryptImage(tempPath);
        restored[reference.key] = encryptedPath;
        encryptedPaths.push(encryptedPath);
      } finally {
        await FileSystem.deleteAsync(tempPath, { idempotent: true }).catch(() => {});
      }
    }
  } catch (error) {
    await Promise.all(encryptedPaths.map((path) => deleteEncryptedImage(path).catch(() => {})));
    throw error;
  }

  return { restored, encryptedPaths };
}

const BACKUP_AUTH_CONTEXT = {
  app: 'Revloguum',
  format: 'backup',
  version: 3
};

const LEGACY_BACKUP_AUTH_CONTEXT = {
  ...BACKUP_AUTH_CONTEXT,
  app: 'Revloguumuum'
};

function encodeAuthContext(context: typeof BACKUP_AUTH_CONTEXT): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(JSON.stringify(context));
  const result = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  result.set(encoded);
  return result;
}

function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(new ArrayBuffer(n));
  crypto.getRandomValues(buf);
  return buf;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < buf.length; i++) buf[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return buf;
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: BACKUP_DEFAULT_ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}
async function decryptPayload(env: EncryptedEnvelope, password: string): Promise<string> {
  const salt = fromHex(env.salt);
  const iv = fromHex(env.iv);
  const data = fromHex(env.data);
  const key = await deriveKey(password, salt);
  let pt: ArrayBuffer;
  try {
    pt = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: encodeAuthContext(BACKUP_AUTH_CONTEXT)
      },
      key,
      data
    );
  } catch {
    pt = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: encodeAuthContext(LEGACY_BACKUP_AUTH_CONTEXT)
      },
      key,
      data
    );
  }

  return new TextDecoder().decode(pt);
}

async function restoreAllData(
  payload: BackupPayload,
  preRestored?: {
    restored: Record<string, string>;
    encryptedPaths: string[];
    checkMissingImages?: boolean;
  }
): Promise<ImportSummary> {
  const db = await getDatabase();

  const costIds = new Set((payload.vehicleCosts ?? []).map((cost) => cost.id));
  const purchaseCostIds = new Set((payload.vehicleCosts ?? []).filter((cost) => cost.category === 'purchase').map((cost) => cost.id));
  const legacyCostDocuments = (payload.documents ?? [])
    .filter((document) => {
      const ownerType = document.owner_type ?? document.ownerType;
      const ownerId = document.owner_id ?? document.ownerId;
      return ownerType === 'cost' && costIds.has(ownerId) && !purchaseCostIds.has(ownerId);
    })
    .sort((first, second) => {
      const firstDate = first.date_ts ?? first.dateTs ?? 0;
      const secondDate = second.date_ts ?? second.dateTs ?? 0;
      if (secondDate !== firstDate) return secondDate - firstDate;
      const firstCreated = first.created_at ?? first.createdAt ?? 0;
      const secondCreated = second.created_at ?? second.createdAt ?? 0;
      return secondCreated - firstCreated || String(first.id).localeCompare(String(second.id));
    });
  const legacyCostDocumentIds = new Set(legacyCostDocuments.map((document) => document.id));
  const legacyCostDocumentOrder = new Map(legacyCostDocuments.map((document, index) => [document.id, index] as const));
  const legacyCostDocumentOwners = new Map(
    legacyCostDocuments.map((document) => [document.id, document.owner_id ?? document.ownerId] as const)
  );
  const legacyCostPagesByCost = new Map<string, string[]>();
  const legacyCostPages = (payload.documentPages ?? [])
    .filter((page) => legacyCostDocumentIds.has(page.document_id ?? page.documentId))
    .sort((first, second) => {
      const firstDocumentOrder = legacyCostDocumentOrder.get(first.document_id ?? first.documentId) ?? 0;
      const secondDocumentOrder = legacyCostDocumentOrder.get(second.document_id ?? second.documentId) ?? 0;
      return (
        firstDocumentOrder - secondDocumentOrder ||
        (first.sort_order ?? first.sortOrder ?? 0) - (second.sort_order ?? second.sortOrder ?? 0)
      );
    });
  for (const page of legacyCostPages) {
    const ownerId = legacyCostDocumentOwners.get(page.document_id ?? page.documentId);
    if (!ownerId) continue;
    const pageIds = legacyCostPagesByCost.get(ownerId) ?? [];
    pageIds.push(page.id);
    legacyCostPagesByCost.set(ownerId, pageIds);
  }

  const restoredDocumentIds = (payload.documents ?? [])
    .filter((document) => !legacyCostDocumentIds.has(document.id))
    .map((document) => document.id);
  const replacedDocumentPages =
    restoredDocumentIds.length > 0
      ? await db.getAllAsync<{ path: string }>(
          `SELECT path FROM document_pages
           WHERE document_id IN (${restoredDocumentIds.map(() => '?').join(',')});`,
          restoredDocumentIds
        )
      : [];
  const restoredCostIds = (payload.vehicleCosts ?? []).map((cost) => cost.id).filter(Boolean);
  const replacedCostImageRows =
    restoredCostIds.length > 0
      ? await db.getAllAsync<{ image_paths: string | null }>(
          `SELECT image_paths FROM vehicle_costs WHERE id IN (${restoredCostIds.map(() => '?').join(',')});`,
          restoredCostIds
        )
      : [];
  const replacedCostImages = replacedCostImageRows.flatMap((row) => {
    try {
      const paths: unknown = JSON.parse(row.image_paths ?? '[]');
      return Array.isArray(paths) ? paths.filter((path): path is string => typeof path === 'string') : [];
    } catch {
      return [];
    }
  });

  const serviceTypeNames = new Map((payload.serviceTypes ?? []).map((serviceType) => [serviceType.id, serviceType.name]));
  const documentTitles = new Map((payload.documents ?? []).map((document) => [document.id, document.title]));
  const imageReferences: ImportImageReference[] = [];

  for (const vehicle of payload.vehicles) {
    const photoPath = vehicle.photo_path ?? vehicle.photoPath;
    if (!photoPath) continue;
    const vehicleName = vehicle.nickname || [vehicle.make, vehicle.model].filter(Boolean).join(' ');
    imageReferences.push({
      key: `vehicle_photo_${vehicle.id}`,
      source: 'vehicle',
      location: cleanLocation(vehicleName, String(vehicle.id ?? 'vehicle'))
    });
  }

  for (const entry of payload.serviceEntries) {
    const serviceTypeId = entry.service_type_id ?? entry.serviceTypeId;
    const serviceName = serviceTypeNames.get(serviceTypeId) ?? serviceTypeId;
    const label = recordLocation(serviceName, String(entry.id ?? 'service'), entry);
    parseImagePaths(entry.image_paths ?? entry.imagePaths).forEach((_, index) => {
      imageReferences.push({ key: `${entry.id}_${index}`, source: 'service', location: `${label} #${index + 1}` });
    });
  }

  for (const cost of payload.vehicleCosts) {
    const label = recordLocation(cost.category, String(cost.id ?? 'cost'), cost);
    parseImagePaths(cost.image_paths ?? cost.imagePaths).forEach((_, index) => {
      imageReferences.push({ key: `cost_${cost.id}_${index}`, source: 'cost', location: `${label} #${index + 1}` });
    });
  }

  for (const page of payload.documentPages ?? []) {
    const documentId = page.document_id ?? page.documentId;
    const documentTitle = documentTitles.get(documentId);
    const pageIndex =
      typeof page.sort_order === 'number' ? page.sort_order + 1 : typeof page.sortOrder === 'number' ? page.sortOrder + 1 : 1;
    imageReferences.push({
      key: `document_page_${page.id}`,
      source: 'document',
      location: `${cleanLocation(documentTitle, String(documentId ?? 'document'))} #${pageIndex}`
    });
  }

  let restored: Record<string, string>;
  let encryptedPaths: string[];
  let issues: ImportIssue[];

  if (preRestored) {
    ({ restored, encryptedPaths } = preRestored);
    issues =
      preRestored.checkMissingImages === false
        ? []
        : imageReferences.flatMap((reference) =>
            restored[reference.key] ? [] : [{ kind: 'image' as const, source: reference.source, location: reference.location }]
          );
  } else {
    ({ restored, encryptedPaths } = await prepareImportImages(imageReferences, payload.images));
    issues = imageReferences.flatMap((reference) =>
      restored[reference.key] ? [] : [{ kind: 'image' as const, source: reference.source, location: reference.location }]
    );
  }

  const importedDocumentIds = (payload.documents ?? []).filter((document) => !legacyCostDocumentIds.has(document.id)).length;

  const restoreTransaction = () =>
    db.withTransactionAsync(async () => {
      for (const v of payload.vehicles ?? []) {
        const vehiclePhotoKey = `vehicle_photo_${v.id}`;
        const restoredPhotoPath = restored[vehiclePhotoKey] ?? null;
        await db.runAsync(
          `INSERT INTO vehicles
          (id,make,model,year,nickname,current_odometer,base_odometer,purchase_price,residual_value,photo_path,
          tank_capacity_liters,default_fuel_price,service_intervals,
            vehicle_type,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET
            make = excluded.make,
            model = excluded.model,
            year = excluded.year,
            nickname = excluded.nickname,
            current_odometer = excluded.current_odometer,
            base_odometer = excluded.base_odometer,
            purchase_price = excluded.purchase_price,
            residual_value = excluded.residual_value,
            photo_path = excluded.photo_path,
            tank_capacity_liters = excluded.tank_capacity_liters,
            default_fuel_price = excluded.default_fuel_price,
            service_intervals = excluded.service_intervals,
            vehicle_type = excluded.vehicle_type,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at;`,
          [
            v.id,
            v.make,
            v.model,
            v.year ?? null,
            v.nickname ?? null,
            v.current_odometer ?? v.currentOdometer ?? 0,
            v.base_odometer ?? v.baseOdometer ?? v.current_odometer ?? v.currentOdometer ?? 0,
            v.purchase_price ?? v.purchasePrice ?? null,
            v.residual_value ?? v.residualValue ?? null,
            restoredPhotoPath,
            v.tank_capacity_liters ?? v.tankCapacityLiters ?? null,
            v.default_fuel_price ?? v.defaultFuelPrice ?? null,
            v.service_intervals ?? (v.serviceIntervals ? JSON.stringify(v.serviceIntervals) : null),
            v.vehicle_type ?? v.vehicleType ?? 'motorcycle',
            v.created_at ?? v.createdAt ?? Date.now(),
            v.updated_at ?? v.updatedAt ?? Date.now()
          ]
        );
      }

      for (const t of payload.serviceTypes ?? []) {
        if (t.is_system || t.isSystem) continue;
        await db.runAsync(
          `INSERT INTO service_types (id,name,translation_key,icon,is_system,sort_order,created_at)
         VALUES (?,?,?,?,0,?,?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           translation_key = excluded.translation_key,
           icon = excluded.icon,
           sort_order = excluded.sort_order;`,
          [
            t.id,
            t.name,
            t.translation_key ?? t.translationKey ?? null,
            t.icon ?? 'wrench',
            t.sort_order ?? t.sortOrder ?? 0,
            t.created_at ?? t.createdAt ?? Date.now()
          ]
        );
      }

      for (const t of payload.paymentTypes ?? []) {
        if (t.id === 'purchase' || t.is_system || t.isSystem) continue;
        await db.runAsync(
          `INSERT INTO payment_types (id,name,translation_key,icon,is_system,sort_order,created_at)
         VALUES (?,?,?,?,0,?,?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           translation_key = excluded.translation_key,
           icon = excluded.icon,
           sort_order = excluded.sort_order;`,
          [
            t.id,
            t.name,
            t.translation_key ?? t.translationKey ?? null,
            t.icon ?? 'receipt',
            t.sort_order ?? t.sortOrder ?? 0,
            t.created_at ?? t.createdAt ?? Date.now()
          ]
        );
      }

      for (const e of payload.serviceEntries ?? []) {
        let oldPaths: string[] = [];
        try {
          oldPaths = JSON.parse(e.image_paths ?? '[]');
        } catch {}
        const newPaths = oldPaths.map((_: string, i: number) => restored[`${e.id}_${i}`]).filter(Boolean);
        await db.runAsync(
          `INSERT OR REPLACE INTO service_entries
           (id,vehicle_id,service_type_id,date_ts,odometer_km,cost,
            notes,image_paths,group_id,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?);`,
          [
            e.id,
            e.vehicle_id ?? e.vehicleId,
            e.service_type_id ?? e.serviceTypeId,
            e.date_ts ?? e.dateTs,
            e.odometer_km ?? e.odometerKm,
            e.cost ?? null,
            normalizeNote(e.notes, recordLocation(serviceTypeNames.get(e.service_type_id ?? e.serviceTypeId), String(e.id), e), issues),
            JSON.stringify(newPaths),
            e.group_id ?? e.groupId ?? null,
            e.created_at ?? e.createdAt ?? Date.now(),
            e.updated_at ?? e.updatedAt ?? Date.now()
          ]
        );
      }

      for (const f of payload.fuelEntries ?? []) {
        await db.runAsync(
          `INSERT OR REPLACE INTO fuel_entries
           (id,vehicle_id,date_ts,odometer_km,liters,cost,notes,created_at)
         VALUES (?,?,?,?,?,?,?,?);`,
          [
            f.id,
            f.vehicle_id ?? f.vehicleId,
            f.date_ts ?? f.dateTs,
            f.odometer_km ?? f.odometerKm,
            f.liters,
            f.cost ?? null,
            normalizeNote(f.notes, recordLocation('Fuel entry', String(f.id), f), issues),
            f.created_at ?? f.createdAt ?? Date.now()
          ]
        );
      }

      for (const u of payload.kmUpdates ?? []) {
        await db.runAsync(
          `INSERT OR REPLACE INTO km_updates
           (id,vehicle_id,date_ts,odometer_km,notes,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?);`,
          [
            u.id,
            u.vehicle_id ?? u.vehicleId,
            u.date_ts ?? u.dateTs,
            u.odometer_km ?? u.odometerKm,
            normalizeNote(u.notes, recordLocation('Odometer update', String(u.id), u), issues),
            u.created_at ?? u.createdAt ?? Date.now(),
            u.updated_at ?? u.updatedAt ?? Date.now()
          ]
        );
      }

      for (const c of payload.vehicleCosts ?? []) {
        const restoredIntervalType = c.interval_type ?? c.intervalType ?? null;
        const restoredKind =
          c.kind ??
          (restoredIntervalType === 'monthly' || restoredIntervalType === 'yearly' || restoredIntervalType === 'custom'
            ? 'interval'
            : 'history');

        const restoredIntervalDays =
          c.interval_days ?? c.intervalDays ?? (restoredIntervalType === 'monthly' ? 30 : restoredIntervalType === 'yearly' ? 365 : null);
        let oldImagePaths: string[] = [];
        try {
          oldImagePaths = JSON.parse(c.image_paths ?? c.imagePaths ?? '[]');
        } catch {}
        const imagePaths = oldImagePaths.map((_: string, index: number) => restored[`cost_${c.id}_${index}`]).filter(Boolean);
        imagePaths.push(...(legacyCostPagesByCost.get(c.id) ?? []).map((pageId) => restored[`document_page_${pageId}`]).filter(Boolean));

        await db.runAsync(
          `INSERT OR REPLACE INTO vehicle_costs
           (id,vehicle_id,kind,category,amount,date_ts,interval_type,interval_days,payment_interval_id,interval_due_ts,notes,image_paths,created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?);`,
          [
            c.id,
            c.vehicle_id ?? c.vehicleId,
            restoredKind,
            c.category,
            c.amount,
            c.date_ts ?? c.dateTs,
            restoredKind === 'interval' ? restoredIntervalType : null,
            restoredKind === 'interval' ? restoredIntervalDays : null,
            c.payment_interval_id ?? c.paymentIntervalId ?? null,
            c.interval_due_ts ?? c.intervalDueTs ?? null,
            normalizeNote(c.notes, recordLocation(c.category, String(c.id), c), issues),
            JSON.stringify(imagePaths),
            c.created_at ?? c.createdAt ?? Date.now()
          ]
        );
      }

      for (const document of payload.documents ?? []) {
        const documentNotes = normalizeNote(document.notes, cleanLocation(document.title, String(document.id)), issues);
        if (legacyCostDocumentIds.has(document.id)) continue;
        await db.runAsync(
          `INSERT OR REPLACE INTO documents
          (id,vehicle_id,owner_type,owner_id,title,category,date_ts,notes,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?);`,
          [
            document.id,
            document.vehicle_id ?? document.vehicleId,
            document.owner_type ?? document.ownerType,
            document.owner_id ?? document.ownerId,
            document.title,
            document.category ?? null,
            document.date_ts ?? document.dateTs ?? Date.now(),
            documentNotes,
            document.created_at ?? document.createdAt ?? Date.now(),
            document.updated_at ?? document.updatedAt ?? Date.now()
          ]
        );
      }

      for (const page of payload.documentPages ?? []) {
        if (legacyCostDocumentIds.has(page.document_id ?? page.documentId)) continue;
        const pagePath = restored[`document_page_${page.id}`];
        if (!pagePath) continue;
        await db.runAsync(
          `INSERT OR REPLACE INTO document_pages
          (id,document_id,path,sort_order)
         VALUES (?,?,?,?);`,
          [page.id, page.document_id ?? page.documentId, pagePath, page.sort_order ?? page.sortOrder ?? 0]
        );
      }

      // Derive every current odometer from its authoritative sources again, so
      // restored data (including old backups without km updates) stays consistent.
      for (const v of payload.vehicles ?? []) {
        await recalculateVehicleOdometer(db, v.id);
      }

      await migrateLegacyPurchaseCostsInTransaction(db);
    });

  try {
    await restoreTransaction();
  } catch (error) {
    await Promise.all(encryptedPaths.map((path) => deleteEncryptedImage(path).catch(() => {})));
    throw error;
  }

  const replacedImagePaths = new Set([...replacedDocumentPages.map((page) => page.path), ...replacedCostImages]);
  await Promise.all([...replacedImagePaths].map((path) => deleteEncryptedImage(path).catch(() => {})));

  return {
    counts: {
      vehicles: payload.vehicles.length,
      serviceEntries: payload.serviceEntries.length,
      fuelEntries: payload.fuelEntries.length,
      kmUpdates: (payload.kmUpdates ?? []).length,
      costs: payload.vehicleCosts.length,
      documents: importedDocumentIds,
      serviceTypes: (payload.serviceTypes ?? []).filter((serviceType) => !serviceType.is_system && !serviceType.isSystem).length,
      paymentTypes: (payload.paymentTypes ?? []).filter(
        (paymentType) => paymentType.id !== 'purchase' && !paymentType.is_system && !paymentType.isSystem
      ).length,
      images: preRestored
        ? Object.keys(restored).length
        : Math.max(0, imageReferences.length - issues.filter((issue) => issue.kind === 'image').length)
    },
    issues
  };
}

async function readCurrentSchemaVersion(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ version: number }>('SELECT version FROM schema_version LIMIT 1;');
  return row?.version ?? 0;
}

/**
 * Import of the streaming format. Database rows are collected (small), images
 * are restored one at a time so no single large payload is held in memory.
 */
async function importStreamingBackup(
  fileUri: string,
  password: string,
  t: TFunction,
  onProgress?: (processedBytes: number) => void
): Promise<ImportResult> {
  const deviceKeyHex = await getDatabaseKey();
  const currentSchemaVersion = await readCurrentSchemaVersion();
  const tables: Record<string, Record<string, unknown>[]> = Object.create(null);
  const restored: Record<string, string> = Object.create(null);
  const encryptedPaths: string[] = [];
  const issues: ImportIssue[] = [];
  let metaSeen = false;
  let endSeen = false;
  let tempIndex = 0;

  const parser = new BackupRecordParser(async (record) => {
    if (record.type === 'meta') {
      metaSeen = true;
      if (record.app !== BACKUP_RECORD_APP) throw new Error('Invalid backup record: unexpected app');
      if (record.formatVersion > BACKUP_RECORD_FORMAT_VERSION) {
        throw new BackupStreamError('version-unsupported');
      }
      if (isNewerBackupSchema(record.schemaVersion, currentSchemaVersion)) {
        throw new BackupStreamError('version-unsupported');
      }
      return;
    }

    if (!metaSeen) throw new Error('Invalid backup record: missing meta');

    if (record.type === 'row') {
      (tables[record.table] ??= []).push(record.row);
      return;
    }

    if (record.type === 'end') {
      endSeen = true;
      return;
    }

    // Image references belong to folder backups; the folder import resolves them.
    if (record.type !== 'image') return;

    const tempPath = `${FileSystem.cacheDirectory}revloguum-import-${tempIndex++}.jpg`;
    try {
      await FileSystem.writeAsStringAsync(tempPath, record.data, { encoding: FileSystem.EncodingType.Base64 });
      await validateImageFile(tempPath);
      const encryptedPath = await encryptImage(tempPath, deviceKeyHex);
      const previous = restored[record.key];
      if (previous) {
        const previousIndex = encryptedPaths.indexOf(previous);
        if (previousIndex >= 0) encryptedPaths.splice(previousIndex, 1);
        await deleteEncryptedImage(previous).catch(() => {});
      }
      restored[record.key] = encryptedPath;
      encryptedPaths.push(encryptedPath);
    } catch {
      issues.push({ kind: 'image', source: record.source, location: record.location });
    } finally {
      await FileSystem.deleteAsync(tempPath, { idempotent: true }).catch(() => {});
    }
  });

  try {
    await decryptBackupStream(crypto.subtle, createFileBackupSource(fileUri), { write: (chunk) => parser.write(chunk) }, password, {
      onProgress: (progress) => onProgress?.(progress.processedBytes)
    });
    await parser.end();
    if (!metaSeen || !endSeen) throw new Error('Incomplete backup');
  } catch (error) {
    await Promise.all(encryptedPaths.map((path) => deleteEncryptedImage(path).catch(() => {})));
    if (error instanceof BackupStreamError && error.code === 'version-unsupported') {
      return { success: false, error: t('settings.backupFromNewerVersion') };
    }
    return { success: false, error: t('settings.wrongPasswordOrCorruptBackup') };
  }

  for (const table of classifyBackupTables(Object.keys(tables)).unknown) {
    issues.push({ kind: 'table', location: table });
  }

  const payload: BackupPayload = {
    version: 7,
    exportedAt: Date.now(),
    vehicles: [],
    serviceEntries: [],
    fuelEntries: [],
    vehicleCosts: []
  };

  for (const [table, rows] of Object.entries(tables)) {
    const payloadKey = BACKUP_TABLE_PAYLOAD_KEYS[table];
    if (payloadKey) (payload as unknown as Record<string, unknown[]>)[payloadKey] = rows;
  }

  try {
    const summary = await restoreAllData(payload, { restored, encryptedPaths });
    return { success: true, summary: { ...summary, format: 'streaming', issues: [...issues, ...summary.issues] } };
  } catch {
    return { success: false, error: t('settings.importFailed') };
  }
}

export function useExport() {
  const { t } = useTranslation();

  /**
   * Export: streams meta/row/image records into the encrypted backup format.
   * Images are re-encrypted with the backup password so the file stays portable.
   */
  const exportDatabase = useCallback(
    async (
      password: string,
      options?: { onProgress?: (processedBytes: number) => void; shouldAbort?: () => boolean }
    ): Promise<ExportResult> => {
      const release = acquireBackupLock();
      if (!release) return { success: false, error: t('backup.exportBusy') };

      const fileUri = `${FileSystem.cacheDirectory}Revloguum_backup_${formatDate(todayTs())}.rvlg`;

      try {
        const db = await getDatabase();
        const deviceKeyHex = await getDatabaseKey();

        await markBackupRunRunning(fileUri);

        try {
          try {
            const writer = await createBackupFileWriter(fileUri, password, {
              blockBytes: 4 * 1024 * 1024,
              onProgress: options?.onProgress,
              shouldAbort: options?.shouldAbort
            });

            await writeDatabaseRecords(db, writer, async (image) => {
              const isEncrypted = image.path.endsWith('.enc');
              const previewUri = isEncrypted ? await decryptImage(image.path, deviceKeyHex) : image.path;
              try {
                const data = await FileSystem.readAsStringAsync(previewUri, { encoding: FileSystem.EncodingType.Base64 });
                if (data.length + 512 > BACKUP_RECORD_MAX_BYTES) {
                  throw new Error('Backup image record exceeds the maximum record size');
                }
                await writer.write(
                  encodeBackupRecord({ type: 'image', key: image.key, source: image.source, location: image.location, data })
                );
              } finally {
                if (isEncrypted) {
                  await FileSystem.deleteAsync(previewUri, { idempotent: true }).catch(() => {});
                }
              }
            });
            await writer.finalize();
          } catch (error) {
            await FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => {});
            throw error;
          }
        } finally {
          await clearBackupRunStatus();
        }

        return { success: true, fileUri };
      } catch (error) {
        if (error instanceof BackupStreamError && error.code === 'aborted') {
          return { success: false, cancelled: true, error: t('backup.exportCancelled') };
        }
        return { success: false, error: t('settings.exportFailed') };
      } finally {
        release();
      }
    },
    [t]
  );

  /** Step 2b: copy the prepared backup into a user-picked folder via SAF (streamed). */
  const saveExportFileToFolder = useCallback(
    async (fileUri: string): Promise<{ success: boolean; error?: string }> => {
      let targetUri: string | null = null;
      try {
        const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!permission.granted) return { success: false, error: t('settings.saveToFolderFailed') };

        const info = await FileSystem.getInfoAsync(fileUri);
        if (!info.exists || info.isDirectory) {
          return { success: false, error: t('settings.saveToFolderFailed') };
        }

        const fileName = fileUri.split('/').pop() ?? `Revloguum_backup_${Date.now()}.rvlg`;
        targetUri = await FileSystem.StorageAccessFramework.createFileAsync(
          permission.directoryUri,
          fileName,
          'application/octet-stream'
        );

        const total = info.size ?? 0;
        const chunkBytes = 1024 * 1024;

        for (let position = 0; position < total; position += chunkBytes) {
          const length = Math.min(chunkBytes, total - position);
          const base64 = await FileSystem.readAsStringAsync(fileUri, {
            encoding: FileSystem.EncodingType.Base64,
            position,
            length
          });
          await FileSystem.writeAsStringAsync(targetUri, base64, {
            encoding: FileSystem.EncodingType.Base64,
            append: position > 0
          });
        }

        return { success: true };
      } catch {
        if (targetUri) {
          await FileSystem.deleteAsync(targetUri, { idempotent: true }).catch(() => {});
        }
        return { success: false, error: t('settings.saveToFolderFailed') };
      }
    },
    [t]
  );

  /** Step 2: share the prepared file via expo-sharing (works correctly on Android). */
  const shareExportFile = useCallback(
    async (fileUri: string): Promise<{ success: boolean; error?: string }> => {
      try {
        const available = await Sharing.isAvailableAsync();
        if (!available) {
          return {
            success: false,
            error: t('settings.sharingUnavailable')
          };
        }
        await Sharing.shareAsync(fileUri, {
          mimeType: 'application/octet-stream',
          dialogTitle: 'Save Revloguum backup',
          UTI: 'public.data'
        });
        return { success: true };
      } catch (error) {
        if (error instanceof Error && error.message.toLowerCase().includes('cancel')) return { success: true };
        return { success: false, error: t('settings.sharingFailed') };
      }
    },
    [t]
  );

  /**
   * Import: pick .rvlg → PBKDF2+AES-256-GCM decrypt → INSERT OR REPLACE.
   * DB stays open the whole time - no file system manipulation.
   */
  const importDatabase = useCallback(
    async (password: string, options?: { onProgress?: (processedBytes: number) => void }): Promise<ImportResult> => {
      if (!password.trim()) {
        return { success: false, error: t('settings.passwordRequired') };
      }

      let picked: Awaited<ReturnType<typeof DocumentPicker.getDocumentAsync>>;
      try {
        picked = await DocumentPicker.getDocumentAsync({
          type: '*/*',
          copyToCacheDirectory: true
        });
      } catch {
        return { success: false, error: t('settings.importFailed') };
      }
      if (picked.canceled) return { success: false, cancelled: true };

      const release = acquireBackupLock();
      if (!release) return { success: false, error: t('backup.exportBusy') };

      try {
        try {
          const fileUri = picked.assets[0].uri;
          const head = toByteArray(
            await FileSystem.readAsStringAsync(fileUri, { encoding: FileSystem.EncodingType.Base64, position: 0, length: 12 })
          );

          if (looksLikeBackupStream(head)) {
            return await importStreamingBackup(fileUri, password, t, options?.onProgress);
          }

          const fileContent = await FileSystem.readAsStringAsync(fileUri, { encoding: FileSystem.EncodingType.UTF8 });

          let envelope: EncryptedEnvelope;
          try {
            envelope = JSON.parse(fileContent);
          } catch {
            return { success: false, error: t('settings.unknownBackupFile') };
          }
          if (envelope.version !== 2 || !envelope.iv || !envelope.data || !envelope.salt) {
            return { success: false, error: t('settings.invalidBackupFile') };
          }

          let json: string;
          try {
            json = await decryptPayload(envelope, password);
          } catch {
            return {
              success: false,
              error: t('settings.wrongPasswordOrCorruptBackup')
            };
          }

          const decodedPayload: unknown = JSON.parse(json);
          if (!isBackupPayload(decodedPayload)) {
            return { success: false, error: t('settings.corruptedBackup') };
          }
          const payload = decodedPayload;
          const summary = await restoreAllData(payload);
          return { success: true, summary: { ...summary, format: 'legacy' } };
        } catch {
          return { success: false, error: t('settings.importFailed') };
        }
      } finally {
        release();
      }
    },
    [t]
  );

  /**
   * Import a database backup from an auto-backup folder and restore its
   * referenced images from the sibling images directory.
   */
  const importFromBackupFolder = useCallback(
    async (
      password: string,
      dbFileUri: string,
      imagesFolderUri: string | null,
      options?: { onProgress?: (processedBytes: number) => void }
    ): Promise<ImportResult> => {
      const release = acquireBackupLock();
      if (!release) return { success: false, error: t('backup.exportBusy') };

      const restored: Record<string, string> = Object.create(null);
      const encryptedPaths: string[] = [];
      let tempIndex = 0;

      try {
        const bytes = toByteArray(await FileSystem.readAsStringAsync(dbFileUri, { encoding: FileSystem.EncodingType.Base64 }));
        const decodedHeader = decodeBackupStreamHeader(bytes.slice(0, BACKUP_HEADER_BYTES));
        if (!decodedHeader.ok) return { success: false, error: t('settings.invalidBackupFile') };

        // One PBKDF2 run for the database file and every image of the set.
        const key = await deriveBackupStreamKey(crypto.subtle, password, decodedHeader.header);
        const deviceKeyHex = await getDatabaseKey();
        const currentSchemaVersion = await readCurrentSchemaVersion();
        const tables: Record<string, Record<string, unknown>[]> = Object.create(null);
        const imageRefs: { key: string; source: NonNullable<ImportIssue['source']>; location: string; id: string }[] = [];
        const issues: ImportIssue[] = [];
        let metaSeen = false;
        let endSeen = false;

        const restoreInlineImage = async (key: string, source: NonNullable<ImportIssue['source']>, location: string, base64: string) => {
          const tempPath = `${FileSystem.cacheDirectory}revloguum-import-${tempIndex++}.jpg`;
          try {
            await FileSystem.writeAsStringAsync(tempPath, base64, { encoding: FileSystem.EncodingType.Base64 });
            await validateImageFile(tempPath);
            const encryptedPath = await encryptImage(tempPath, deviceKeyHex);
            const previous = restored[key];
            if (previous) {
              const previousIndex = encryptedPaths.indexOf(previous);
              if (previousIndex >= 0) encryptedPaths.splice(previousIndex, 1);
              await deleteEncryptedImage(previous).catch(() => {});
            }
            restored[key] = encryptedPath;
            encryptedPaths.push(encryptedPath);
          } catch {
            issues.push({ kind: 'image', source, location });
          } finally {
            await FileSystem.deleteAsync(tempPath, { idempotent: true }).catch(() => {});
          }
        };

        const parser = new BackupRecordParser(async (record) => {
          if (record.type === 'meta') {
            metaSeen = true;
            if (record.app !== BACKUP_RECORD_APP) throw new Error('Invalid backup record: unexpected app');
            if (record.formatVersion > BACKUP_RECORD_FORMAT_VERSION) {
              throw new BackupStreamError('version-unsupported');
            }
            if (isNewerBackupSchema(record.schemaVersion, currentSchemaVersion)) {
              throw new BackupStreamError('version-unsupported');
            }
          } else {
            if (!metaSeen) throw new Error('Invalid backup record: missing meta');
            if (record.type === 'row') (tables[record.table] ??= []).push(record.row);
            else if (record.type === 'image-ref') imageRefs.push(record);
            else if (record.type === 'end') endSeen = true;
            else if (record.type === 'image') await restoreInlineImage(record.key, record.source, record.location, record.data);
          }
        });

        try {
          await decryptBackupStream(crypto.subtle, createBytesBackupSource(bytes), { write: (chunk) => parser.write(chunk) }, password, {
            key,
            onProgress: (progress) => options?.onProgress?.(progress.processedBytes)
          });
          await parser.end();
          if (!metaSeen || !endSeen) throw new Error('Incomplete backup');
        } catch (error) {
          await Promise.all(encryptedPaths.map((path) => deleteEncryptedImage(path).catch(() => {})));
          if (error instanceof BackupStreamError && error.code === 'version-unsupported') {
            return { success: false, error: t('settings.backupFromNewerVersion') };
          }
          return { success: false, error: t('settings.wrongPasswordOrCorruptBackup') };
        }

        if (imageRefs.length > 0 && imagesFolderUri) {
          const imagesFolder = createSafBackupFolder(imagesFolderUri);
          const imageFiles = new Map((await imagesFolder.list()).map((file) => [file.name, file]));

          for (const reference of imageRefs) {
            const file = findBackupImageFile(imageFiles, reference.id);
            if (!file) {
              issues.push({ kind: 'image', source: reference.source, location: reference.location });
              continue;
            }

            const tempPath = `${FileSystem.cacheDirectory}revloguum-import-${tempIndex++}.jpg`;
            try {
              const plaintext = await decryptBackupBytes(toByteArray(await imagesFolder.readBase64(file.uri)), key);
              await FileSystem.writeAsStringAsync(tempPath, fromByteArray(plaintext), { encoding: FileSystem.EncodingType.Base64 });
              await validateImageFile(tempPath);
              const encryptedPath = await encryptImage(tempPath, deviceKeyHex);
              const previous = restored[reference.key];
              if (previous) {
                const previousIndex = encryptedPaths.indexOf(previous);
                if (previousIndex >= 0) encryptedPaths.splice(previousIndex, 1);
                await deleteEncryptedImage(previous).catch(() => {});
              }
              restored[reference.key] = encryptedPath;
              encryptedPaths.push(encryptedPath);
            } catch {
              issues.push({ kind: 'image', source: reference.source, location: reference.location });
            } finally {
              await FileSystem.deleteAsync(tempPath, { idempotent: true }).catch(() => {});
            }
          }
        } else {
          for (const reference of imageRefs) issues.push({ kind: 'image', source: reference.source, location: reference.location });
        }

        for (const table of classifyBackupTables(Object.keys(tables)).unknown) {
          issues.push({ kind: 'table', location: table });
        }

        const payload: BackupPayload = {
          version: 7,
          exportedAt: Date.now(),
          vehicles: [],
          serviceEntries: [],
          fuelEntries: [],
          vehicleCosts: []
        };
        for (const [table, rows] of Object.entries(tables)) {
          const payloadKey = BACKUP_TABLE_PAYLOAD_KEYS[table];
          if (payloadKey) (payload as unknown as Record<string, unknown[]>)[payloadKey] = rows;
        }

        try {
          const summary = await restoreAllData(payload, {
            restored,
            encryptedPaths,
            checkMissingImages: false
          });
          return { success: true, summary: { ...summary, format: 'streaming', issues: [...issues, ...summary.issues] } };
        } catch {
          return { success: false, error: t('settings.importFailed') };
        }
      } catch {
        await Promise.all(encryptedPaths.map((path) => deleteEncryptedImage(path).catch(() => {})));
        return { success: false, error: t('settings.importFailed') };
      } finally {
        release();
      }
    },
    [t]
  );

  /** Wipe all user data without touching the DB file or encryption key. */
  const clearAllData = useCallback(async (): Promise<ClearAllDataResult> => {
    const release = acquireBackupLock();
    if (!release) return { success: false, error: t('backup.exportBusy') };

    try {
      try {
        const db = await getDatabase();
        await db.withTransactionAsync(async () => {
          await db.runAsync('DELETE FROM document_pages;');
          await db.runAsync('DELETE FROM documents;');
          await db.runAsync('DELETE FROM service_entries;');
          await db.runAsync('DELETE FROM fuel_entries;');
          await db.runAsync('DELETE FROM open_fuel_receipts;');
          await db.runAsync('DELETE FROM km_updates;');
          await db.runAsync('DELETE FROM vehicle_costs;');
          await db.runAsync('DELETE FROM vehicles;');
          await db.runAsync('DELETE FROM service_types WHERE is_system = 0;');
          await db.runAsync('DELETE FROM payment_types WHERE is_system = 0;');
          await db.runAsync('DELETE FROM notification_settings;');
        });
        for (const directory of ['revloguum_images/', 'Revloguum_images/']) {
          const imageDirectory = FileSystem.documentDirectory + directory;
          const info = await FileSystem.getInfoAsync(imageDirectory);
          if (info.exists) {
            await FileSystem.deleteAsync(imageDirectory, { idempotent: true });
          }
        }

        const previousRunStatus = await readBackupRunStatus().catch(() => null);
        if (previousRunStatus?.tempUri) {
          await FileSystem.deleteAsync(previousRunStatus.tempUri, { idempotent: true }).catch(() => {});
        }
        await clearBackupRunStatus();

        const cacheDirectory = FileSystem.cacheDirectory;
        if (cacheDirectory) {
          const cachePrefixes = ['Revloguum_backup_', 'revloguum-export-'];
          const cacheNames = await FileSystem.readDirectoryAsync(cacheDirectory).catch(() => []);
          await Promise.all(
            cacheNames
              .filter((name) => cachePrefixes.some((prefix) => name.startsWith(prefix)))
              .map((name) => FileSystem.deleteAsync(`${cacheDirectory}${name}`, { idempotent: true }).catch(() => {}))
          );
        }

        cancelScheduledAutoBackup();
        const autoBackupRepo = new SecureStoreAutoBackupRepo();
        await autoBackupRepo.saveSettings(defaultAutoBackupSettings());
        await autoBackupRepo.clearPassword();

        const fuelSettingsRepo = new SecureStoreFuelSettingsRepo();
        await fuelSettingsRepo.save(defaultFuelSettings());
        useAppStore.getState().setFuelSettings(defaultFuelSettings());
        await useAppStore.getState().setReadabilityMode(false);
        useAppStore.getState().setVehicles([]);

        await cleanupDecryptedPreviews();
        await syncNotifications();
        cancelScheduledAutoBackup();
        return { success: true };
      } catch {
        return { success: false, error: t('settings.deleteAllFailed') };
      }
    } finally {
      release();
    }
  }, [t]);

  return { exportDatabase, shareExportFile, saveExportFileToFolder, importDatabase, importFromBackupFolder, clearAllData };
}
