import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Image } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as ImageManipulator from 'expo-image-manipulator';
import { getDatabase } from '../data/db/database';
import { SQLiteVehicleRepo } from '../data/repositories/SQLiteVehicleRepo';
import { SQLiteServiceEntryRepo } from '../data/repositories/SQLiteServiceEntryRepo';
import { SQLiteFuelRepo } from '../data/repositories/SQLiteFuelRepo';
import { SQLiteVehicleCostRepo } from '../data/repositories/SQLiteVehicleCostRepo';
import { SQLitePaymentTypeRepo } from '../data/repositories/SQLitePaymentTypeRepo';
import { SQLiteDocumentRepo } from '../data/repositories/SQLiteDocumentRepo';
import { decryptImage } from '@/security/imageEncryption';
import { formatCost, formatOdometer, formatVehicleName } from '../utils/format';
import * as FileSystem from 'expo-file-system/legacy';
import { ServiceTypeLabelService } from '../domain/services/ServiceTypeLabelService';
import { PaymentTypeLabelService } from '../domain/services/PaymentTypeLabelService';

export interface PdfExportOptions {
  vehicleId: string;
  includeService: boolean;
  includeFuel: boolean;
  includeCosts: boolean;
  includeImages: boolean;
  includeVehiclePhoto: boolean;
  includeDocuments: boolean;
  includeCostValues: boolean;
  includeVehicleValues: boolean;
  includeNotes: boolean;
  dateFrom?: number;
  dateTo?: number;
}

export type PdfExportResult = { success: true; fileUri: string } | { success: false; error: string };

const PDF_IMAGE_MAX_EDGE_PX = 1800;
const PDF_IMAGE_JPEG_QUALITY = 0.75;

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function getImageDimensions(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    Image.getSize(uri, (width, height) => resolve({ width, height }), reject);
  });
}

async function renderPhotoGrid(paths: string[]): Promise<string> {
  const uniqueDataUris = new Set<string>();
  for (const imagePath of paths) {
    const dataUri = await imageToDataUri(imagePath);
    if (dataUri) uniqueDataUris.add(dataUri);
  }
  if (uniqueDataUris.size === 0) return '';
  return `<div class="photo-grid">${[...uniqueDataUris].map((dataUri) => `<img src="${dataUri}" />`).join('')}</div>`;
}

