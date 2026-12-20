/**
 * A ticket worked through with any model (RR35, #4057): the hand-off is
 * kept once the copy lands, never when it fails or a newer copy overtakes
 * it; the return is asked and kept, the later answer counting; every one is
 * appended, and one the phone couldn't keep is said and taken back.
 */
import { TALLOWBROOK_WEEK_FILE } from "@rust-rounds/lib/sample-week/tallowbrook"
import { readWeek } from "@rust-rounds/lib/week-check"
import {
  awaitingReturn,
  handOffRuntime,
  handOffsOf,
  lastReturn,
} from "@rust-rounds/lib/week-play/hand-off"
import type { HandOffMade } from "@rust-rounds/lib/week-play/hand-off-record"
import { weekHandOffs, weekPicks } from "@rust-rounds/lib/week-play/store"
import type { KeyedStorage } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it, vi } from "vitest"

const read = readWeek(TALLOWBROOK_WEEK_FILE)
if (!read.ok) throw new Error("the /2 sample reads")
const WEEK = read.week
const TICKET = WEEK.tickets[0]?.id ?? ""
const AT = "2026-11-19T10:00:00.000Z"

/** A clipboard whose writes settle when the test says. */
function clipboard(): {
  copy: (text: string) => Promise<void>
  texts: Array<string>
  settle: (n: number, ok: boolean) => Promise<void>
} {
  const texts: Array<string> = []
  const settles: Array<(ok: boolean) => void> = []
  return {
    texts,
    copy: (text): Promise<void> => {
      texts.push(text)
      return new Promise<void>((resolve, reject) => {
        settles.push((ok) => (ok ? resolve() : reject(new Error("refused"))))
      })
    },
    settle: async (n, ok): Promise<void> => {
      settles[n]?.(ok)
      await Promise.resolve()
      await Promise.resolve()
    },
  }
}

const runtimeOn = (
  storage: KeyedStorage,
  board = clipboard()
): { runtime: ReturnType<typeof handOffRuntime>; board: typeof board } => ({
  runtime: handOffRuntime({
    week: WEEK,
    storage,
    now: () => Date.parse(AT),
    copy: board.copy,
  }),
  board,
})

describe("handOffsOf", () => {
  it("folds each hand-off with its latest return, and ignores a return to none", () => {
    const made: ReadonlyArray<HandOffMade> = [
      { kind: "handedOff", ticket: "TB-101", at: "a" },
      {
        kind: "cameBack",
        ticket: "TB-101",
        handedOffAt: "a",
        with: "claude",
        at: "b",
      },
      {
        kind: "cameBack",
        ticket: "TB-101",
        handedOffAt: "a",
        with: "gemini",
        at: "c",
      },
      {
        kind: "cameBack",
        ticket: "TB-101",
        handedOffAt: "z",
        with: "none",
        at: "d",
      },
      { kind: "handedOff", ticket: "TB-101", at: "e" },
    ]
    const folded = handOffsOf(made)
    expect(folded).toEqual([
      {
        ticket: "TB-101",
        purpose: "partner",
        at: "a",
        cameBack: { with: "gemini", at: "c" },
      },
      { ticket: "TB-101", purpose: "partner", at: "e" },
    ])
    expect(awaitingReturn(folded, "TB-101")?.at).toBe("e")
    expect(lastReturn(folded, "TB-101")).toBeNull()
    expect(awaitingReturn(folded, "TB-102")).toBeNull()
  })
})

