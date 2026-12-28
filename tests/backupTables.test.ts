import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { classifyBackupTables } from '../src/domain/services/backupTables.ts';

const migrationsDir = fileURLToPath(new URL('../src/data/db/migrations', import.meta.url));

test('every table created by a migration is classified or explicitly excluded', () => {
  const tables = new Set<string>();

  for (const file of readdirSync(migrationsDir).filter((name) => name.endsWith('.ts'))) {
    const sql = readFileSync(`${migrationsDir}/${file}`, 'utf8');
    for (const match of sql.matchAll(/CREATE TABLE(?:\s+IF NOT EXISTS)?\s+"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi)) {
      tables.add(match[1]);
    }
  }

  assert.ok(tables.size >= 10, `expected migrations to create tables, found ${tables.size}`);
  const { unknown } = classifyBackupTables([...tables]);
  assert.deepEqual(unknown, [], `unclassified tables: ${unknown.join(', ')}`);
});
