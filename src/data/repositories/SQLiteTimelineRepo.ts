import type * as SQLite from 'expo-sqlite';
import type { TimelineCursor, TimelineFilter, TimelineItem, TimelineItemType, TimelinePage } from '../../domain/entities/TimelineItem';

interface TimelineRow {
  type: string;
  id: string;
  date_ts: number;
  odometer_km: number | null;
  notes: string | null;
  amount: number | null;
  liters: number | null;
  category: string | null;
  service_type_name: string | null;
  service_type_translation_key: string | null;
  service_type_icon: string | null;
  group_id: string | null;
}

function toTimelineType(value: string): TimelineItemType {
  return value === 'fuel' || value === 'service' || value === 'cost' ? value : 'km';
}

/** Date text for the timeline search in common local and ISO notations. */
function searchDate(expression: string): string {
  return `strftime('%d.%m.%Y', ${expression} / 1000, 'unixepoch', 'localtime') || ' ' || strftime('%Y-%m-%d', ${expression} / 1000, 'unixepoch', 'localtime')`;
}

function rowToItem(row: TimelineRow): TimelineItem {
  const type = toTimelineType(row.type);
  return {
    key: `${type}:${row.id}`,
    type,
    id: row.id,
    dateTs: row.date_ts,
    odometerKm: row.odometer_km,
    notes: row.notes,
    amount: row.amount,
    liters: row.liters,
    category: row.category,
    serviceTypeName: row.service_type_name,
    serviceTypeTranslationKey: row.service_type_translation_key,
    serviceTypeIcon: row.service_type_icon,
    groupId: row.group_id
  };
}

/**
 * Merged read model over fuel entries, service entries, booked vehicle costs
 * and manual km updates. No own table, no duplicated data.
 */
export class SQLiteTimelineRepo {
  private db: SQLite.SQLiteDatabase;

  constructor(db: SQLite.SQLiteDatabase) {
    this.db = db;
  }

  /** Number of merged timeline entries for a vehicle. */
  async countForVehicle(vehicleId: string): Promise<number> {
    const row = await this.db.getFirstAsync<{ cnt: number }>(
      `SELECT
         (SELECT COUNT(*) FROM fuel_entries WHERE vehicle_id = ?) +
         (SELECT COUNT(*) FROM service_entries WHERE vehicle_id = ? AND group_id IS NULL) +
         (SELECT COUNT(DISTINCT group_id) FROM service_entries WHERE vehicle_id = ? AND group_id IS NOT NULL) +
         (SELECT COUNT(*) FROM vehicle_costs WHERE vehicle_id = ? AND COALESCE(kind, 'history') = 'history') +
         (SELECT COUNT(*) FROM km_updates WHERE vehicle_id = ?) AS cnt;`,
      [vehicleId, vehicleId, vehicleId, vehicleId, vehicleId]
    );
    return row?.cnt ?? 0;
  }

