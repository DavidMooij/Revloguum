import type * as SQLite from 'expo-sqlite';
import type { OdometerEntrySource, OdometerTimelineBoundary, OdometerTimelineBounds } from '../../domain/services/odometerTimeline';

type EntryTable = 'fuel_entries' | 'service_entries';
type CandidateRow = { date_ts: number };
type BoundaryRow = {
  odometer_km: number;
  date_ts: number;
  source: OdometerEntrySource;
};

function localDayBounds(timestamp: number) {
  const start = new Date(timestamp);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start: start.getTime(), end: end.getTime() };
}

export class SQLiteOdometerTimelineRepo {
  private db: SQLite.SQLiteDatabase;

  constructor(db: SQLite.SQLiteDatabase) {
    this.db = db;
  }

  async getBounds(vehicleId: string, dateTs: number, excludedEntryIds: readonly string[] = []): Promise<OdometerTimelineBounds> {
    const targetDay = localDayBounds(dateTs);
    const [previousFuel, previousService, nextFuel, nextService] = await Promise.all([
      this.getNearestDate('fuel_entries', vehicleId, targetDay.start, 'previous', excludedEntryIds),
      this.getNearestDate('service_entries', vehicleId, targetDay.start, 'previous', excludedEntryIds),
      this.getNearestDate('fuel_entries', vehicleId, targetDay.end, 'next', excludedEntryIds),
      this.getNearestDate('service_entries', vehicleId, targetDay.end, 'next', excludedEntryIds)
    ]);

    const previousTimestamp = this.nearest(previousFuel, previousService, 'previous');
    const nextTimestamp = this.nearest(nextFuel, nextService, 'next');
    const previousDay = previousTimestamp === null ? null : localDayBounds(previousTimestamp);
    const nextDay = nextTimestamp === null ? null : localDayBounds(nextTimestamp);

    const [previous, next] = await Promise.all([
      previousDay ? this.getDayBoundary(vehicleId, previousDay.start, previousDay.end, 'MAX', excludedEntryIds) : null,
      nextDay ? this.getDayBoundary(vehicleId, nextDay.start, nextDay.end, 'MIN', excludedEntryIds) : null
    ]);

    return { previous, next };
  }

  private async getNearestDate(
    table: EntryTable,
    vehicleId: string,
    boundaryTs: number,
    direction: 'previous' | 'next',
    excludedEntryIds: readonly string[]
  ): Promise<number | null> {
    const comparison = direction === 'previous' ? '<' : '>=';
    const order = direction === 'previous' ? 'DESC' : 'ASC';
    const exclusion = this.exclusionClause(excludedEntryIds);
    const row = await this.db.getFirstAsync<CandidateRow>(
      `SELECT date_ts FROM ${table}
       WHERE vehicle_id = ? AND date_ts ${comparison} ?${exclusion.sql}
       ORDER BY date_ts ${order}
       LIMIT 1;`,
      [vehicleId, boundaryTs, ...exclusion.params]
    );
    return row?.date_ts ?? null;
  }

  private async getDayBoundary(
    vehicleId: string,
    startTs: number,
    endTs: number,
    aggregate: 'MAX' | 'MIN',
    excludedEntryIds: readonly string[]
  ): Promise<OdometerTimelineBoundary | null> {
    const exclusion = this.exclusionClause(excludedEntryIds);
    const order = aggregate === 'MAX' ? 'DESC' : 'ASC';
    const row = await this.db.getFirstAsync<BoundaryRow>(
      `SELECT odometer_km, date_ts, source FROM (
         SELECT odometer_km, date_ts, 'fuel' AS source FROM fuel_entries
         WHERE vehicle_id = ? AND date_ts >= ? AND date_ts < ?${exclusion.sql}
         UNION ALL
         SELECT odometer_km, date_ts, 'service' AS source FROM service_entries
         WHERE vehicle_id = ? AND date_ts >= ? AND date_ts < ?${exclusion.sql}
       )
       ORDER BY odometer_km ${order}, date_ts ASC
       LIMIT 1;`,
      [vehicleId, startTs, endTs, ...exclusion.params, vehicleId, startTs, endTs, ...exclusion.params]
    );

    if (!row) return null;
    return {
      odometerKm: row.odometer_km,
      dateTs: row.date_ts,
      source: row.source
    };
  }

  private exclusionClause(excludedEntryIds: readonly string[]) {
    if (excludedEntryIds.length === 0) return { sql: '', params: [] as string[] };
    const placeholders = excludedEntryIds.map(() => '?').join(', ');
    return { sql: ` AND id NOT IN (${placeholders})`, params: [...excludedEntryIds] };
  }

  private nearest(first: number | null, second: number | null, direction: 'previous' | 'next') {
    if (first === null) return second;
    if (second === null) return first;
    return direction === 'previous' ? Math.max(first, second) : Math.min(first, second);
  }
}
