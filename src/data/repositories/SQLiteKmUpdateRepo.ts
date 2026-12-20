import type * as SQLite from 'expo-sqlite';
import type { KmUpdate, CreateKmUpdateInput, UpdateKmUpdateInput } from '../../domain/entities/KmUpdate';
import type { IKmUpdateRepo } from '../../domain/repositories/IKmUpdateRepo';
import { generateUUID } from '../../utils/uuid';

interface KmUpdateRow {
  id: string;
  vehicle_id: string;
  date_ts: number;
  odometer_km: number;
  notes: string | null;
  created_at: number;
  updated_at: number;
}

export class SQLiteKmUpdateRepo implements IKmUpdateRepo {
  constructor(private db: SQLite.SQLiteDatabase) {}

  async getById(id: string): Promise<KmUpdate | null> {
    const row = await this.db.getFirstAsync<KmUpdateRow>(`SELECT * FROM km_updates WHERE id = ? LIMIT 1;`, [id]);
    return row ? this.rowToEntity(row) : null;
  }

  async fetchForVehicle(vehicleId: string): Promise<KmUpdate[]> {
    const rows = await this.db.getAllAsync<KmUpdateRow>(
      `SELECT * FROM km_updates
       WHERE vehicle_id = ?
       ORDER BY date_ts DESC, odometer_km DESC, created_at DESC;`,
      [vehicleId]
    );
    return rows.map((row) => this.rowToEntity(row));
  }

  async insert(input: CreateKmUpdateInput): Promise<KmUpdate> {
    const id = generateUUID();
    const now = Date.now();
    await this.db.runAsync(
      `INSERT INTO km_updates (id, vehicle_id, date_ts, odometer_km, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?);`,
      [id, input.vehicleId, input.dateTs, input.odometerKm, input.notes ?? null, now, now]
    );
    return {
      id,
      createdAt: now,
      updatedAt: now,
      ...input
    };
  }

  async update(id: string, input: UpdateKmUpdateInput): Promise<void> {
    const sets: string[] = [];
    const params: SQLite.SQLiteBindValue[] = [];
    if (input.dateTs !== undefined) {
      sets.push('date_ts = ?');
      params.push(input.dateTs);
    }
    if (input.odometerKm !== undefined) {
      sets.push('odometer_km = ?');
      params.push(input.odometerKm);
    }
    if (input.notes !== undefined) {
      sets.push('notes = ?');
      params.push(input.notes ?? null);
    }
    if (sets.length === 0) return;
    sets.push('updated_at = ?');
    params.push(Date.now());
    params.push(id);
    await this.db.runAsync(`UPDATE km_updates SET ${sets.join(', ')} WHERE id = ?;`, params);
  }

  async delete(id: string): Promise<void> {
    await this.db.runAsync('DELETE FROM km_updates WHERE id = ?;', [id]);
  }

  private rowToEntity(row: KmUpdateRow): KmUpdate {
    return {
      id: row.id,
      vehicleId: row.vehicle_id,
      dateTs: row.date_ts,
      odometerKm: row.odometer_km,
      notes: row.notes,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }
}
