/**
 * @vitest-environment jsdom
 *
 * A week's take an older build moved aside, found again at the app's start
 * once its week is over, goes home set aside with nobody opening the week
 * (KS1, C3019; #4436): the start's own sweep, over the desk's real list.
 */
import { QUILLMOSS_WEEK, WEEK_TAKES_KEY } from "@some-ui/rust-rounds"
import type { TakeShelf } from "@some-ui/voice-capture"
import { expect, it, vi } from "vitest"

import {
  phoneWeeks,
  rustWeekDesk,
  sweepRustRoundsNotes,
} from "@/lib/rust-rounds"

const shelves = vi.hoisted(() => new Map<string, TakeShelf>())
// jsdom has no IndexedDB: each desk's shelf in memory, by its database.
// oxlint-disable-next-line one-owner/no-hand-written-microphone -- only `savingShelf` is replaced, by the kit's own shelf in memory; the microphone is the kit's
vi.mock("@some-ui/voice-capture", async (actual) => {
  const { memorySaving, memoryShelf } =
    await import("@some-ui/voice-capture/testing")
  return {
    ...(await actual<object>()),
    savingShelf: ({ dbName }: { dbName: string }): unknown => {
      const shelf = shelves.get(dbName) ?? memoryShelf()
      shelves.set(dbName, shelf)
      return memorySaving(shelf)
    },
  }
})

const take = (id: string, week: string): object => ({
  id,
  line: `${week}:QM-311:1`,
  takenAt: 1,
  durationMs: 1_000,
  mimeType: "audio/webm",
  waits: true,
})

it("sends home set aside what a start finds of a week that is over, and leaves the open week's", async () => {
  const [past, open] = ["2026-w46", "2026-w47"]
  vi.setSystemTime(new Date("2026-11-17T18:00:00.000Z"))
  const held = { sha256: "a", runs: {}, ended: [] }
  phoneWeeks().hold({
    weeks: [
      { ...held, week: QUILLMOSS_WEEK },
      {
        ...held,
        week: {
          ...QUILLMOSS_WEEK,
          id: open,
          opens: "2026-11-16T00:00:00-08:00",
          due: "2026-11-22T23:59:00-08:00",
        },
      },
    ],
    unread: [],
  })
  // The list a build moved aside, and the one it started again without them.
  localStorage.setItem(
    `${WEEK_TAKES_KEY}:unreadable:1`,
    JSON.stringify([take("a", past), take("b", open)])
  )
  localStorage.setItem(WEEK_TAKES_KEY, "[]")
  const shelf = shelves.get("some-ui.rust-week-takes")
  await shelf?.put("a", new Blob(["said"]))
  await shelf?.put("b", new Blob(["said"]))

  sweepRustRoundsNotes()
  await vi.waitFor(() => {
    expect(rustWeekDesk.kept()).toMatchObject([
      { id: "a", standing: "set-aside" },
    ])
  })
  expect(rustWeekDesk.phone().takes.getSnapshot()).toContainEqual(
    expect.objectContaining({ id: "b", waits: true, standing: "current" })
  )
  // Nothing was deleted.
  expect([...(await rustWeekDesk.stored())].sort()).toEqual(["a", "b"])
})
