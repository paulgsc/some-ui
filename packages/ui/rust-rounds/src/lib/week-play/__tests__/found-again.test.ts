/**
 * A week's take a start brought back that no screen reaches (#4436, C3019):
 * over whether its week is over, what became of its answer or its paste, and
 * whether this build can read that. Each goes home, as sent or set aside, or
 * waits; none is deleted.
 */
import { QUILLMOSS_WEEK } from "@rust-rounds/lib/sample-week"
import { settleFoundAgain } from "@rust-rounds/lib/week-play/found-again"
import { pasteLine } from "@rust-rounds/lib/week-play/paste"
import type { WeekSent } from "@rust-rounds/lib/week-play/spec"
import {
  pasteStores,
  weekDrafts,
  weeksSent,
} from "@rust-rounds/lib/week-play/store"
import type { HeldWeek } from "@rust-rounds/lib/weeks"
import type { KeyedStorage } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import type { PatternTake } from "@some-ui/voice-capture"
import { ONE_TAKE } from "@some-ui/voice-capture"
import { simulatedPattern } from "@some-ui/voice-capture/testing"
import { describe, expect, it } from "vitest"

const W46 = QUILLMOSS_WEEK
const W47 = {
  ...QUILLMOSS_WEEK,
  id: "2026-w47",
  opens: "2026-11-16T00:00:00-08:00",
  due: "2026-11-22T23:59:00-08:00",
}
const held = (week: typeof W46): HeldWeek => ({
  week,
  sha256: "a",
  runs: {},
  ended: [],
})
const BOTH = [held(W46), held(W47)]
/** In week 47, and in week 46. */
const NEXT_WEEK = Date.parse("2026-11-17T18:00:00.000Z")
const THIS_WEEK = Date.parse("2026-11-11T18:00:00.000Z")
const SAID = "2026-11-10T18:00:00.000Z"
const SENDS = "some-ui:rust-rounds.week-sent"

const back = (
  answers: string,
  more: Partial<PatternTake> = {}
): PatternTake => ({
  id: "a",
  answers,
  durationMs: 1_000,
  recordedAt: SAID,
  standing: "current",
  kept: { place: "phone" },
  waits: true,
  broughtBack: true,
  ...more,
})

/** Storage with `key` unreadable, naming nothing, and no room to copy it aside. */
function unread(key: string): KeyedStorage {
  const storage = inMemoryStorage()
  storage.setItem(`some-ui:rust-rounds.${key}`, "{")
  return {
    getItem: (at) => storage.getItem(at),
    removeItem: (at): void => storage.removeItem(at),
    setItem: (): void => {
      throw new DOMException("full", "QuotaExceededError")
    },
  }
}

/** What became of `take`, over the kit's own desk. */
function fate(
  take: PatternTake,
  storage: KeyedStorage,
  now = NEXT_WEEK,
  weeks: ReadonlyArray<HeldWeek> = BOTH
): "sent" | "aside" | "waits" | "deleted" {
  const { pattern, store } = simulatedPattern({
    options: { ...ONE_TAKE, send: "on-confirm" },
    seed: [take],
  })
  settleFoundAgain(
    {
      pattern,
      takes: { getSnapshot: store.getSnapshot, subscribe: store.subscribe },
      discard: store.discard,
      drop: store.drop,
      release: store.release,
    },
    weeks,
    storage,
    now
  )
  const now_ = store.getSnapshot().at(0)
  if (now_ === undefined) return "deleted"
  if (now_.waits === true) return "waits"
  return now_.standing === "set-aside" ? "aside" : "sent"
}

const ANSWER = `${W46.id}:QM-311:1`
const sent = (take: string): WeekSent => ({
  week: W46.id,
  at: SAID,
  answers: [{ ticket: "QM-311", point: 1, take, recordedAt: SAID }],
  passed: [],
})

