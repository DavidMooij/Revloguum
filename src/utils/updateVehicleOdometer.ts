import type * as SQLite from 'expo-sqlite';
import { computeCurrentOdometer, type OdometerSources } from '../domain/services/currentOdometer';

interface OdometerSourceRow {
  base_odometer: number | null;
  fuel_km: number | null;
  service_km: number | null;
  km_update_km: number | null;
}

export interface OdometerSourceOptions {
  /** Ignore one manual km update, e.g. when validating an edit of that entry. */
  excludeKmUpdateId?: string;
}

/**
 * Reads every authoritative odometer source of a vehicle in one query.
 * The current stand itself is derived from these values by
 * `computeCurrentOdometer` - the single derivation used app-wide.
 */
export async function readOdometerSources(
  db: SQLite.SQLiteDatabase,
  vehicleId: string,
  options?: OdometerSourceOptions
): Promise<OdometerSources> {
  const excludedId = options?.excludeKmUpdateId;
  const row = await db.getFirstAsync<OdometerSourceRow>(
    `SELECT
       (SELECT base_odometer FROM vehicles WHERE id = ?) AS base_odometer,
       (SELECT MAX(odometer_km) FROM fuel_entries WHERE vehicle_id = ?) AS fuel_km,
       (SELECT MAX(odometer_km) FROM service_entries WHERE vehicle_id = ?) AS service_km,
       (SELECT MAX(odometer_km) FROM km_updates WHERE vehicle_id = ?${excludedId ? ' AND id != ?' : ''}) AS km_update_km;`,
    excludedId ? [vehicleId, vehicleId, vehicleId, vehicleId, excludedId] : [vehicleId, vehicleId, vehicleId, vehicleId]
  );

  return {
    baseOdometer: row?.base_odometer ?? 0,
    fuelEntriesKm: row?.fuel_km ?? null,
    serviceEntriesKm: row?.service_km ?? null,
    kmUpdatesKm: row?.km_update_km ?? null
  };
}

/**
 * Date of the most recent odometer-bearing entry of a vehicle.
 * Used to hint that km-based values may be stale. Returns null when the
 * vehicle has no fuel, service or km update entries yet.
 */
export async function readLatestOdometerUpdateTs(db: SQLite.SQLiteDatabase, vehicleId: string): Promise<number | null> {
  const row = await db.getFirstAsync<{ ts: number | null }>(
    `SELECT MAX(ts) AS ts FROM (
       SELECT MAX(date_ts) AS ts FROM fuel_entries WHERE vehicle_id = ?
       UNION ALL
       SELECT MAX(date_ts) AS ts FROM service_entries WHERE vehicle_id = ?
       UNION ALL
       SELECT MAX(date_ts) AS ts FROM km_updates WHERE vehicle_id = ?
     );`,
    [vehicleId, vehicleId, vehicleId]
  );
  return row?.ts ?? null;
}

/** Current stand derived from all sources, optionally ignoring one km update. */
export async function readCurrentOdometer(db: SQLite.SQLiteDatabase, vehicleId: string, options?: OdometerSourceOptions): Promise<number> {
  return computeCurrentOdometer(await readOdometerSources(db, vehicleId, options));
}

/**
 * Recalculates `vehicles.current_odometer` from all authoritative sources.
 * Returns the recalculated stand.
 */
export async function recalculateVehicleOdometer(db: SQLite.SQLiteDatabase, vehicleId: string): Promise<number> {
  const currentOdometer = await readCurrentOdometer(db, vehicleId);
  await db.runAsync(
    `UPDATE vehicles
     SET current_odometer = ?,
         updated_at = ?
     WHERE id = ?;`,
    [currentOdometer, Date.now(), vehicleId]
  );
  return currentOdometer;
}
