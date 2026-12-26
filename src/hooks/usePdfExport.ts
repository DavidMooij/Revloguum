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
import { SQLiteKmUpdateRepo } from '../data/repositories/SQLiteKmUpdateRepo';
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
  includeKmUpdates: boolean;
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
    return null;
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
        let serviceCount = 0;
        const vehiclePhotoDataUri = options.includeVehiclePhoto && vehicle.photoPath ? await imageToDataUri(vehicle.photoPath) : null;
        const vehiclePhotoHtml = vehiclePhotoDataUri ? `<img class="cover-photo" src="${vehiclePhotoDataUri}" />` : '';
        const vehicleValuesHtml =
          options.includeCosts &&
          options.includeCostValues &&
          options.includeVehicleValues &&
          (vehicle.purchasePrice != null || vehicle.residualValue != null)
            ? `<div class="vehicle-values">
                ${vehicle.purchasePrice != null ? `<div class="vehicle-value"><div class="vehicle-value-label">${escapeHtml(t('settings.pdfPurchasePrice'))}</div><div class="vehicle-value-amount">${formatCost(vehicle.purchasePrice)}</div></div>` : ''}
                ${vehicle.residualValue != null ? `<div class="vehicle-value"><div class="vehicle-value-label">${escapeHtml(t('settings.pdfResidualValue'))}</div><div class="vehicle-value-amount">${formatCost(vehicle.residualValue)}</div></div>` : ''}
              </div>`
            : '';

        if (options.includeService) {
          const entries = await new SQLiteServiceEntryRepo(db).fetchFiltered({
            vehicleId: options.vehicleId,
            limit: 1000
          });
          const filtered = entries.filter((e) => inRange(e.dateTs));
          serviceCount = filtered.length;

          const groupsByKey = new Map<string, typeof filtered>();
          for (const entry of filtered) {
            const key = entry.groupId ?? entry.id;
            const group = groupsByKey.get(key) ?? [];
            group.push(entry);
            groupsByKey.set(key, group);
          }

          const blocks = await Promise.all(
            [...groupsByKey.values()].map(async (group) => {
              const firstEntry = group[0];
              const imagePaths = [...new Set(group.flatMap((entry) => entry.imagePaths ?? []))];
              let photosHtml = '';
              if (options.includeImages && imagePaths.length > 0) {
                const uniqueDataUris = new Set<string>();
                for (const imagePath of imagePaths) {
                  const dataUri = await imageToDataUri(imagePath);
                  if (dataUri) uniqueDataUris.add(dataUri);
                }
                photosHtml = `<div class="photo-grid">${[...uniqueDataUris].map((dataUri) => `<img src="${dataUri}" />`).join('')}</div>`;
              }

              if (group.length === 1) {
                const entry = firstEntry;
                return `
                  <div class="entry-block">
                    <div class="entry-header">
                      <span class="entry-title">${escapeHtml(ServiceTypeLabelService.getLabel({ name: entry.serviceTypeName, translationKey: entry.translationKey }, t))}</span>
                      ${options.includeCostValues && entry.cost != null ? `<span class="entry-cost">${formatCost(entry.cost)}</span>` : ''}
                    </div>
                    <div class="entry-meta">${formatPdfDate(entry.dateTs)} · ${formatOdometer(entry.odometerKm)}</div>
                    ${options.includeNotes && entry.notes ? `<div class="entry-notes">${escapeHtml(entry.notes)}</div>` : ''}
                    ${photosHtml}
                  </div>`;
              }

              const serviceItems = group
                .map((entry) => {
                  const label = ServiceTypeLabelService.getLabel({ name: entry.serviceTypeName, translationKey: entry.translationKey }, t);
                  return `
                    <div class="group-service">
                      <div class="entry-header">
                        <span class="entry-title">${escapeHtml(label)}</span>
                        ${options.includeCostValues && entry.cost != null ? `<span class="entry-cost">${formatCost(entry.cost)}</span>` : ''}
                      </div>
                      ${options.includeNotes && entry.notes ? `<div class="entry-notes">${escapeHtml(entry.notes)}</div>` : ''}
                    </div>`;
                })
                .join('');
              const groupTotal = group.reduce((total, entry) => total + (entry.cost ?? 0), 0);
              const hasGroupCost = group.some((entry) => entry.cost != null);
              const groupedPhotosHtml = photosHtml
                ? `<div class="group-photos"><div class="group-photos-title">${escapeHtml(t('settings.pdfGroupPhotos'))}</div>${photosHtml}</div>`
                : '';

              return `
                <div class="entry-block">
                  <div class="service-group-header">
                    <span class="service-group-title">${escapeHtml(t('settings.pdfServiceGroup'))}</span>
                    ${options.includeCostValues && hasGroupCost ? `<span class="service-group-total"><span>${escapeHtml(t('settings.pdfGroupTotal'))}</span><strong>${formatCost(groupTotal)}</strong></span>` : ''}
                  </div>
                  <div class="entry-meta">${formatPdfDate(firstEntry.dateTs)} · ${formatOdometer(firstEntry.odometerKm)}</div>
                  <div class="group-service-list">${serviceItems}</div>
                  ${groupedPhotosHtml}
                </div>`;
            })
          );

          serviceSection = `
            <h2>${escapeHtml(t('settings.pdfServiceHistory'))}</h2>
            ${blocks.join('')}`;
        }

        let fuelSection = '';
        let fuelCount = 0;
        if (options.includeFuel) {
          const fuel = await new SQLiteFuelRepo(db).fetchFiltered({
            vehicleId: options.vehicleId,
            limit: 1000
          });
          const filtered = fuel.filter((f) => inRange(f.dateTs));
          fuelCount = filtered.length;
          const rows = filtered
            .map(
              (f) => `
              <tr>
                <td>${formatPdfDate(f.dateTs)}</td>
                <td>${formatOdometer(f.odometerKm)}</td>
                <td>${formatLiters(f.liters)} ${escapeHtml(t('settings.pdfLitersUnit'))}</td>
                ${options.includeCostValues ? `<td class="cost-cell">${formatCost(f.cost)}</td>` : ''}
                ${options.includeNotes ? `<td>${escapeHtml(f.notes ?? '')}</td>` : ''}
              </tr>`
            )
            .join('');
          fuelSection = `
            <h2>${escapeHtml(t('settings.pdfFuelHistory'))}</h2>
            <table>
              <thead>
                <tr>
                  <th>${escapeHtml(t('common.date'))}</th><th>${escapeHtml(t('dashboard.odometer'))}</th><th>${escapeHtml(t('settings.pdfLiters'))}</th>
                  ${options.includeCostValues ? `<th>${escapeHtml(t('dashboard.cost'))}</th>` : ''}
                  ${options.includeNotes ? `<th>${escapeHtml(t('settings.pdfNotes'))}</th>` : ''}
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>`;
        }

        let kmUpdatesSection = '';
        if (options.includeKmUpdates) {
          const kmUpdates = await new SQLiteKmUpdateRepo(db).fetchForVehicle(options.vehicleId);
          const filtered = kmUpdates.filter((u) => inRange(u.dateTs));
          const rows = filtered
            .map(
              (u) => `
              <tr>
                <td>${formatPdfDate(u.dateTs)}</td>
                <td>${formatOdometer(u.odometerKm)}</td>
                ${options.includeNotes ? `<td>${escapeHtml(u.notes ?? '')}</td>` : ''}
              </tr>`
            )
            .join('');
          kmUpdatesSection = `
            <h2>${escapeHtml(t('settings.pdfKmUpdates'))}</h2>
            <table>
              <thead>
                <tr>
                  <th>${escapeHtml(t('common.date'))}</th><th>${escapeHtml(t('dashboard.odometer'))}</th>
                  ${options.includeNotes ? `<th>${escapeHtml(t('settings.pdfNotes'))}</th>` : ''}
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>`;
        }

        let costsSection = '';
        if (options.includeCosts) {
          const paymentTypes = await new SQLitePaymentTypeRepo(db).getAll();
          const paymentTypeById = new Map(paymentTypes.map((pt) => [pt.id, pt]));

          const costs = await new SQLiteVehicleCostRepo(db).getAll(options.vehicleId);
          const filtered = costs.filter((c) => inRange(c.dateTs));
          const blocks = await Promise.all(
            filtered.map(async (c) => {
              const paymentType = paymentTypeById.get(c.category);
              const categoryLabel = paymentType
                ? PaymentTypeLabelService.getLabel(paymentType, t)
                : (() => {
                    const key = `costs.categories.${c.category}`;
                    const translated = t(key);
                    return translated === key ? c.category : translated;
                  })();

              const photosHtml =
                options.includeImages && c.imagePaths.length > 0
                  ? `<div class="photo-grid">${(await Promise.all(c.imagePaths.map(imageToDataUri)))
                      .filter(Boolean)
                      .map((dataUri) => `<img src="${dataUri}" />`)
                      .join('')}</div>`
                  : '';

              return `
                <div class="entry-block">
                  <div class="entry-header">
                    <span class="entry-title">${escapeHtml(categoryLabel)}</span>
                    ${options.includeCostValues ? `<span class="entry-cost">${formatCost(c.amount)}</span>` : ''}
                  </div>
                  <div class="entry-meta">${formatPdfDate(c.dateTs)}</div>
                  ${options.includeNotes && c.notes ? `<div class="entry-notes">${escapeHtml(c.notes)}</div>` : ''}
                  ${photosHtml}
                </div>`;
            })
          );
          costsSection = `
            <h2>${escapeHtml(t('settings.pdfOtherCosts'))}</h2>
            ${blocks.join('')}`;
        }

        let documentsSection = '';
        if (options.includeDocuments) {
          const documents = (await new SQLiteDocumentRepo(db).getForVehicle(options.vehicleId)).filter((document) =>
            inRange(document.dateTs)
          );
          const blocks: string[] = [];
          for (const document of documents) {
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
                if (!dataUri) return { success: false, error: t('settings.pdfDocumentPageFailed') };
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
            blocks.push(`
                <div class="entry-block">
                  <div class="entry-header">
                    <span class="entry-title">${escapeHtml(document.title)}</span>
                    <span class="document-owner">${escapeHtml(ownerLabel)}</span>
                  </div>
                  <div class="entry-meta">${formatPdfDate(document.dateTs)}${document.category ? ` · ${escapeHtml(document.category)}` : ''}</div>
                  ${options.includeNotes && document.notes ? `<div class="entry-notes">${escapeHtml(document.notes)}</div>` : ''}
                  ${pagesHtml}
                </div>`);
          }
          documentsSection = `
            <h2>${escapeHtml(t('documents.pdfTitle'))}</h2>
            ${blocks.length > 0 ? blocks.join('') : `<div class="empty-text">${escapeHtml(t('documents.empty'))}</div>`}`;
        }

        const html = `
          <html>
            <head>
              <meta charset="utf-8" />
              <style>
                @page { margin: 30px 34px 46px 34px; }
                * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                body {
                  font-family: -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif;
                  color: #18181B;
                  margin: 0;
                  padding: 0 0 40px 0;
                  font-size: 12px;
                  background: #ffffff;
                } 
                .cover {
                  border: 1px solid #E4DAFB;
                  border-radius: 14px;
                  padding: 32px 34px;
                  margin-bottom: 26px;
                }
                .cover-main {
                  display: flex;
                  justify-content: space-between;
                  align-items: flex-start;
                  gap: 18px;
                  margin-bottom: 18px;
                }
                .cover-copy { flex: 1; min-width: 0; }
                .cover-photo {
                  width: 120px;
                  height: 90px;
                  object-fit: cover;
                  border: 1px solid #ECECEF;
                  border-radius: 8px;
                }
                .cover-eyebrow {
                  font-size: 10px;
                  letter-spacing: 2px;
                  text-transform: uppercase;
                  color: #8B5CF6;
                  font-weight: 700;
                  margin-bottom: 10px;
                }
                .cover-title {
                  font-size: 28px;
                  font-weight: 800;
                  letter-spacing: -0.5px;
                  margin: 0 0 6px 0;
                  color: #18181B;
                }
                .cover-sub {
                  font-size: 12.5px;
                  color: #71717A;
                  margin-bottom: 22px;
                }
                .cover-stats {
                  display: flex;
                  gap: 12px;
                }
                .cover-stat {
                  border: 1px solid #EDE7FB;
                  border-radius: 10px;
                  padding: 10px 16px;
                  flex: 1;
                }
                .cover-stat-label {
                  font-size: 9px;
                  text-transform: uppercase;
                  letter-spacing: 0.6px;
                  color: #A1A1AA;
                  margin-bottom: 3px;
                }
                .cover-stat-value {
                  font-size: 15px;
                  font-weight: 700;
                  color: #18181B;
                }
                .vehicle-values {
                  display: flex;
                  flex-wrap: wrap;
                  gap: 18px;
                  margin-top: 14px;
                  padding-top: 12px;
                  border-top: 1px solid #EDE7FB;
                }
                .vehicle-value { flex: 1; min-width: 140px; }
                .vehicle-value-label {
                  color: #71717A;
                  font-size: 9px;
                  font-weight: 700;
                  text-transform: uppercase;
                  margin-bottom: 3px;
                }
                .vehicle-value-amount { color: #18181B; font-size: 13px; font-weight: 700; }
                h2 {
                  font-size: 13.5px;
                  font-weight: 700;
                  color: #18181B;
                  margin: 30px 0 2px 0;
                  padding-bottom: 8px;
                  border-bottom: 2px solid #8B5CF6;
                }
                h2:first-of-type { margin-top: 0; }
                table {
                  width: 100%;
                  border-collapse: collapse;
                  margin-top: 10px;
                }
                th {
                  text-align: left;
                  padding: 8px 10px;
                  font-size: 9px;
                  font-weight: 700;
                  text-transform: uppercase;
                  letter-spacing: 0.5px;
                  color: #71717A;
                  border-bottom: 1px solid #E4E4E7;
                }
                td {
                  padding: 9px 10px;
                  font-size: 11px;
                  border-bottom: 1px solid #F1F1F3;
                  vertical-align: top;
                  color: #27272A;
                }
                .cost-cell { font-weight: 700; color: #8B5CF6; }
                .entry-block {
                  border: 1px solid #ECECEF;
                  border-radius: 10px;
                  padding: 14px 16px;
                  margin-top: 10px;
                  page-break-inside: avoid;
                }
                .entry-header {
                  display: flex;
                  justify-content: space-between;
                  align-items: baseline;
                  margin-bottom: 6px;
                }
                .service-group-header {
                  display: flex;
                  justify-content: space-between;
                  align-items: flex-start;
                  gap: 12px;
                  margin-bottom: 14px;
                  padding-bottom: 10px;
                  border-bottom: 1px solid #E4E4E7;
                }
                .service-group-title {
                  font-size: 15px;
                  font-weight: 700;
                  color: #18181B;
                }
                .service-group-total {
                  display: flex;
                  flex-direction: column;
                  align-items: flex-end;
                  gap: 2px;
                  color: #71717A;
                  font-size: 9px;
                  text-align: right;
                }
                .service-group-total strong {
                  color: #8B5CF6;
                  font-size: 13px;
                }
                .group-service-list {
                  margin: 12px 0 0 4px;
                  padding-left: 14px;
                  border-left: 2px solid #D4D4D8;
                }
                .group-service + .group-service {
                  border-top: 1px solid #F1F1F3;
                  padding-top: 8px;
                  margin-top: 8px;
                }
                .group-photos {
                  margin-top: 14px;
                  padding-top: 10px;
                  border-top: 1px solid #E4E4E7;
                }
                .group-photos-title {
                  margin-bottom: 8px;
                  color: #71717A;
                  font-size: 9px;
                  font-weight: 700;
                  text-transform: uppercase;
                }
                .entry-title { font-size: 15px; font-weight: 700; color: #18181B; }
                .entry-meta { font-size: 12px; font-weight: 600; color: #52525B; }
                .entry-cost { font-size: 12px; font-weight: 700; color: #8B5CF6; }
                .entry-notes { font-size: 11px; color: #52525B; margin-top: 4px; line-height: 1.5; }
                .photo-grid {
                  margin-top: 10px;
                  font-size: 0;
                }
                .photo-grid img {
                  display: inline-block;
                  width: 160px;
                  height: 120px;
                  object-fit: cover;
                  border-radius: 8px;
                  border: 1px solid #ECECEF;
                  margin: 0 8px 8px 0;
                }
                .document-owner { font-size: 10px; color: #71717A; }
                .document-grid { margin-top: 10px; font-size: 0; }
                .document-grid img {
                  display: inline-block;
                  width: 160px;
                  height: 210px;
                  object-fit: contain;
                  border: 1px solid #ECECEF;
                  margin: 0 8px 8px 0;
                }
                .empty-text { margin-top: 10px; color: #71717A; }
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
                <div class="cover-stats">
                  <div class="cover-stat">
                    <div class="cover-stat-label">${escapeHtml(t('dashboard.odometer'))}</div>
                    <div class="cover-stat-value">${formatOdometer(vehicle.currentOdometer)}</div>
                  </div>
                  ${
                    options.includeService
                      ? `<div class="cover-stat"><div class="cover-stat-label">${escapeHtml(t('settings.pdfServiceEntries'))}</div><div class="cover-stat-value">${serviceCount}</div></div>`
                      : ''
                  }
                  ${
                    options.includeFuel
                      ? `<div class="cover-stat"><div class="cover-stat-label">${escapeHtml(t('settings.pdfFuelEntries'))}</div><div class="cover-stat-value">${fuelCount}</div></div>`
                      : ''
                  }
                </div>
                ${vehicleValuesHtml}
              </div>

              ${serviceSection}
              ${fuelSection}
              ${kmUpdatesSection}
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
