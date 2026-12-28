import type { TFunction } from 'i18next';

export interface ImportIssueLike {
  kind: 'image' | 'note' | 'table';
  source?: 'vehicle' | 'service' | 'cost' | 'document';
  location: string;
}

export function importIssueTranslationKey(issue: ImportIssueLike): string {
  if (issue.kind === 'note') return 'settings.importSkippedNote';
  if (issue.kind === 'table') return 'settings.importSkippedTable';
  if (issue.source === 'vehicle') return 'settings.importSkippedVehicleImage';
  if (issue.source === 'service') return 'settings.importSkippedServiceImage';
  if (issue.source === 'cost') return 'settings.importSkippedCostImage';
  return 'settings.importSkippedDocumentPage';
}

const IMPORT_COUNT_KEYS = [
  'vehicles',
  'serviceEntries',
  'fuelEntries',
  'kmUpdates',
  'costs',
  'documents',
  'serviceTypes',
  'paymentTypes',
  'images'
] as const;

export const MAX_IMPORT_ISSUE_LINES = 10;

export function formatImportSummaryLines(t: TFunction, counts: Record<string, number>, format?: 'legacy' | 'streaming'): string[] {
  const lines: string[] = [];
  if (format) {
    lines.push(`• ${format === 'legacy' ? t('settings.importFormatLegacy') : t('settings.importFormatStreaming')}`);
  }

  lines.push(
    ...IMPORT_COUNT_KEYS.filter((key) => (counts[key] ?? 0) > 0).map((key) => `• ${t(`settings.importCounts.${key}`)}: ${counts[key]}`)
  );

  if (lines.length === (format ? 1 : 0)) lines.push(`• ${t('settings.importNothing')}`);
  return lines;
}

export function formatImportIssueLines(t: TFunction, issues: ImportIssueLike[], limit = MAX_IMPORT_ISSUE_LINES): string[] {
  const lines = issues.slice(0, limit).map((issue) => `- ${t(importIssueTranslationKey(issue), { location: issue.location })}`);
  if (issues.length > limit) lines.push(`- ${t('settings.importMoreWarnings', { count: issues.length - limit })}`);
  return lines;
}
