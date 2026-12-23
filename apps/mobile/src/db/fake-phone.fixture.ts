import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

/**
 * A phone, for tests: the parts of expo-sqlite (57) the app uses, over real
 * SQLite files.
 *
 * What it keeps from the real library, because the set-up bug lived there:
 *   - opening the same name twice gives the SAME connection (reference counted;
 *     it closes when the last holder closes it);
 *   - every call is asynchronous and they run in the order they were made;
 *   - withTransactionAsync is BEGIN, run the task, COMMIT, or ROLLBACK, the
 *     ROLLBACK also when BEGIN itself failed, and it queues nothing, so other
 *     statements on the connection can come in between.
 *
 * The state is on globalThis, so it outlives vi.resetModules(): that is the
 * app being closed and opened again on the same phone.
 */

interface Connection {
  sqlite: DatabaseSync
  holders: number
}

interface Phone {
  dir: string
  shared: Map<string, Connection>
  all: Set<Connection>
  kv: Map<string, string>
  /** The next statement that matches fails once, as a full disk would make it. */
  failNext: RegExp | null
  /** How many of the next opens fail. */
  failOpens: number
}

const holder = globalThis as unknown as { fakePhone?: Phone }

function phone(): Phone {
  if (!holder.fakePhone) throw new Error('newPhone() was not called')
  return holder.fakePhone
}

export function newPhone(): void {
  dropPhone()
  holder.fakePhone = {
    dir: mkdtempSync(join(tmpdir(), 'nutai-phone-')),
    shared: new Map(),
    all: new Set(),
    kv: new Map(),
    failNext: null,
    failOpens: 0,
  }
}

/** The process ends: every connection goes, the files and the kv store stay. */
export function closeApp(): void {
  const p = phone()
  for (const c of p.all) c.sqlite.close()
  p.all.clear()
  p.shared.clear()
}

export function dropPhone(): void {
  if (!holder.fakePhone) return
  closeApp()
  rmSync(holder.fakePhone.dir, { recursive: true, force: true })
  delete holder.fakePhone
}

export function failNextStatement(match: RegExp): void {
  phone().failNext = match
}

export function failNextOpen(): void {
  phone().failOpens += 1
}

/** Look at, or prepare, the file on the phone from outside the app. */
export function withFile<T>(name: string, fn: (sqlite: DatabaseSync) => T): T {
  const sqlite = new DatabaseSync(join(phone().dir, name))
  try {
    return fn(sqlite)
  } finally {
    sqlite.close()
  }
}

/** The whole file as text: its schema and every row. */
export function dumpFile(name: string): string {
  return withFile(name, dumpSqlite)
}

export function dumpSqlite(sqlite: DatabaseSync): string {
  const schema = sqlite.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY type, name').all()
  const rows = schema
    .filter((o) => o['type'] === 'table')
    .map((o) => [o['name'], sqlite.prepare(`SELECT * FROM "${String(o['name'])}"`).all()])
  return JSON.stringify({ schema, rows }, null, 1)
}

const tick = () => new Promise<void>((resolve) => setImmediate(resolve))

class SQLiteDatabase {
  private closed = false

  constructor(
    private readonly name: string,
    private readonly connection: Connection,
  ) {}

  private async statement(sql: string): Promise<DatabaseSync> {
    await tick()
    if (this.closed || !phone().all.has(this.connection)) throw new Error('Access to closed resource')
    const fail = phone().failNext
    if (fail?.test(sql)) {
      phone().failNext = null
      throw new Error('database or disk is full')
    }
    return this.connection.sqlite
  }

  async execAsync(sql: string): Promise<void> {
    ;(await this.statement(sql)).exec(sql)
  }

  async getAllAsync(sql: string, params: SQLInputValue[] = []): Promise<unknown[]> {
    return (await this.statement(sql)).prepare(sql).all(...params)
  }

  async getFirstAsync(sql: string, params: SQLInputValue[] = []): Promise<unknown> {
    return (await this.statement(sql)).prepare(sql).get(...params) ?? null
  }

  async runAsync(sql: string, params: SQLInputValue[] = []): Promise<{ changes: number; lastInsertRowId: number }> {
    const r = (await this.statement(sql)).prepare(sql).run(...params)
    return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) }
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    try {
      await this.execAsync('BEGIN')
      await task()
      await this.execAsync('COMMIT')
    } catch (e) {
      await this.execAsync('ROLLBACK')
      throw e
    }
  }

  async closeAsync(): Promise<void> {
    await tick()
    if (this.closed) throw new Error('Access to closed resource')
    this.closed = true
    this.connection.holders -= 1
    if (this.connection.holders > 0) return
    this.connection.sqlite.close()
    phone().all.delete(this.connection)
    if (phone().shared.get(this.name) === this.connection) phone().shared.delete(this.name)
  }
}

/** The module `expo-sqlite`. */
export async function openDatabaseAsync(
  name: string,
  options?: { useNewConnection?: boolean },
): Promise<SQLiteDatabase> {
  await tick()
  const p = phone()
  if (p.failOpens > 0) {
    p.failOpens -= 1
    throw new Error('unable to open database file')
  }
  let connection = options?.useNewConnection ? undefined : p.shared.get(name)
  if (!connection) {
    connection = { sqlite: new DatabaseSync(join(p.dir, name)), holders: 0 }
    p.all.add(connection)
    if (!options?.useNewConnection) p.shared.set(name, connection)
  }
  connection.holders += 1
  return new SQLiteDatabase(name, connection)
}

/** The default export of `expo-sqlite/kv-store`. */
export const kvStore = {
  getItem: async (key: string) => phone().kv.get(key) ?? null,
  setItem: async (key: string, value: string) => void phone().kv.set(key, value),
  removeItem: async (key: string) => void phone().kv.delete(key),
}
