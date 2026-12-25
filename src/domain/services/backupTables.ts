/**
 * Table-to-payload mapping for backups. Every user table is either exported
 * with a known payload key or explicitly excluded. Anything else is reported,
 * so a newly added table cannot silently disappear from backups.
 */

export const BACKUP_TABLE_PAYLOAD_KEYS: Record<string, string> = {
  vehicles: 'vehicles',
  service_types: 'serviceTypes',
  payment_types: 'paymentTypes',
  service_entries: 'serviceEntries',
  fuel_entries: 'fuelEntries',
  km_updates: 'kmUpdates',
  vehicle_costs: 'vehicleCosts',
  documents: 'documents',
  document_pages: 'documentPages'
};

/** Exported as rows but restored separately or intentionally not part of backups. */
export const BACKUP_EXCLUDED_TABLES = [
  'schema_version',
  'open_fuel_receipts',
  // Settings have never been part of backups; keeping that behavior explicit.
  'notification_settings'
];

/** Order used when restoring, so foreign keys resolve. */
export const BACKUP_PAYLOAD_KEY_ORDER = [
  'vehicles',
  'serviceTypes',
  'paymentTypes',
  'serviceEntries',
  'fuelEntries',
  'kmUpdates',
  'vehicleCosts',
  'documents',
  'documentPages'
];

export function isSystemTable(table: string): boolean {
  return table.startsWith('sqlite_') || BACKUP_EXCLUDED_TABLES.includes(table);
}

export function classifyBackupTables(tableNames: string[]): { exported: string[]; excluded: string[]; unknown: string[] } {
  const exported: string[] = [];
  const excluded: string[] = [];
  const unknown: string[] = [];

  for (const table of tableNames) {
    if (table.startsWith('sqlite_') || BACKUP_EXCLUDED_TABLES.includes(table)) excluded.push(table);
    else if (BACKUP_TABLE_PAYLOAD_KEYS[table]) exported.push(table);
    else unknown.push(table);
  }

  return { exported, excluded, unknown };
}