describe("an answer of a week, brought back", () => {
  it("goes home set aside once its week is over, shown behind a later one or not", () => {
    const storage = inMemoryStorage()
    expect(fate(back(ANSWER), storage)).toBe("aside")
    weeksSent(storage).keep(() => [sent("b")])
    expect(fate(back(ANSWER), storage)).toBe("aside")
    // One a clean-up set aside and couldn't let go goes too.
    expect(fate(back(ANSWER, { standing: "set-aside" }), storage)).toBe("aside")
  })

  it("goes as it is where its week's send names it, or let it go beside another phone's", () => {
    const named = inMemoryStorage()
    weeksSent(named).keep(() => [sent("a")])
    expect(fate(back(ANSWER), named)).toBe("sent")
    const owed = inMemoryStorage()
    weekDrafts(owed, W46.id).write({
      id: W46.id,
      at: SAID,
      typed: {},
      later: [],
      owed: ["a"],
    })
    expect(fate(back(ANSWER), owed)).toBe("sent")
  })

  it.each<[string, ReadonlyArray<HeldWeek>, number]>([
    ["its week is open", BOTH, THIS_WEEK],
    [
      "its week closed, and is the one that opens still",
      [held(W46)],
      NEXT_WEEK,
    ],
    ["its week isn't held here", [held(W47)], NEXT_WEEK],
    ["no week is held here", [], NEXT_WEEK],
  ])("waits while %s", (_why, weeks, now) => {
    expect(fate(back(ANSWER), inMemoryStorage(), now, weeks)).toBe("waits")
  })

  it("waits while a send this build couldn't read names it, and goes where that names another", () => {
    const storage = inMemoryStorage()
    // As a later build might write one, moved aside as this one reads it.
    storage.setItem(SENDS, JSON.stringify([{ week: 46, takes: ["a"] }]))
    expect(fate(back(ANSWER), storage)).toBe("waits")
    // Written over since: only the copy says it.
    weeksSent(storage).keep(() => [sent("b")])
    expect(fate(back(ANSWER), storage)).toBe("waits")
    expect(fate(back(ANSWER, { id: "c" }), storage)).toBe("aside")
  })

  it("goes as it is where a send names it among the opening's answers", () => {
    const storage = inMemoryStorage()
    const opening = { n: 1, take: "a", recordedAt: SAID, version: 1 }
    weeksSent(storage).keep(() => [{ ...sent("b"), opening: [opening] }])
    expect(fate(back(`${W46.id}:opening:1`), storage)).toBe("sent")
  })

  it("goes by its own week's sends, not another's", () => {
    const storage = inMemoryStorage()
    weeksSent(storage).keep(() => [{ ...sent("a"), week: W47.id }])
    expect(fate(back(ANSWER), storage)).toBe("aside")
  })

  it("waits on a line this build can't read", () => {
    expect(fate(back(`${W46.id}:a later kind:x`), inMemoryStorage())).toBe(
      "waits"
    )
  })

  it.each(["week-sent", "week-drafts"])(
    "waits while %s can't be read, nor kept aside for want of room",
    (key) => {
      expect(fate(back(ANSWER), unread(key))).toBe("waits")
    }
  )

  it("waits while a draft this build couldn't read names it", () => {
    const storage = inMemoryStorage()
    storage.setItem(
      "some-ui:rust-rounds.week-drafts",
      JSON.stringify({ [W46.id]: { owed: ["a"] } })
    )
    expect(fate(back(ANSWER), storage)).toBe("waits")
  })

  it("leaves one never brought back, one replaced since and one said to go at once", () => {
    const storage = inMemoryStorage()
    expect(fate(back(ANSWER, { broughtBack: undefined }), storage)).toBe(
      "waits"
    )
    expect(fate(back(ANSWER, { standing: "earlier" }), storage)).toBe("waits")
    expect(fate(back(`${W46.id}:FOCUS:${SAID}`), storage)).toBe("waits")
  })
})

describe("the note on a pasted error, brought back", () => {
  const NOTE = pasteLine(W46.id, SAID)
  const draft = { week: W46.id, at: SAID, text: "error[E0502]" }

  it("goes home set aside once its draft was lost, its week open or over", () => {
    expect(fate(back(NOTE), inMemoryStorage(), THIS_WEEK)).toBe("aside")
    expect(fate(back(NOTE), inMemoryStorage())).toBe("aside")
    // Another paste begun since says nothing of it.
    const storage = inMemoryStorage()
    pasteStores(storage).draft.write(W46.id, { ...draft, at: "later" })
    expect(fate(back(NOTE), storage, THIS_WEEK)).toBe("aside")
  })

  it("goes by its paste alone, whether its week is held here or not", () => {
    expect(fate(back(NOTE), inMemoryStorage(), THIS_WEEK, [])).toBe("aside")
  })

  it.each(["week-paste-drafts", "week-pastes"])(
    "waits while %s can't be read, nor kept aside for want of room",
    (key) => {
      expect(fate(back(NOTE), unread(key))).toBe("waits")
    }
  )

  it("waits with a paste being written, until its week is over", () => {
    const storage = inMemoryStorage()
    pasteStores(storage).draft.write(W46.id, draft)
    expect(fate(back(NOTE), storage, THIS_WEEK)).toBe("waits")
    expect(fate(back(NOTE), storage)).toBe("aside")
  })

  it("goes as the kept paste's note, or set aside behind it", () => {
    const storage = inMemoryStorage()
    pasteStores(storage).pastes.add({ ...draft, note: "a" })
    expect(fate(back(NOTE), storage)).toBe("sent")
    expect(fate(back(NOTE, { id: "c" }), storage)).toBe("aside")
  })

  it.each(["week-paste-drafts", "week-pastes"])(
    "waits while a value of %s this build couldn't read names its paste",
    (key) => {
      const storage = inMemoryStorage()
      storage.setItem(
        `some-ui:rust-rounds.${key}`,
        JSON.stringify({ [W46.id]: { begun: SAID } })
      )
      expect(fate(back(NOTE), storage, THIS_WEEK)).toBe("waits")
    }
  )
})
