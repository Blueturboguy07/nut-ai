import { describe, expect, it } from 'vitest'
import { currentVersion, migrate, USER_SCHEMA_VERSION, type DbAdapter } from './index.js'
import { openMemoryDb } from './node.js'

/**
 * App versions up to 0.1.11 could leave a phone with schema version 1 recorded
 * and none of its tables. migrate() has to put that right, and do nothing at all
 * to a phone that is fine.
 */

const NOW = 1_753_900_000_000

async function schemaOf(db: DbAdapter) {
  return db.all<{ type: string; name: string; sql: string | null }>(
    'SELECT type, name, sql FROM sqlite_master ORDER BY type, name',
  )
}

async function everything(db: DbAdapter): Promise<string> {
  const schema = await schemaOf(db)
  const rows = []
  for (const t of schema.filter((o) => o.type === 'table')) {
    rows.push([t.name, await db.all(`SELECT * FROM "${t.name}"`)])
  }
  return JSON.stringify({ schema, rows })
}

async function brokenPhone(): Promise<DbAdapter> {
  const db = openMemoryDb()
  await db.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)')
  await db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?)', [NOW])
  return db
}

async function addRows(db: DbAdapter): Promise<void> {
  await db.run("INSERT INTO settings (key, value) VALUES ('diet.style', 'mediterranean')")
  await db.run('INSERT INTO weight_entries (local_date, weight_kg, logged_at) VALUES (?,?,?)', ['2026-12-01', 70.5, NOW])
}

describe('repairing a phone with a version number and no tables', () => {
  it('ends with the same tables and indexes as a new phone', async () => {
    const fresh = openMemoryDb()
    await migrate(fresh, NOW)
    const db = await brokenPhone()

    await migrate(db, NOW + 1)

    const names = async (d: DbAdapter) => (await schemaOf(d)).map((o) => `${o.type} ${o.name}`)
    expect(await names(db)).toEqual(await names(fresh))
    expect(await currentVersion(db)).toBe(USER_SCHEMA_VERSION)
    await fresh.close()
    await db.close()
  })

  it('changes nothing when run again after the repair', async () => {
    const db = await brokenPhone()
    await migrate(db, NOW + 1)
    await addRows(db)
    const before = await everything(db)

    await migrate(db, NOW + 2)

    expect(await everything(db)).toBe(before)
    await db.close()
  })

  it('changes nothing on a healthy phone with saved rows', async () => {
    const db = openMemoryDb()
    await migrate(db, NOW)
    await addRows(db)
    const before = await everything(db)

    await migrate(db, NOW + 2)

    expect(await everything(db)).toBe(before)
    await db.close()
  })

  it('keeps the rows already saved while it makes a missing table', async () => {
    const db = openMemoryDb()
    await migrate(db, NOW)
    await addRows(db)
    await db.exec('DROP TABLE user_profile')

    await migrate(db, NOW + 2)

    await expect(db.all('SELECT * FROM user_profile')).resolves.toEqual([])
    await expect(db.all('SELECT key, value FROM settings')).resolves.toEqual([
      { key: 'diet.style', value: 'mediterranean' },
    ])
    await expect(db.all('SELECT weight_kg FROM weight_entries')).resolves.toEqual([{ weight_kg: 70.5 }])
    await db.close()
  })
})
