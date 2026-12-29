/**
 * The record of study sessions that left the phone (SOL1), over the phone's
 * own database: written with the delete or not at all, and moved by what each
 * home lists.
 */
import { openNodeSqlite } from "@/test-support/node-sqlite-driver"
import { beforeEach, expect, it, vi } from "vitest"

import { openDeviceBackend } from "@/lib/device-backend/backend"
import type { Leaving, LeftSession } from "@/lib/device-backend/sessions-left"
import {
  everyLeft,
  hasLeft,
  heardLeft,
  leaveUnchanged,
  letGoLeft,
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
/** Each may go. */
const any = (): boolean => true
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
  expect(await leaveUnchanged(db, [one, changed], A, any)).toEqual(["one"])
  expect(await rows()).toEqual(["two"])
  expect(await everyLeft(db)).toEqual([
    { ...one, ...A, listed: true, letGo: false },
  ])
  // One not here, as let go by hand meanwhile, isn't noted as having left.
  expect(await leaveUnchanged(db, [{ ...one, id: "none" }], A, any)).toEqual([])
  expect([await hasLeft(db, "one"), await hasLeft(db, "two")]).toEqual([
    true,
    false,
  ])
  expect(await letGoLeft(db, "one")).toBe(true)
  expect(await letGoLeft(db, "two")).toBe(false)
  expect(await everyLeft(db)).toMatchObject([{ id: "one", letGo: true }])
})

it("remembers the newest 5,000, forgetting the one made longest ago, and hears of them all in a few calls", async () => {
  await db.run(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 5000)
     INSERT INTO device_session_left (id, home_id, created_at, completed_at, updated_at, pairing, scope, listed)
     SELECT 'old-' || i, 'home-old-' || i, strftime('%Y-%m-%dT%H:%M:%fZ', '2020-01-01', '+' || i || ' minutes'), NULL, ?, ?, ?, 1 FROM n`,
    [AT, A.pairing, A.scope]
  )
  await leaveUnchanged(db, [await row("one")], A, any)
  const all = await everyLeft(db)
  expect(all).toHaveLength(5000)
  expect(all[0]?.id).toBe("one")
  expect(all.at(-1)?.id).toBe("old-2")
  const runs = vi.spyOn(db, "run")
  const again = { ...A, pairing: "a-2" }
  expect(await heardLeft(db, ({ homeId }) => homeId, again)).toBe(true)
  expect(runs.mock.calls.length).toBeLessThanOrEqual(10)
  expect((await everyLeft(db)).every((one) => one.pairing === "a-2")).toBe(true)
})

it("asks of each as it goes, and puts all back where one no longer may as the last did", async () => {
  const all = [await row("one"), await row("two")]
  expect(await leaveUnchanged(db, all, A, (id) => id === "two")).toEqual([
    "two",
  ])
  expect(await rows()).toEqual(["one"])
  const more = [all[0], await row("three")]
  let asked = 0
  const until = (): boolean => (asked += 1) <= 2
  await expect(leaveUnchanged(db, more, A, until)).rejects.toThrow()
  expect(await rows()).toEqual(["one", "three"])
  expect(Object.keys(await said())).toEqual(["two"])
})

it("keeps the row where the note can't be written, and the note where the row went", async () => {
  const one = await row("one")
  await db.exec("DROP TABLE device_session_left")
  await expect(leaveUnchanged(db, [one], A, any)).rejects.toThrow()
  expect(await rows()).toEqual(["one"])
})

it("hears each home for its own, and knows one again by its address and account", async () => {
  const all = [await row("one"), await row("two"), await row("three")]
  await leaveUnchanged(db, all.slice(0, 2), A, any)
  await leaveUnchanged(db, all.slice(2), B, any)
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
  const all = [await row("one"), await row("two")]
  await leaveUnchanged(db, all, { pairing: "x-1", scope: null }, any)
  await heardLeft(db, has("home-one"), { pairing: "x-2", scope: null })
  expect(await said()).toEqual({ one: "x-2 listed", two: "x-1 listed" })
})
