import { readFileSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"
import { createStore } from "@/server/store"
import type { SqlDatabase, SqlStatement, EventStore } from "@/server/store"

export function localStore(filename: string): {
  store: EventStore
  db: DatabaseSync
  close: () => void
} {
  const db = new DatabaseSync(filename)
  db.exec(
    "PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;"
  )
  db.exec(
    readFileSync(
      new URL("../../drizzle/0000_events.sql", import.meta.url),
      "utf8"
    )
  )
  const adapter: SqlDatabase = {
    prepare(sql) {
      const statement = db.prepare(sql)
      let args: Array<string | number> = []
      const bound: SqlStatement = {
        bind(...values: Array<string | number>): SqlStatement {
          args = values
          return bound
        },
        all(): Promise<{ results: Array<unknown> }> {
          return Promise.resolve({ results: statement.all(...args) })
        },
        run(): Promise<unknown> {
          return Promise.resolve(statement.run(...args))
        },
      }
      return bound
    },
  }
  return { store: createStore(adapter), close: (): void => db.close(), db }
}