async function imageToDataUri(path: string): Promise<string | null> {
  const isEncrypted = path.endsWith('.enc');
  let uri: string | null = null;
  try {
    uri = isEncrypted ? await decryptImage(path) : path;
    const { width, height } = await getImageDimensions(uri);
    const scale = Math.min(1, PDF_IMAGE_MAX_EDGE_PX / Math.max(width, height));
    const context = ImageManipulator.ImageManipulator.manipulate(uri);

    try {
      if (scale < 1) {
        context.resize({ width: Math.round(width * scale), height: Math.round(height * scale) });
      }

      const image = await context.renderAsync();
      try {
        const result = await image.saveAsync({
          format: ImageManipulator.SaveFormat.JPEG,
          compress: PDF_IMAGE_JPEG_QUALITY,
          base64: true
        });
        try {
          if (!result.base64) return null;
          return `data:image/jpeg;base64,${result.base64}`;
        } finally {
          await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(() => {});
        }
      } finally {
        image.release();
      }
    } finally {
      context.release();
    }
  } catch {
    if (!uri) return null;
    try {
      const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
      if (!base64) return null;
      const mime = uri.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
      return `data:${mime};base64,${base64}`;
    } catch {
      return null;
    }
  } finally {
    if (isEncrypted && uri) {
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  }
}

export function usePdfExport() {
  const { t, i18n } = useTranslation();
  const generatePdf = useCallback(
    async (options: PdfExportOptions): Promise<PdfExportResult> => {
      try {
        const formatPdfDate = (ts: number) =>
          new Intl.DateTimeFormat(i18n.language, {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
          }).format(new Date(ts));

        const formatLiters = (value: number) =>
          new Intl.NumberFormat(i18n.language, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
          }).format(value);

        const db = await getDatabase();
        const vehicle = await new SQLiteVehicleRepo(db).getById(options.vehicleId);
        if (!vehicle) return { success: false, error: 'Vehicle not found' };

        const inRange = (ts: number) =>
          (options.dateFrom === undefined || ts >= options.dateFrom) && (options.dateTo === undefined || ts <= options.dateTo);

        let serviceSection = '';
        const vehiclePhotoDataUri = options.includeVehiclePhoto && vehicle.photoPath ? await imageToDataUri(vehicle.photoPath) : null;
        const vehiclePhotoHtml = vehiclePhotoDataUri ? `<img class="cover-photo" src="${vehiclePhotoDataUri}" />` : '';

        if (options.includeService) {
          const entries = await new SQLiteServiceEntryRepo(db).fetchFiltered({
            vehicleId: options.vehicleId,
            limit: 1000
          });
          const filtered = entries.filter((e) => inRange(e.dateTs));

          const groupsByKey = new Map<string, typeof filtered>();
          for (const entry of filtered) {
            const key = entry.groupId ?? entry.id;
            const group = groupsByKey.get(key) ?? [];
            group.push(entry);
            groupsByKey.set(key, group);
          }

          const rowBodies = (
            await Promise.all(
              [...groupsByKey.values()].map(async (group, groupIndex) => {
                const firstEntry = group[0];
                const altClass = groupIndex % 2 === 1 ? ' row-alt' : '';
                const rowClass = altClass ? ` class="${altClass.trim()}"` : '';

                if (group.length === 1) {
                  const entry = firstEntry;
                  const label = ServiceTypeLabelService.getLabel(
                    { name: entry.serviceTypeName, translationKey: entry.translationKey },
                    t
                  );
                  const photosHtml =
                    options.includeImages ? await renderPhotoGrid(entry.imagePaths ?? []) : '';
                  return `<tbody class="keep-together">
                    <tr${rowClass}>
                      <td class="date-cell">${formatPdfDate(entry.dateTs)}</td>
                      <td>
                        <div class="cell-title">${escapeHtml(label)}</div>
                        ${options.includeNotes && entry.notes ? `<div class="entry-notes">${escapeHtml(entry.notes)}</div>` : ''}
                        ${photosHtml}
                      </td>
                      <td class="numeric">${formatOdometer(entry.odometerKm)}</td>
                      ${options.includeCostValues ? `<td class="numeric cost-cell">${entry.cost != null ? formatCost(entry.cost) : ''}</td>` : ''}
                    </tr>
                  </tbody>`;
                }

                const serviceRows = group
                  .map(
                    (entry) => `
                    <tr class="group-sub${altClass}">
                      <td></td>
                      <td>
                        <div class="sub-title">${escapeHtml(
                          ServiceTypeLabelService.getLabel({ name: entry.serviceTypeName, translationKey: entry.translationKey }, t)
                        )}</div>
                        ${options.includeNotes && entry.notes ? `<div class="entry-notes">${escapeHtml(entry.notes)}</div>` : ''}
                      </td>
                      <td></td>
                      ${options.includeCostValues ? `<td class="numeric">${entry.cost != null ? formatCost(entry.cost) : ''}</td>` : ''}
                    </tr>`
                  )
                  .join('');
                const groupTotal = group.reduce((total, entry) => total + (entry.cost ?? 0), 0);
                const hasGroupCost = group.some((entry) => entry.cost != null);
                const groupPhotos =
                  options.includeImages
                    ? await renderPhotoGrid([...new Set(group.flatMap((entry) => entry.imagePaths ?? []))])
                    : '';
                const groupedPhotosHtml = groupPhotos
                  ? `<tr class="group-sub${altClass}">
                      <td></td>
                      <td colspan="${options.includeCostValues ? 3 : 2}">
                        <div class="group-photos-title">${escapeHtml(t('settings.pdfGroupPhotos'))}</div>
                        ${groupPhotos}
                      </td>
                    </tr>`
                  : '';

                return `<tbody class="keep-together">
                  <tr class="group-head${altClass}">
                    <td class="date-cell">${formatPdfDate(firstEntry.dateTs)}</td>
                    <td>
                      <div class="cell-title">${escapeHtml(t('settings.pdfServiceGroup'))}</div>
                      <div class="cell-meta">${escapeHtml(t('history.servicesCount', { count: group.length }))}</div>
                    </td>
                    <td class="numeric">${formatOdometer(firstEntry.odometerKm)}</td>
                    ${options.includeCostValues ? `<td class="numeric cost-cell">${hasGroupCost ? formatCost(groupTotal) : ''}</td>` : ''}
                  </tr>
                  ${serviceRows}
                  ${groupedPhotosHtml}
                </tbody>`;
              })
            )
          ).join('');

          serviceSection =
            rowBodies.length > 0
              ? `
            <h2>${escapeHtml(t('settings.pdfServiceHistory'))}</h2>
            <table class="service-table">
              <thead>
                <tr>
                  <th class="date-cell col-date">${escapeHtml(t('common.date'))}</th>
                  <th>${escapeHtml(t('entryDetail.service'))}</th>
                  <th class="numeric col-odo">${escapeHtml(t('dashboard.odometer'))}</th>
                  ${options.includeCostValues ? `<th class="numeric col-cost">${escapeHtml(t('dashboard.cost'))}</th>` : ''}
                </tr>
              </thead>
              ${rowBodies}
            </table>`
              : '';
        }

        let fuelSection = '';
        if (options.includeFuel) {
          const fuel = await new SQLiteFuelRepo(db).fetchFiltered({
            vehicleId: options.vehicleId,
            limit: 1000
          });
          const filtered = fuel.filter((f) => inRange(f.dateTs));
          const rows = filtered
            .map(
              (f) => `
              <tr>
                <td class="date-cell">${formatPdfDate(f.dateTs)}</td>
                <td class="numeric">${formatOdometer(f.odometerKm)}</td>
                <td class="numeric">${formatLiters(f.liters)} ${escapeHtml(t('settings.pdfLitersUnit'))}</td>
                ${options.includeCostValues ? `<td class="numeric cost-cell">${formatCost(f.cost)}</td>` : ''}
                ${options.includeNotes ? `<td>${escapeHtml(f.notes ?? '')}</td>` : ''}
              </tr>`
            )
            .join('');
          fuelSection =
            filtered.length > 0
              ? `
            <h2>${escapeHtml(t('settings.pdfFuelHistory'))}</h2>
            <table class="fuel-table">
              <thead>
                <tr>
                  <th class="date-cell col-date">${escapeHtml(t('common.date'))}</th>
                  <th class="numeric col-odo">${escapeHtml(t('dashboard.odometer'))}</th>
                  <th class="numeric col-liters">${escapeHtml(t('settings.pdfLiters'))}</th>
                  ${options.includeCostValues ? `<th class="numeric col-cost">${escapeHtml(t('dashboard.cost'))}</th>` : ''}
                  ${options.includeNotes ? `<th>${escapeHtml(t('settings.pdfNotes'))}</th>` : ''}
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>`
              : '';
        }

        let costsSection = '';
        if (options.includeCosts) {
          const paymentTypes = await new SQLitePaymentTypeRepo(db).getAll();
          const paymentTypeById = new Map(paymentTypes.map((pt) => [pt.id, pt]));

          const costs = await new SQLiteVehicleCostRepo(db).getAll(options.vehicleId);
          const filtered = costs.filter((c) => inRange(c.dateTs));
          const photoColSpan = 1 + (options.includeNotes ? 1 : 0) + (options.includeCostValues ? 1 : 0);
          const rowBodies = (
            await Promise.all(
              filtered.map(async (c, index) => {
                const altClass = index % 2 === 1 ? ' row-alt' : '';
                const rowClass = altClass ? ` class="${altClass.trim()}"` : '';
                const paymentType = paymentTypeById.get(c.category);
                const categoryLabel = paymentType
                  ? PaymentTypeLabelService.getLabel(paymentType, t)
                  : (() => {
                      const key = `costs.categories.${c.category}`;
                      const translated = t(key);
                      return translated === key ? c.category : translated;
                    })();
                const photosHtml =
                  options.includeImages && c.imagePaths.length > 0 ? await renderPhotoGrid(c.imagePaths) : '';
                const photoRow = photosHtml
                  ? `<tr class="photo-row${altClass}"><td></td><td colspan="${photoColSpan}">${photosHtml}</td></tr>`
                  : '';

                return `<tbody class="keep-together">
                  <tr${rowClass}>
                    <td class="date-cell">${formatPdfDate(c.dateTs)}</td>
                    <td><div class="cell-title">${escapeHtml(categoryLabel)}</div></td>
                    ${options.includeNotes ? `<td>${escapeHtml(c.notes ?? '')}</td>` : ''}
                    ${options.includeCostValues ? `<td class="numeric cost-cell">${formatCost(c.amount)}</td>` : ''}
                  </tr>
                  ${photoRow}
                </tbody>`;
              })
            )
          ).join('');

          costsSection =
            filtered.length > 0
              ? `
            <h2>${escapeHtml(t('settings.pdfOtherCosts'))}</h2>
            <table class="costs-table">
              <thead>
                <tr>
                  <th class="date-cell col-date">${escapeHtml(t('common.date'))}</th>
                  <th class="col-type">${escapeHtml(t('settings.pdfCategory'))}</th>
                  ${options.includeNotes ? `<th>${escapeHtml(t('settings.pdfNotes'))}</th>` : ''}
                  ${options.includeCostValues ? `<th class="numeric col-cost">${escapeHtml(t('settings.pdfAmount'))}</th>` : ''}
                </tr>
              </thead>
              ${rowBodies}
            </table>`
              : '';
        }

        let documentsSection = '';
        if (options.includeDocuments) {
          const documents = (await new SQLiteDocumentRepo(db).getForVehicle(options.vehicleId)).filter((document) =>
            inRange(document.dateTs)
          );
          let documentPageFailed = false;
          const rowBodies = await Promise.all(
            documents.map(async (document, index) => {
              const altClass = index % 2 === 1 ? ' row-alt' : '';
              const rowClass = altClass ? ` class="${altClass.trim()}"` : '';
              let pagesHtml = '';
              if (options.includeImages && document.pages.length > 0) {
                const dataUris: string[] = [];
                for (const page of document.pages) {
                  let dataUri: string | null;
                  try {
                    dataUri = await imageToDataUri(page.path);
                  } catch {
                    dataUri = null;
                  }
                  if (!dataUri) {
                    documentPageFailed = true;
                    return '';
                  }
                  dataUris.push(dataUri);
                }
                pagesHtml = `<div class="document-grid">${dataUris.map((dataUri) => `<img src="${dataUri}" />`).join('')}</div>`;
              }
              const ownerLabel =
                document.ownerType === 'vehicle'
                  ? t('documents.vehicleTitle')
                  : document.ownerType === 'service'
                    ? t('documents.serviceTitle')
                    : t('documents.paymentTitle');
              const photoRow = pagesHtml
                ? `<tr class="photo-row${altClass}"><td></td><td colspan="3">${pagesHtml}</td></tr>`
                : '';

              return `<tbody class="keep-together">
                <tr${rowClass}>
                  <td class="date-cell">${formatPdfDate(document.dateTs)}</td>
                  <td>
                    <div class="cell-title">${escapeHtml(document.title)}</div>
                    ${document.category ? `<div class="cell-meta">${escapeHtml(document.category)}</div>` : ''}
                    ${options.includeNotes && document.notes ? `<div class="entry-notes">${escapeHtml(document.notes)}</div>` : ''}
                  </td>
                  <td>${escapeHtml(ownerLabel)}</td>
                  <td class="numeric">${document.pages.length}</td>
                </tr>
                ${photoRow}
              </tbody>`;
            })
          );
          if (documentPageFailed) {
            return { success: false, error: t('settings.pdfDocumentPageFailed') };
          }
          const documentRows = rowBodies.join('');
          documentsSection =
            documents.length > 0
              ? `
            <h2>${escapeHtml(t('documents.pdfTitle'))}</h2>
            <table class="documents-table">
              <thead>
                <tr>
                  <th class="date-cell col-date">${escapeHtml(t('common.date'))}</th>
                  <th>${escapeHtml(t('documents.name'))}</th>
                  <th class="col-owner">${escapeHtml(t('settings.pdfDocumentOwner'))}</th>
                  <th class="numeric col-pages">${escapeHtml(t('settings.pdfDocumentPages'))}</th>
                </tr>
              </thead>
              ${documentRows}
            </table>`
              : '';
        }

        const includeVehicleValues = options.includeCosts && options.includeCostValues && options.includeVehicleValues;
        const coverStat = (label: string, value: string) =>
          `<div class="cover-card"><div class="cover-stat-label">${escapeHtml(label)}</div><div class="cover-stat-value">${value}</div></div>`;
        const coverMetaCells = [
          `<td>${coverStat(t('dashboard.odometer'), formatOdometer(vehicle.currentOdometer))}</td>`,
          includeVehicleValues && vehicle.purchasePrice != null
            ? `<td>${coverStat(t('settings.pdfPurchasePrice'), formatCost(vehicle.purchasePrice))}</td>`
            : '',
          includeVehicleValues && vehicle.residualValue != null
            ? `<td>${coverStat(t('settings.pdfResidualValue'), formatCost(vehicle.residualValue))}</td>`
            : ''
        ]
          .filter(Boolean)
          .join('');
        const coverMetaHtml = `<table class="cover-meta"><tr>${coverMetaCells}</tr></table>`;

        const html = `
          <html>
            <head>
              <meta charset="utf-8" />
              <style>
@page { size: A4; margin: 30px 32px 38px 32px; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body {
  font-family: -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif;
  color: #18181B;
  margin: 0;
  padding: 0;
  font-size: 10.5px;
  line-height: 1.4;
  background: #ffffff;
}
.cover { margin-bottom: 22px; }
.cover-main {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 18px;
}
.cover-copy { flex: 1; min-width: 0; }
.cover-photo {
  width: 150px;
  height: 112px;
  object-fit: cover;
  border-radius: 8px;
}
.cover-card {
  min-height: 54px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #F4F4F6;
  text-align: center;
}
.cover-eyebrow {
  font-size: 9px;
  letter-spacing: 1.6px;
  text-transform: uppercase;
  color: #52525B;
  font-weight: 700;
  margin-bottom: 6px;
}
.cover-title {
  font-size: 26px;
  font-weight: 800;
  letter-spacing: -0.4px;
  line-height: 1.12;
  margin: 0 0 4px 0;
  color: #111114;
}
.cover-sub {
  font-size: 10.5px;
  color: #71717A;
}
table.cover-meta {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  margin-top: 16px;
}
table.cover-meta td {
  padding: 0 4px;
  vertical-align: top;
  background: transparent !important;
  font-size: 10.5px;
  color: #18181B;
}
table.cover-meta td:first-child { padding-left: 0; }
table.cover-meta td:last-child { padding-right: 0; }
.cover-stat-label {
  font-size: 8px;
  text-transform: uppercase;
  letter-spacing: 0.7px;
  color: #8A8A95;
  font-weight: 700;
  margin-bottom: 2px;
}
.cover-stat-value {
  font-size: 12px;
  font-weight: 700;
  color: #18181B;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
h2 {
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 1px;
  text-transform: uppercase;
  color: #3F3F46;
  margin: 24px 0 4px 0;
  padding: 0;
  page-break-after: avoid;
}
h2:first-of-type { margin-top: 0; }
table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  margin-top: 0;
}
thead { display: table-header-group; }
tr { page-break-inside: avoid; }
th {
  text-align: left;
  padding: 7px 8px;
  font-size: 8px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: #71717A;
  background: #ECECEF;
  white-space: nowrap;
}
td {
  padding: 8px;
  font-size: 10px;
  vertical-align: top;
  color: #27272A;
  word-wrap: break-word;
}
tbody tr:nth-child(odd) td { background: #FFFFFF; }
tbody tr:nth-child(even) td { background: #F4F4F6; }
tbody.keep-together {
  page-break-inside: avoid;
  break-inside: avoid;
}
.service-table tbody tr td,
.costs-table tbody tr td,
.documents-table tbody tr td { background: #FFFFFF; }
.service-table tbody tr.row-alt td,
.costs-table tbody tr.row-alt td,
.documents-table tbody tr.row-alt td { background: #F4F4F6; }
th.numeric, td.numeric {
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  color: #18181B;
  font-weight: 600;
}
th.date-cell, td.date-cell { white-space: nowrap; }
.cost-cell { font-weight: 800; color: #111114; }
.col-date { width: 18%; }
.col-odo { width: 16%; }
.col-liters { width: 14%; }
.col-cost { width: 17%; }
.col-type { width: 24%; }
.col-owner { width: 18%; }
.col-pages { width: 8%; }
.service-table .col-date { width: 16%; }
.service-table .col-odo { width: 16%; }
.service-table .col-cost { width: 17%; }
.service-table td.date-cell { font-weight: 700; color: #18181B; }
.service-table tbody tr:not(.group-sub) td { border-top: 1px solid #18181B; }
.fuel-table .col-date { width: 14%; }
.fuel-table .col-odo { width: 14%; }
.fuel-table .col-liters { width: 12%; }
.fuel-table .col-cost { width: 15%; }
.costs-table .col-date { width: 16%; }
.costs-table .col-type { width: 22%; }
.costs-table .col-cost { width: 16%; }
.documents-table .col-date { width: 16%; }
.documents-table .col-owner { width: 19%; }
.documents-table .col-pages { width: 8%; }
.cell-title {
  font-size: 11px;
  font-weight: 700;
  color: #18181B;
}
.cell-meta {
  font-size: 8.5px;
  color: #8A8A95;
  margin-top: 1px;
}
.sub-title {
  padding-left: 0;
  font-size: 10.5px;
  font-weight: 600;
  color: #3F3F46;
}
.entry-notes {
  font-size: 9.5px;
  color: #52525B;
  margin-top: 3px;
  line-height: 1.45;
}
tr.group-head td {
  font-weight: 700;
  padding-top: 9px;
  padding-bottom: 9px;
}
tr.group-head .cell-title { color: #18181B; }
tr.group-sub td {
  padding-top: 6px;
  padding-bottom: 6px;
}
tr.group-sub .sub-title { color: #52525B; }
tr.group-sub td.numeric {
  color: #71717A;
  font-weight: 500;
}
tr.photo-row td {
  padding-top: 2px;
  padding-bottom: 10px;
}
.group-photos-title {
  margin-bottom: 5px;
  color: #8A8A95;
  font-size: 8px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.6px;
}
.photo-grid {
  margin-top: 6px;
  font-size: 0;
  line-height: 0;
}
.photo-grid img {
  display: inline-block;
  width: auto;
  height: auto;
  max-width: 100%;
  max-height: 160px;
  margin: 0 4px 4px 0;
  object-fit: contain;
  vertical-align: top;
  border-radius: 4px;
}
.document-grid {
  margin-top: 6px;
  font-size: 0;
  line-height: 0;
}
.document-grid img {
  display: inline-block;
  width: auto;
  height: auto;
  max-width: 100%;
  max-height: 240px;
  margin: 0 4px 4px 0;
  object-fit: contain;
  vertical-align: top;
  border-radius: 4px;
}
</style>
            </head>
            <body>
              <div class="cover">
                <div class="cover-main">
                  <div class="cover-copy">
                    <div class="cover-eyebrow">${escapeHtml(t('settings.pdfVehicleReport'))}</div>
                    <div class="cover-title">${escapeHtml(formatVehicleName(vehicle.make, vehicle.model, vehicle.nickname))}</div>
                    <div class="cover-sub">${vehicle.year ? `${vehicle.year} · ` : ''}${escapeHtml(t('settings.pdfGeneratedOn', { date: formatPdfDate(Date.now()) }))}</div>
                  </div>
                  ${vehiclePhotoHtml}
                </div>
                ${coverMetaHtml}
              </div>

              ${serviceSection}
              ${fuelSection}
              ${costsSection}
              ${documentsSection}
            </body>
          </html>`;

        const { uri } = await Print.printToFileAsync({ html, base64: false });

        const dateForFilename = new Intl.DateTimeFormat('sv-SE', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit'
        })
          .format(new Date())
          .replace(/-/g, '');
        const filename = `revloguum-export-${dateForFilename}.pdf`;
        const finalUri = FileSystem.cacheDirectory + filename;
        await FileSystem.copyAsync({ from: uri, to: finalUri });

        return { success: true, fileUri: finalUri };
      } catch {
        return { success: false, error: t('settings.pdfExportFailed') };
      }
    },
    [i18n.language, t]
  );

  const shareGeneratedPdf = useCallback(
    async (fileUri: string) => {
      const available = await Sharing.isAvailableAsync();
      if (!available) return { success: false, error: 'Sharing not available' };
      await Sharing.shareAsync(fileUri, {
        mimeType: 'application/pdf',
        dialogTitle: t('settings.pdfSaveDialogTitle'),
        UTI: 'com.adobe.pdf'
      });
      return { success: true };
    },
    [t]
  );

  return { generatePdf, shareGeneratedPdf };
}