  async fetchPage(filter: TimelineFilter & { cursor?: TimelineCursor | null; limit: number }): Promise<TimelinePage> {
    const conditions: string[] = [];
    const params: SQLite.SQLiteBindValue[] = [filter.vehicleId, filter.vehicleId, filter.vehicleId, filter.vehicleId, filter.vehicleId];

    if (filter.types && filter.types.length > 0) {
      const placeholders = filter.types.map(() => '?').join(', ');
      conditions.push(`type IN (${placeholders})`);
      params.push(...filter.types);
    }

    if (filter.includeWithoutKm === false) {
      conditions.push('odometer_km IS NOT NULL');
    }

    if (filter.dateFrom !== undefined) {
      conditions.push('date_ts >= ?');
      params.push(filter.dateFrom);
    }

    if (filter.dateTo !== undefined) {
      conditions.push('date_ts <= ?');
      params.push(filter.dateTo);
    }

    if (filter.searchText?.trim()) {
      const search = filter.searchText.trim();
      const compact = search.replace(/['’\s]/g, '');
      if (compact !== search) {
        conditions.push('(search_text LIKE ? OR search_text LIKE ?)');
        params.push(`%${search}%`, `%${compact}%`);
      } else {
        conditions.push('search_text LIKE ?');
        params.push(`%${search}%`);
      }
    }

    if (filter.cursor) {
      const cursorKm = filter.cursor.odometerKm ?? -1;
      conditions.push(`(
        date_ts < ?
        OR (date_ts = ? AND COALESCE(odometer_km, -1) < ?)
        OR (date_ts = ? AND COALESCE(odometer_km, -1) = ? AND id < ?)
      )`);
      params.push(filter.cursor.dateTs, filter.cursor.dateTs, cursorKm, filter.cursor.dateTs, cursorKm, filter.cursor.id);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = await this.db.getAllAsync<TimelineRow>(
      `WITH timeline AS (
         SELECT
           'fuel' AS type,
           id,
           date_ts,
           odometer_km,
           notes,
           cost AS amount,
           liters,
           NULL AS category,
           NULL AS service_type_name,
           NULL AS service_type_translation_key,
           NULL AS service_type_icon,
           NULL AS group_id,
           COALESCE(notes, '') || ' ' || CAST(liters AS TEXT) || ' ' || CAST(cost AS TEXT) || ' ' || CAST(odometer_km AS TEXT) || ' ' || ${searchDate('date_ts')} AS search_text
         FROM fuel_entries
         WHERE vehicle_id = ?

         UNION ALL

         SELECT
           'service',
           MIN(e.id),
           MAX(e.date_ts),
           MAX(e.odometer_km),
           NULL,
           SUM(e.cost),
           NULL,
           NULL,
           GROUP_CONCAT(st.name, char(31)),
           GROUP_CONCAT(COALESCE(st.translation_key, ''), char(31)),
           'layer-group',
           e.group_id,
           GROUP_CONCAT(st.name || ' ' || COALESCE(e.notes, '') || ' ' || CAST(COALESCE(e.cost, 0) AS TEXT), ' ') || ' ' || CAST(MAX(e.odometer_km) AS TEXT) || ' ' || ${searchDate('MAX(e.date_ts)')}
         FROM service_entries e
         JOIN service_types st ON st.id = e.service_type_id
         WHERE e.vehicle_id = ? AND e.group_id IS NOT NULL
         GROUP BY e.group_id

         UNION ALL

         SELECT
           'service',
           e.id,
           e.date_ts,
           e.odometer_km,
           e.notes,
           e.cost,
           NULL,
           NULL,
           st.name,
           st.translation_key,
           st.icon,
           NULL,
           st.name || ' ' || COALESCE(e.notes, '') || ' ' || CAST(COALESCE(e.cost, 0) AS TEXT) || ' ' || CAST(e.odometer_km AS TEXT) || ' ' || ${searchDate('e.date_ts')}
         FROM service_entries e
         JOIN service_types st ON st.id = e.service_type_id
         WHERE e.vehicle_id = ? AND e.group_id IS NULL

         UNION ALL

         SELECT
           'cost',
           id,
           date_ts,
           NULL,
           notes,
           amount,
           NULL,
           category,
           NULL,
           NULL,
           NULL,
           NULL,
           category || ' ' || COALESCE(notes, '') || ' ' || CAST(amount AS TEXT) || ' ' || ${searchDate('date_ts')}
         FROM vehicle_costs
         WHERE vehicle_id = ? AND COALESCE(kind, 'history') = 'history'

         UNION ALL

         SELECT
           'km',
           id,
           date_ts,
           odometer_km,
           notes,
           NULL,
           NULL,
           NULL,
           NULL,
           NULL,
           NULL,
           NULL,
           COALESCE(notes, '') || ' ' || CAST(odometer_km AS TEXT) || ' ' || ${searchDate('date_ts')}
         FROM km_updates
         WHERE vehicle_id = ?
       )
       SELECT * FROM timeline
       ${where}
       ORDER BY date_ts DESC, COALESCE(odometer_km, -1) DESC, id DESC
       LIMIT ?;`,
      [...params, filter.limit + 1]
    );

    const hasMore = rows.length > filter.limit;
    const pageRows = hasMore ? rows.slice(0, filter.limit) : rows;
    const items = pageRows.map(rowToItem);
    const last = items[items.length - 1] ?? null;

    return {
      items,
      nextCursor:
        hasMore && last
          ? {
              dateTs: last.dateTs,
              odometerKm: last.odometerKm,
              id: last.id
            }
          : null
    };
  }
}
