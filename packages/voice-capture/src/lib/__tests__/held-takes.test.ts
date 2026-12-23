/**
 * FP1 (#4253): a take with no room is refused before the microphone opens,
 * and one that couldn't be kept is held, with its audio and when it was said,
 * until the person keeps it or throws it away.
 */
import { createHeldTakes, heldTakes } from "@voice-capture/lib/held-takes"
import { microphoneOwner } from "@voice-capture/lib/owner"
import { throwHeldAway } from "@voice-capture/lib/pattern-testing"
import type { Recording, Take } from "@voice-capture/lib/recorder"
import type { StorageRoom } from "@voice-capture/lib/room"
import { setStorageRoom } from "@voice-capture/lib/room"
import type { KeepResult } from "@voice-capture/lib/take-kit"
import { takeKit } from "@voice-capture/lib/take-kit"
import type { TakeOutcome } from "@voice-capture/lib/take-outcomes"
import { setTakeOutcomes } from "@voice-capture/lib/take-outcomes"
import { ONE_TAKE, takePattern } from "@voice-capture/lib/take-pattern"
import { afterEach, describe, expect, it, vi } from "vitest"

const SAID_AT = 5_000

type Kept = {
  readonly take: Take
  readonly answers: string
  readonly supersedes: string | null
}

type Driven = {
  readonly tap: (answers: string) => void
  readonly leave: () => void
  readonly ended: () => {
    readonly seq: number
    readonly ending: string
    readonly held?: true
    readonly id: string | null
    readonly reason: string | null
  } | null
}

/** A runtime whose keep answers `answers` in turn, then keeps. */
function driven(
  over: "kit" | "pattern",
  ...answers: Array<"full" | "failed">
): {
  readonly run: Driven
  readonly opened: ReturnType<typeof vi.fn>
  readonly tries: Array<Kept>
  now: number
} {
  const tries: Array<Kept> = []
  const opened = vi.fn((): Promise<Recording> =>
    Promise.resolve({
      level: () => 0.5,
      finish: () =>
        Promise.resolve({
          blob: new Blob(["said"]),
          mimeType: "audio/webm",
          durationMs: 3_000,
        }),
      discard: () => undefined,
    })
  )
  const clock = { now: SAID_AT }
  const answer = (
    take: Take,
    line: string,
    supersedes: string | null,
    done: (result: KeepResult) => void
  ): void => {
    tries.push({ take, answers: line, supersedes })
    const outcome = answers.shift()
    done(
      outcome === undefined
        ? { outcome: "kept", id: `kept-${String(tries.length)}` }
        : { outcome }
    )
  }
  const ports = {
    screen: "test",
    startRecording: opened,
    now: (): number => clock.now,
    owner: microphoneOwner(),
  }
  const at = {
    opened,
    tries,
    set now(now: number) {
      clock.now = now
    },
  }
  if (over === "kit") {
    const kit = takeKit(
      { ...ports, keep: (take, line, done) => answer(take, line, null, done) },
      ONE_TAKE.limits
    )
    return {
      ...at,
      now: SAID_AT,
      run: { ...kit, ended: () => kit.getSnapshot().ended },
    }
  }
  const pattern = takePattern(
    {
      ...ports,
      keep: answer,
      setAside: () => undefined,
      audio: () => Promise.resolve(null),
    },
    ONE_TAKE
  )
  return {
    ...at,
    now: SAID_AT,
    run: {
      ...pattern,
      tap: (line) => pattern.tap(line, "earlier"),
      ended: () => pattern.getSnapshot().ended,
    },
  }
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve()
}

const say = async (run: Driven, line = "the item"): Promise<void> => {
  run.tap(line)
  await settle()
  run.tap(line)
  await settle()
}

afterEach(() => {
  throwHeldAway()
  setStorageRoom(() => Promise.resolve(true))
  setTakeOutcomes(null)
})