describe("the hand-off runtime", () => {
  it("copies the ticket, and keeps the hand-off only once the copy lands", async () => {
    const storage = inMemoryStorage()
    const { runtime, board } = runtimeOn(storage)
    runtime.dispatch({ type: "copy", ticket: TICKET })
    expect(board.texts[0]).toContain(`# Rust Rounds: ${TICKET}`)
    expect(runtime.getSnapshot().made).toEqual([])
    await board.settle(0, true)
    expect(runtime.getSnapshot()).toMatchObject({
      copying: null,
      notice: "copied",
      made: [{ kind: "handedOff", ticket: TICKET, at: AT }],
    })
    expect(weekHandOffs(storage).list()).toEqual([
      { kind: "handedOff", ticket: TICKET, at: AT, week: WEEK.id },
    ])
  })

  it("keeps nothing for a copy that failed, and leaves its text to select", async () => {
    const storage = inMemoryStorage()
    const { runtime, board } = runtimeOn(storage)
    runtime.dispatch({ type: "copy", ticket: TICKET })
    await board.settle(0, false)
    expect(runtime.getSnapshot().failed).toEqual({
      ticket: TICKET,
      text: board.texts[0],
    })
    expect(weekHandOffs(storage).list()).toEqual([])
  })

  it("lets a newer copy overtake an older one, which lands as stale", async () => {
    const { runtime, board } = runtimeOn(inMemoryStorage())
    runtime.dispatch({ type: "copy", ticket: TICKET })
    runtime.dispatch({ type: "copy", ticket: TICKET })
    await board.settle(0, true)
    expect(runtime.getSnapshot().made).toEqual([])
    await board.settle(1, true)
    expect(runtime.getSnapshot().made).toHaveLength(1)
  })

  it("puts the picks in only once the prediction is switched on", () => {
    const storage = inMemoryStorage()
    const fork = WEEK.tickets[0]?.forks[0]
    const option = fork?.options[0]
    if (option === undefined) throw new Error("the sample's fork has options")
    weekPicks(storage).keep(() => [
      {
        week: WEEK.id,
        ticket: TICKET,
        fork: 1,
        pick: { kind: "option", option: option.id },
        at: AT,
      },
    ])
    const { runtime, board } = runtimeOn(storage)
    runtime.dispatch({ type: "copy", ticket: TICKET })
    expect(board.texts[0]).not.toContain("## What I predicted")
    runtime.dispatch({ type: "prediction", on: true })
    runtime.dispatch({ type: "copy", ticket: TICKET })
    expect(board.texts[1]).toContain(`1. ${option.id}: ${option.decision}`)
  })

  it("keeps what it came back with, the later answer counting, and every answer kept", async () => {
    const storage = inMemoryStorage()
    const { runtime, board } = runtimeOn(storage)
    runtime.dispatch({ type: "cameBack", ticket: TICKET, with: "claude" })
    expect(runtime.getSnapshot().made).toEqual([])
    runtime.dispatch({ type: "copy", ticket: TICKET })
    await board.settle(0, true)
    runtime.dispatch({ type: "cameBack", ticket: TICKET, with: "chatgpt" })
    runtime.dispatch({ type: "cameBack", ticket: TICKET, with: "none" })
    const folded = handOffsOf(runtime.getSnapshot().made)
    expect(lastReturn(folded, TICKET)?.with).toBe("none")
    expect(weekHandOffs(storage).list()).toHaveLength(3)
    // A week opened again reads what was kept.
    const again = runtimeOn(storage).runtime
    expect(handOffsOf(again.getSnapshot().made)).toEqual(folded)
  })

  it("says a hand-off it couldn't keep, and takes it back off the screen", async () => {
    const storage = inMemoryStorage()
    const full: KeyedStorage = {
      ...storage,
      getItem: (key) => storage.getItem(key),
      setItem: () => {
        throw new Error("full")
      },
      removeItem: (key) => storage.removeItem(key),
    }
    const { runtime, board } = runtimeOn(full)
    const listener = vi.fn()
    runtime.subscribe(listener)
    runtime.dispatch({ type: "copy", ticket: TICKET })
    await board.settle(0, true)
    expect(runtime.getSnapshot()).toMatchObject({ made: [], notice: "notKept" })
    runtime.dispatch({ type: "noticeDismissed" })
    expect(runtime.getSnapshot().notice).toBeNull()
    expect(listener).toHaveBeenCalled()
  })
})
