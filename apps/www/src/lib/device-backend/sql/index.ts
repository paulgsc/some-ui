/**
 * The whole SQL surface the device backend needs. Two implementations:
 * `capacitor-sqlite` (the APK) and `node:sqlite` for tests, so handlers run
 * real SQL under test. Booleans and dates are stored as `file_host` stores
 * them (`INTEGER` 0/1, RFC 3339 `TEXT`).
 */

import type { IntentError } from "@some-ui/intent-kit"

export type SqlValue = string | number | null

/**
 * The storage itself failed, as opposed to a statement: what a `SqlDriver`
 * throws when the native database will not open or answer
 * (`capacitor-sqlite`'s port, through `callForeign`). `error` is the failure
 * in `IntentError`'s words; `unavailable` means no retry in this process can
 * help. The interceptor answers it as a 503, never as a server fault.
 */
export class DeviceStorageError extends Error {
  constructor(readonly error: IntentError) {
    super(error.summary, { cause: error.cause })
    this.name = "DeviceStorageError"
  }
}

/** What the app calls that failure, as its own backend answers it (`lib/intent/errors.ts`). */
export const storageCode = ({ error }: DeviceStorageError): string =>
  error.retryable ? "device_storage_failed" : "device_storage_unavailable"

export type SqlRow = Readonly<Record<string, SqlValue | undefined>>

export type SqlDriver = {
  /** Runs one or more `;`-separated statements that take no parameters. */
  exec: (sql: string) => Promise<void>
  /**
   * One parameterised statement; `changes` is the rows it touched, cascades
   * included on the Capacitor bridge (a `total_changes()` delta).
   */
  run: (
    sql: string,
    params?: ReadonlyArray<SqlValue>
  ) => Promise<{ changes: number }>
  /**
   * One parameterised query, every row. Rows are untyped on purpose: read
   * them with `text`/`num` below, which check what the bridge handed
   * back instead of trusting it.
   */
  all: (sql: string, params?: ReadonlyArray<SqlValue>) => Promise<Array<SqlRow>>
  /**
   * `fn` inside one transaction, committed if it resolves and rolled back if
   * it rejects. Not re-entrant: a handler opens at most one.
   */
  transaction: <T>(fn: () => Promise<T>) => Promise<T>
}

/** The first row of `all`, or `null`. */
export async function one(
  driver: SqlDriver,
  sql: string,
  params?: ReadonlyArray<SqlValue>
): Promise<SqlRow | null> {
  const rows = await driver.all(sql, params)
  return rows[0] ?? null
}

/** A `TEXT NOT NULL` column. Throws on anything else: the schema says so. */
export function text(row: SqlRow, column: string): string {
  const value = row[column]
  if (typeof value === "string") return value
  if (typeof value === "number") return String(value)
  throw new Error(`device backend: column ${column} is not text`)
}

/** A nullable `TEXT` column. */
export function textOrNull(row: SqlRow, column: string): string | null {
  const value = row[column]
  return value === null || value === undefined ? null : text(row, column)
}

/** An `INTEGER`/`REAL` column. A numeric string (a bridge quirk) is read. */
export function num(row: SqlRow, column: string): number {
  const value = row[column]
  const parsed = typeof value === "string" ? Number(value) : value
  if (typeof parsed === "number" && Number.isFinite(parsed)) return parsed
  throw new Error(`device backend: column ${column} is not a number`)
}

/** A nullable `INTEGER`/`REAL` column. */
export function numOrNull(row: SqlRow, column: string): number | null {
  const value = row[column]
  return value === null || value === undefined ? null : num(row, column)
}