describe.each(["kit", "pattern"] as const)("FP1 through the %s", (over) => {
  it("opens no microphone with no room for the longest it may run, and says the phone is full", async () => {
    const room = vi.fn<StorageRoom>(() => Promise.resolve(false))
    setStorageRoom(room)
    const { run, opened, tries } = driven(over)
    run.tap("the item")
    await settle()
    expect(opened).not.toHaveBeenCalled()
    expect(run.ended()).toMatchObject({ ending: "blocked", reason: "full" })
    expect(tries).toEqual([])
    // A minute at 5,000 bytes a second.
    expect(room).toHaveBeenCalledWith(300_000)

    setStorageRoom(() => Promise.resolve(true))
    await say(run)
    expect(run.ended()).toMatchObject({ ending: "kept" })
  })

  it("starts when the room can't be measured", async () => {
    setStorageRoom(() => Promise.reject(new Error("no database")))
    const { run } = driven(over)
    await say(run)
    expect(run.ended()).toMatchObject({ ending: "kept" })
  })

  it("opens nothing for a take let go while the room was measured", async () => {
    let measured: (fits: boolean) => void = () => undefined
    setStorageRoom(
      () =>
        new Promise((resolve) => {
          measured = resolve
        })
    )
    const { run, opened } = driven(over)
    run.tap("the item")
    await settle()
    run.leave()
    measured(true)
    await settle()
    expect(opened).not.toHaveBeenCalled()
    expect(run.ended()).toMatchObject({ ending: "early" })
  })

  it.each(["full", "failed"] as const)(
    "holds what a keep answered %s, tries again only when asked, and then reads as kept",
    async (why) => {
      const outcomes: Array<TakeOutcome> = []
      setTakeOutcomes((outcome) => outcomes.push(outcome))
      const { run, tries } = driven(over, why, why)
      await say(run)
      expect(run.ended()).toMatchObject({ seq: 1, ending: why, held: true })
      const [held] = heldTakes.getSnapshot()
      expect(held).toMatchObject({ why, trying: false })
      expect(tries).toHaveLength(1)

      heldTakes.keep(held?.id ?? 0)
      expect(heldTakes.getSnapshot()).toHaveLength(1)
      heldTakes.keep(held?.id ?? 0)
      expect(heldTakes.getSnapshot()).toEqual([])
      expect(tries).toHaveLength(3)
      // The same audio, for the same item, said when it was said.
      expect(tries[2]).toEqual({
        ...tries[0],
        take: { ...tries[0]?.take, saidAt: SAID_AT },
      })
      expect(run.ended()).toMatchObject({
        seq: 1,
        ending: "kept",
        id: "kept-3",
      })
      expect(run.ended()?.held).toBeUndefined()
      // It ended once, and was told once.
      expect(outcomes).toHaveLength(1)
    }
  )

  it("holds each of several, through a screen left and another take kept", async () => {
    const { run } = driven(over, "full", "full")
    await say(run, "one")
    await say(run, "two")
    run.leave()
    await say(run, "three")
    expect(run.ended()).toMatchObject({ seq: 3, ending: "kept" })
    const [first] = heldTakes.getSnapshot()
    expect(heldTakes.getSnapshot()).toHaveLength(2)
    heldTakes.keep(first?.id ?? 0)
    expect(heldTakes.getSnapshot()).toHaveLength(1)
    // The last take's ending is its own.
    expect(run.ended()).toMatchObject({ seq: 3, ending: "kept" })
  })
})

describe("FP1: what is held", () => {
  it("goes only when it is kept or thrown away, and is never thrown away while being kept", () => {
    const held = createHeldTakes()
    let done: (outcome: "kept" | "full" | "failed") => void = () => undefined
    held.hold("full", (answer) => {
      done = answer
    })
    held.hold("failed", () => undefined)
    held.keep(1)
    held.discard(1)
    expect(held.getSnapshot()).toHaveLength(2)
    done("failed")
    expect(held.getSnapshot()[0]).toEqual({
      id: 1,
      why: "failed",
      trying: false,
    })
    held.discard(1)
    expect(held.getSnapshot()).toMatchObject([{ id: 2 }])
    held.keep(1)
    expect(held.getSnapshot()).toMatchObject([{ id: 2, trying: false }])
  })
})
