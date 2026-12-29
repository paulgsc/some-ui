import { command } from "@/shared/domain"
import type { Event } from "@/shared/domain"
import { z } from "zod"

export type EventStore = {
  read(): Promise<Array<Event>>
  append(event: Event): Promise<void>
}
const eventRow = z.object({
  revision: z.number(),
  command_id: z.string(),
  actor: z.string(),
  occurred_at: z.string(),
  effective_at: z.string(),
  payload: z.string(),
})
export type SqlStatement = {
  bind(...values: Array<string | number>): SqlStatement
  all(): Promise<{ results: Array<unknown> }>
  run(): Promise<unknown>
}
export type SqlDatabase = {
  prepare(sql: string): SqlStatement
}

export function createStore(db: SqlDatabase): EventStore {
  return {
    async read(): Promise<Array<Event>> {
      const { results } = await db
        .prepare(
          "SELECT revision, command_id, actor, occurred_at, effective_at, payload FROM care_events ORDER BY revision"
        )
        .all()
      return z
        .array(eventRow)
        .parse(results)
        .map((row) => ({
          revision: row.revision,
          commandId: row.command_id,
          actor: row.actor,
          at: row.effective_at,
          recordedAt: row.occurred_at,
          command: command.parse(JSON.parse(row.payload)),
        }))
    },
    async append(e): Promise<void> {
      await db
        .prepare(
          "INSERT INTO care_events (revision, command_id, actor, occurred_at, effective_at, payload) VALUES (?, ?, ?, ?, ?, ?)"
        )
        .bind(
          e.revision,
          e.commandId,
          e.actor,
          e.recordedAt,
          e.at,
          JSON.stringify(e.command)
        )
        .run()
    },
  }
}
