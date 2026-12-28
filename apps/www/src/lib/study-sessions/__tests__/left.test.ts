/**
 * What the phone's screens and its export make of a session no longer on it
 * (#4363): one let go by hand stays gone, and one that left on its own, once
 * home held it, reads as it did while its row was here.
 */
import { sessionRecord } from "@/test-support/session-record"
import type { KeyedStorage } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import type { Held } from "@/lib/home-link/home-copy"
import type { Sent } from "@/lib/home-link/sent"
import { readSent, rememberSent, sessionsHeld } from "@/lib/home-link/sent"
import type { Remembered } from "@/lib/study-sessions/home"
import { studySessions } from "@/lib/study-sessions/home"
import {
  fillLetGo,
  forgetLetGo,
  instant,
  noteLetGo,
  SESSIONS_LET_GO_KEPT,
  sessionsLetGo,
} from "@/lib/study-sessions/let-go"
import type { SessionRecord } from "@/lib/tenant"

const at = (minute: number): string =>
  new Date(Date.UTC(2026, 11, 23, 9, minute)).toISOString()

/** A session finished ten minutes after `minute`, and last moved two later. */
const done = (name: string, minute = 0): SessionRecord =>
  sessionRecord({
    id: `session-${name}`,
    name,
    status: "completed",
    createdAt: at(minute),
    completedAt: at(minute + 10),
    updatedAt: at(minute + 12),
  })

/** `session` as home gives it back: under `id`, dated by when the copy came. */
const home = (session: SessionRecord, id = session.id): Held => ({
  ...session,
  id,
  createdAt: session.createdAt.replace(".000Z", "+00:00"),
  updatedAt: at(600),
})

/** A phone that sent `sessions` home and holds no row of them now. */
const phone = (
  ...sessions: ReadonlyArray<SessionRecord>
): { storage: KeyedStorage; sent: Sent } => {
  const storage = inMemoryStorage()
  const sent = rememberSent(storage, readSent(storage, "p1"), {
    sessions: sessionsHeld(sessions),
  })
  return { storage, sent }
}
const whole: Remembered = { letGo: { whole: true, made: [] }, receipt: {} }

describe("the record of what was let go by hand", () => {
  it("is filled once, from what was sent and is no longer here", () => {
    const [here, gone, left] = [done("here"), done("gone", 1), done("left", 2)]
    const { storage, sent } = phone(here, gone)
    expect(sessionsLetGo(storage)).toEqual({ whole: false, made: [] })
    expect(fillLetGo(storage, [here], sent)).toBe(true)
    const filled = { whole: true, made: [instant(gone.createdAt)] }
    expect(sessionsLetGo(storage)).toEqual(filled)
    // One that leaves on its own later is none of them.
    const later = rememberSent(storage, sent, {
      sessions: sessionsHeld([left]),
    })
    expect(fillLetGo(storage, [here], later)).toBe(true)
    expect(sessionsLetGo(storage)).toEqual(filled)
  })

  it("takes in one let go before it is filled, and keeps both", () => {
    const [before, since] = [done("before"), done("since", 1)]
    const { storage, sent } = phone(before)
    noteLetGo(storage, [since])
    expect(sessionsLetGo(storage).whole).toBe(false)
    fillLetGo(storage, [], sent)
    expect(sessionsLetGo(storage).made).toEqual(
      [since, before].map((s) => instant(s.createdAt))
    )
    forgetLetGo(storage, [since])
    expect(sessionsLetGo(storage)).toEqual({
      whole: true,
      made: [instant(before.createdAt)],
    })
  })

  it("counts none for an entry of an older build's, which doesn't say when it was made", () => {
    const { storage, sent } = phone()
    const older = rememberSent(storage, sent, {
      sessions: { "session-old": at(12) },
    })
    fillLetGo(storage, [], older)
    expect(sessionsLetGo(storage)).toEqual({ whole: true, made: [] })
  })

  it("keeps the last let go, and is not whole where the phone won't take it", () => {
    const { storage, sent } = phone()
    const many = Array.from({ length: SESSIONS_LET_GO_KEPT + 1 }, (_, i) =>
      done(`many-${String(i)}`, i)
    )
    noteLetGo(storage, many)
    const { made } = sessionsLetGo(storage)
    expect(made).toHaveLength(many.length)
    // The one just let go is kept, however old: the first let go makes way.
    const oldest = sessionRecord({ createdAt: "2020-01-01T00:00:00Z" })
    noteLetGo(storage, [oldest])
    const last = made.slice(0, SESSIONS_LET_GO_KEPT)
    expect(sessionsLetGo(storage).made).toEqual([
      instant(oldest.createdAt),
      ...last,
    ])
    // It stayed after all: none of the last thousand went for it.
    forgetLetGo(storage, [oldest])
    expect(sessionsLetGo(storage).made).toEqual(last)
    // Filled as a let go is under way that then fails, it has all of
    // those let go before all the same, none of them taken up by one noted.
    const before = phone(...many)
    const under = many.slice(-600)
    noteLetGo(before.storage, under)
    fillLetGo(before.storage, [], before.sent)
    expect(sessionsLetGo(before.storage).made).toHaveLength(many.length)
    forgetLetGo(before.storage, under)
    expect(sessionsLetGo(before.storage).made).toHaveLength(many.length - 600)
    const full = {
      ...inMemoryStorage(),
      setItem: (): void => {
        throw new Error("quota")
      },
    }
    expect(fillLetGo(full, [], sent)).toBe(false)
    expect(sessionsLetGo(full).whole).toBe(false)
  })
})

