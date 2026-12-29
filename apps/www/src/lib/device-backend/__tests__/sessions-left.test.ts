/**
 * The record of study sessions that left the phone (SOL1), over the phone's
 * own database: written with the delete or not at all, and moved by what each
 * home lists.
 */
import { openNodeSqlite } from "@/test-support/node-sqlite-driver"
import { beforeEach, expect, it } from "vitest"

import { openDeviceBackend } from "@/lib/device-backend/backend"
import type { Leaving, LeftSession } from "@/lib/device-backend/sessions-left"
import {
  everyLeft,
  forgetLeft,
  heardLeft,
  leaveUnchanged,
} from "@/lib/device-backend/sessions-left"
import type { SqlDriver } from "@/lib/device-backend/sql"

const AT = "2026-12-23T09:00:00.000Z"
const A = { pairing: "a-1", scope: "https://a#me" }
const B = { pairing: "b-1", scope: "https://b#me" }

let db: SqlDriver
const row = async (id: string): Promise<Leaving> => {
  await db.run(
    `INSERT INTO sessions (id, subject_id, name, status, origin, layout_mode, total_duration_ms, created_at, updated_at, activities, scenes)
     SELECT ?, id, ?, 'completed', 'user', 'basic', 0, ?, ?, '[]', '[]' FROM (SELECT 'device' AS id)`,
    [id, id, AT, AT]
  )
  await db.run("UPDATE sessions SET subject_id = ?", [
    (await import("@/lib/device-backend/common")).DEVICE_SUBJECT,
  ])
  return {
    id,
    homeId: `home-${id}`,
    createdAt: AT,
    completedAt: AT,
    updatedAt: AT,
  }
}
/** A list with the sessions home names so. */
const has =
  (...homeIds: ReadonlyArray<string>) =>
  ({ homeId }: LeftSession): string | null =>
    homeIds.includes(homeId) ? homeId : null
const rows = async (): Promise<ReadonlyArray<unknown>> =>
  (await db.all("SELECT id FROM sessions ORDER BY id")).map(({ id }) => id)
const said = async (): Promise<Record<string, string>> =>
  Object.fromEntries(
    (await everyLeft(db)).map(({ id, pairing, listed }) => [
      id,
      `${pairing} ${listed ? "listed" : "gone"}`,
    ])
  )

beforeEach(async () => {
  db = openNodeSqlite()
  await openDeviceBackend(db, () => Date.parse(AT))
})

it("removes each that is unchanged, and notes those alone", async () => {
  const [one, two] = [await row("one"), await row("two")]
  const changed = { ...two, updatedAt: "2026-12-22T00:00:00.000Z" }
  expect(await leaveUnchanged(db, [one, changed], A)).toEqual(["one"])
  expect(await rows()).toEqual(["two"])
  expect(await everyLeft(db)).toEqual([{ ...one, ...A, listed: true }])
  // One not here, as let go by hand meanwhile, isn't noted as having left.
  expect(await leaveUnchanged(db, [{ ...one, id: "none" }], A)).toEqual([])
  expect(await forgetLeft(db, "one")).toBe(true)
  expect(await forgetLeft(db, "one")).toBe(false)
  expect(await everyLeft(db)).toEqual([])
})

it("keeps the row where the note can't be written, and the note where the row went", async () => {
  const one = await row("one")
  await db.exec("DROP TABLE device_session_left")
  await expect(leaveUnchanged(db, [one], A)).rejects.toThrow()
  expect(await rows()).toEqual(["one"])
})

it("hears each home for its own, and knows one again by its address and account", async () => {
  const all = [await row("one"), await row("two"), await row("three")]
  await leaveUnchanged(db, all.slice(0, 2), A)
  await leaveUnchanged(db, all.slice(2), B)
  expect(await heardLeft(db, has("home-one", "home-two"), A)).toBe(false)
  // B lists its own, and says nothing of A's.
  expect(await heardLeft(db, has("home-three"), B)).toBe(false)
  expect(await said()).toEqual({
    one: "a-1 listed",
    two: "a-1 listed",
    three: "b-1 listed",
  })
  // A again, under a pairing anew: one was deleted there meanwhile.
  const again = { ...A, pairing: "a-2" }
  expect(await heardLeft(db, has("home-one"), again)).toBe(true)
  expect(await said()).toEqual({
    one: "a-2 listed",
    two: "a-2 gone",
    three: "b-1 listed",
  })
  // Listed again, as from home's second copy.
  await heardLeft(db, has("home-one", "home-two"), again)
  expect((await said()).two).toBe("a-2 listed")
  // Under another id there: that is the one to read it by.
  const moved = ({ id }: LeftSession): string => `${id}-again`
  expect(await heardLeft(db, moved, again)).toBe(true)
  expect(await heardLeft(db, moved, again)).toBe(false)
  expect((await everyLeft(db)).map(({ homeId }) => homeId)).toEqual(
    expect.arrayContaining(["one-again", "two-again"])
  )
})

it("knows a home that names no account by what it lists alone", async () => {
  await leaveUnchanged(db, [await row("one"), await row("two")], {
    pairing: "x-1",
    scope: null,
  })
  await heardLeft(db, has("home-one"), { pairing: "x-2", scope: null })
  expect(await said()).toEqual({ one: "x-2 listed", two: "x-1 listed" })
})
