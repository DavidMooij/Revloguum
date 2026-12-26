import type * as SQLite from 'expo-sqlite';
import { ServiceTypeInUseError, type IServiceTypeRepo } from '../../domain/repositories/IServiceTypeRepo';
import type { ServiceType, CreateServiceTypeInput } from '../../domain/entities/ServiceType';
import { generateUUID } from '../../utils/uuid';

interface ServiceTypeRow {
  id: string;
  name: string;
  translation_key: string | null;
  icon: string;
  is_system: number;
  sort_order: number;
  created_at: number;
}

function rowToEntity(row: ServiceTypeRow): ServiceType {
  return {
    id: row.id,
    name: row.name,
    translationKey: row.translation_key ?? undefined,
    icon: row.icon,
    isSystem: row.is_system === 1,
    sortOrder: row.sort_order,
    createdAt: row.created_at
  };
}

export class SQLiteServiceTypeRepo implements IServiceTypeRepo {
  private db: SQLite.SQLiteDatabase;

  constructor(db: SQLite.SQLiteDatabase) {
    this.db = db;
  }

  async getAll(): Promise<ServiceType[]> {
    const rows = await this.db.getAllAsync<ServiceTypeRow>(
      `SELECT *
      FROM service_types
      ORDER BY sort_order ASC, name ASC;`
    );

    return rows.map(rowToEntity);
  }

  async getById(id: string): Promise<ServiceType | null> {
    const row = await this.db.getFirstAsync<ServiceTypeRow>(
      `SELECT *
      FROM service_types
      WHERE id = ?
      LIMIT 1;`,
      [id]
    );

    return row ? rowToEntity(row) : null;
  }

  async insert(input: CreateServiceTypeInput): Promise<ServiceType> {
    const id = generateUUID();
    const now = Date.now();

    await this.db.runAsync(
      `INSERT INTO service_types
      (
        id,
        name,
        translation_key,
        icon,
        is_system,
        sort_order,
        created_at
      )
      VALUES (?, ?, ?, ?, 0, ?, ?);`,
      [id, input.name, input.translationKey ?? null, input.icon, input.sortOrder, now]
    );

    return {
      id,
      name: input.name,
      translationKey: input.translationKey,
      icon: input.icon,
      isSystem: false,
      sortOrder: input.sortOrder,
      createdAt: now
    };
  }

  async update(id: string, name: string, icon: string): Promise<void> {
    await this.db.runAsync(
      `UPDATE service_types
      SET name = ?, icon = ?
      WHERE id = ?
      AND is_system = 0;`,
      [name, icon, id]
    );
  }

  async delete(id: string): Promise<void> {
    const usage = await this.db.getFirstAsync<{ count: number }>(
      `SELECT COUNT(*) AS count
       FROM service_entries
       WHERE service_type_id = ?;`,
      [id]
    );

    if ((usage?.count ?? 0) > 0) {
      throw new ServiceTypeInUseError();
    }

    const intervalRows = await this.db.getAllAsync<{ service_intervals: string | null }>(
      `SELECT service_intervals
       FROM vehicles
       WHERE service_intervals IS NOT NULL;`
    );
    const usedInInterval = intervalRows.some((row) => {
      try {
        const intervals: unknown = JSON.parse(row.service_intervals ?? '[]');
        return (
          Array.isArray(intervals) &&
          intervals.some((interval) => interval && typeof interval === 'object' && (interval as { serviceTypeId?: string }).serviceTypeId === id)
        );
      } catch {
        return false;
      }
    });

    if (usedInInterval) {
      throw new ServiceTypeInUseError();
    }

    await this.db.runAsync(
      `DELETE FROM service_types
      WHERE id = ?
      AND is_system = 0;`,
      [id]
    );
  }
}