describe("a session of this phone's own that left it", () => {
  const see = (
    own: ReadonlyArray<SessionRecord>,
    held: ReadonlyArray<Held>,
    sent: Parameters<typeof studySessions>[2],
    remembered: Remembered = whole
  ): ReturnType<typeof studySessions> =>
    studySessions(own, { held, over: {}, past: false }, sent, remembered)

  it("shows from home as it last moved here, beside another phone's", () => {
    const [mine, other] = [done("mine"), done("other", 1)]
    const { sent } = phone(mine)
    const { sessions, fromHome, left } = see(
      [],
      [home(mine), home(other)],
      sent
    )
    expect(sessions.map((s) => s.name)).toEqual(["other", "mine"])
    expect(sessions[1]?.updatedAt).toBe(mine.updatedAt)
    expect(sessions[0]?.updatedAt).toBe(other.completedAt)
    expect([...fromHome.keys()].sort()).toEqual([mine.id, other.id])
    expect([...left]).toEqual([mine.id])
  })

  it("stays gone once let go by hand, however it was told", () => {
    const mine = done("mine")
    const { sent } = phone(mine)
    const noted = { whole: true, made: [instant(mine.createdAt)] }
    for (const letGo of [noted, { whole: false, made: [] }])
      expect(
        see([], [home(mine)], sent, { letGo, receipt: {} }).sessions
      ).toEqual([])
    // Under a pairing that remembers nothing sent, the record still tells.
    expect(
      see([], [home(mine)], null, { letGo: noted, receipt: {} }).sessions
    ).toEqual([])
  })

  it("shows as the app starts, before its pairing is read, once the record is whole", () => {
    const mine = done("mine")
    expect(see([], [home(mine)], "unread").sessions).toHaveLength(1)
    expect(
      see([], [home(mine)], "unread", {
        letGo: { whole: false, made: [] },
        receipt: {},
      }).sessions
    ).toEqual([])
  })

  it("is not taken for one made at another time under its id", () => {
    const mine = done("mine")
    const { sent } = phone(mine)
    const { left } = see([], [home({ ...mine, createdAt: at(5) })], sent)
    expect([...left]).toEqual([])
  })

  it("goes by this phone's id where home has it under another", () => {
    const mine = done("mine")
    const { sent } = phone(mine)
    const receipt = { [mine.id]: [{ remoteId: "home-1", complete: true }] }
    const { sessions, left } = see([], [home(mine, "home-1")], sent, {
      ...whole,
      receipt,
    })
    expect(sessions.map((s) => s.id)).toEqual([mine.id])
    expect([...left]).toEqual([mine.id])
    // While its row is here, home's copy that finished otherwise is another.
    const row = { ...mine, completedAt: at(30) }
    expect(
      see([row], [home(mine, "home-1")], sent, { ...whole, receipt })
        .sessions.map((s) => s.id)
        .sort()
    ).toEqual(["home-1", mine.id])
  })

  it("shows this phone's finish, not the one another phone sent first under its id (#4315)", () => {
    const mine = done("mine")
    const theirs = { ...mine, completedAt: at(40) }
    const { sent } = phone(mine)
    const receipt = { [mine.id]: [{ remoteId: "home-2", complete: true }] }
    for (const held of [
      [home(theirs), home(mine, "home-2")],
      [home(mine, "home-2"), home(theirs)],
    ]) {
      const { sessions } = see([], held, sent, { ...whole, receipt })
      expect(sessions.map((s) => [s.id, s.completedAt])).toEqual([
        [mine.id, mine.completedAt],
      ])
    }
    // The other's alone is not this phone's own.
    expect([
      ...see([], [home(theirs)], sent, { ...whole, receipt }).left,
    ]).toEqual([])
  })

  it("takes the last of its copies home lists, and shows the one before as another phone's (SCF1)", () => {
    const mine = done("mine")
    const theirs = { ...mine, completedAt: at(40) }
    const { sent } = phone(mine)
    const receipt = {
      [mine.id]: ["home-1", "home-2"].map((remoteId) => ({
        remoteId,
        complete: true,
      })),
    }
    const { sessions, left } = see(
      [],
      [home(theirs, "home-1"), home(mine, "home-2")],
      sent,
      { ...whole, receipt }
    )
    expect(sessions.map((s) => [s.id, s.completedAt]).sort()).toEqual(
      [
        ["home-1", theirs.completedAt],
        [mine.id, mine.completedAt],
      ].sort()
    )
    expect([...left]).toEqual([mine.id])
  })
})
