/**
 * Another phone's sessions beside this phone's own (HS4, #4050): what the
 * session screens count from, `known`, whichever phone played it.
 */
import { parkedRounds, placeOf } from "@leetype/lib/leetype/incident-play/words"
import { AB_FIXTURES } from "@leetype/lib/leetype/session-file/__tests__/fixtures"
import { createSessionLogStore } from "@leetype/lib/leetype/session-log"
import { finishedSessions } from "@leetype/lib/leetype/session-log/home"
import type { SessionEvent } from "@leetype/lib/leetype/session-log/model"
import { parkedNow } from "@leetype/lib/leetype/session-log/model"
import { INDEX_KEY } from "@leetype/lib/leetype/session-log/stored"
import { SessionFileSchema } from "@leetype/types/session-file"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { describe, expect, it } from "vitest"

const FILE = "thread-1"
const at = (minute: number): string =>
  new Date(Date.UTC(2026, 11, 20, 9, minute)).toISOString()

const started = (session: string, minute: number): SessionEvent => ({
  id: `${session}-started`,
  at: at(minute),
  session,
  type: "started",
  file: FILE,
  form: "full",
  declaredMinutes: 10,
})
const parked = (
  session: string,
  minute: number,
  screen = "s02"
): SessionEvent => ({
  id: `${session}-parked-${screen}`,
  at: at(minute),
  session,
  type: "parked",
  file: FILE,
  screen,
})
const solved = (session: string, minute: number): SessionEvent => ({
  id: `${session}-returned`,
  at: at(minute),
  session,
  type: "returned",
  file: FILE,
  screen: "s02",
  variant: "s04",
  option: "a",
  ms: 900,
  answer: { response: "correct", slow: false },
  asked: false,
})
const spoken = (session: string, minute: number): SessionEvent => ({
  id: `${session}-spoken`,
  at: at(minute),
  session,
  type: "spoken",
  file: FILE,
  screen: "say",
  answer: { as: "recorded", seconds: 12, ticks: ["why"], strong: true },
})
const ended = (session: string, minute: number): SessionEvent => ({
  id: `${session}-ended`,
  at: at(minute),
  session,
  type: "ended",
  file: FILE,
  screen: "s02",
  how: "declared",
})

/** `events`, played on a phone of its own, as home gives them back. */
const onHome = (...events: Array<SessionEvent>): ReadonlyArray<unknown> => {
  const store = createSessionLogStore(memoryStorage())
  for (const event of events) store.append(event)
  return finishedSessions(store.getSnapshot().log)
}

/** Its round s02 is a choice; the take is s14. */
const PLAYED = SessionFileSchema.parse(AB_FIXTURES[1]?.raw)
const here = { fileName: FILE, file: PLAYED }

describe("known: this phone's sessions and home's", () => {
  it("says where another phone left a file, and what it parked", () => {
    const { known } = createSessionLogStore(
      memoryStorage(),
      onHome(started("a", 0), parked("a", 1), ended("a", 2))
    ).getSnapshot()
    expect(placeOf(known, here)).toBe("Last time you played it to the end.")
    expect(parkedRounds(known, here).map((r) => r.round)).toEqual(["s02"])
  })

  it("solves here what another phone parked, and there what this one did", () => {
    const store = createSessionLogStore(
      memoryStorage(),
      onHome(started("a", 0), parked("a", 1), ended("a", 2))
    )
    store.append(started("b", 5))
    store.append(solved("b", 6))
    expect(parkedNow(store.getSnapshot().known)).toEqual([])

    const other = createSessionLogStore(
      memoryStorage(),
      onHome(started("b", 5), solved("b", 6), ended("b", 7))
    )
    other.append(started("a", 0))
    other.append(parked("a", 1))
    expect(parkedNow(other.getSnapshot().known)).toEqual([])
  })

  it("counts what was parked after a shorter session that started later on the other phone", () => {
    const store = createSessionLogStore(
      memoryStorage(),
      onHome(started("b", 3), ended("b", 4))
    )
    for (const event of [started("a", 0), parked("a", 9)]) store.append(event)
    expect(
      parkedRounds(store.getSnapshot().known, here).map((r) => r.round)
    ).toEqual(["s02"])
  })

  it("counts a session this phone holds once, from its own log, when home gives it back", () => {
    const storage = memoryStorage()
    const events = [started("a", 0), parked("a", 1), spoken("a", 2)]
    const store = createSessionLogStore(storage)
    for (const event of [...events, ended("a", 3)]) store.append(event)
    const again = createSessionLogStore(
      storage,
      onHome(...events, ended("a", 3))
    ).getSnapshot()
    expect(again.known).toEqual(again.log)
  })

  it("reads an answer home keeps without its ticks, and passes over an event it can't read", () => {
    const later = { id: "x", session: "a", type: "from-a-later-build" }
    const { known } = createSessionLogStore(memoryStorage(), [
      ...onHome(spoken("a", 1), ended("a", 2)),
      { session: "a", events: [later] },
      "not a session",
    ]).getSnapshot()
    expect(known.map((event) => event.type)).toEqual(["spoken", "ended"])
  })

  it("keeps and sends only this phone's own", () => {
    const storage = memoryStorage()
    const store = createSessionLogStore(
      storage,
      onHome(started("a", 0), ended("a", 2))
    )
    store.append(started("b", 5))
    store.append(ended("b", 6))
    const { known } = store.getSnapshot()
    expect(new Set(known.map((e) => e.session))).toEqual(new Set(["a", "b"]))
    expect(JSON.parse(storage.map.get(INDEX_KEY) ?? "")).toEqual({
      v: 1,
      sessions: ["b"],
    })
    expect(
      finishedSessions(store.getSnapshot().log).map((s) => s.session)
    ).toEqual(["b"])
  })
})
