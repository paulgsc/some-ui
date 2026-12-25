/**
 * Takes that go home as soon as they are said (RR33's what's in the way,
 * RR34's focus): over a desk that tells its listeners of every release at
 * once, as apps/www's does, a release the phone couldn't keep is said once
 * and never asked again in a loop; a take still being kept when the screen
 * is left goes home once it is kept; and a take for an answer never goes.
 */
import { saidTakesRuntime } from "@rust-rounds/lib/week-play/said-takes"
import type { BundleTakes, PatternTake } from "@some-ui/voice-capture"
import { ONE_TAKE } from "@some-ui/voice-capture"
import { simulatedPattern } from "@some-ui/voice-capture/testing"
import { describe, expect, it, vi } from "vitest"

const LINE = "2026-w46:QM-311:read:friction"

const take = (
  id: string,
  waits: boolean,
  answers: string = LINE
): PatternTake => ({
  id,
  answers,
  durationMs: 2_000,
  recordedAt: "2026-11-10T18:00:00.000Z",
  standing: "current",
  kept: { place: "phone" },
  ...(waits ? { waits: true } : {}),
})

/** A desk over `list`, whose release says `keeps` and tells its listeners at once. */
function desk(keeps: boolean): {
  takes: BundleTakes
  list: Array<PatternTake>
  said: (answers: string | null) => void
  publish: () => void
  release: ReturnType<typeof vi.fn>
} {
  const list: Array<PatternTake> = []
  const saying: { answers: string | null } = { answers: null }
  const listeners = new Set<() => void>()
  const publish = (): void => {
    for (const listener of [...listeners]) listener()
  }
  const release = vi.fn((ids: ReadonlyArray<string>): boolean => {
    if (keeps) {
      for (const [at, each] of list.entries()) {
        if (ids.includes(each.id)) list[at] = { ...each, waits: undefined }
      }
    }
    publish()
    return keeps
  })
  // The real pattern, but for what it says is under way, which the test sets.
  const real = simulatedPattern({
    options: { ...ONE_TAKE, send: "on-confirm" },
  }).pattern
  const patternListeners = new Set<() => void>()
  const pattern: BundleTakes["pattern"] = {
    ...real,
    getSnapshot: () => ({ ...real.getSnapshot(), answers: saying.answers }),
    subscribe: (listener) => {
      patternListeners.add(listener)
      return (): void => {
        patternListeners.delete(listener)
      }
    },
  }
  const said = (answers: string | null): void => {
    saying.answers = answers
    for (const listener of [...patternListeners]) listener()
  }
  return {
    takes: {
      pattern,
      takes: {
        getSnapshot: () => [...list],
        subscribe: (listener) => {
          listeners.add(listener)
          return (): void => {
            listeners.delete(listener)
          }
        },
      },
      discard: () => true,
      drop: () => undefined,
      release,
    },
    list,
    said,
    publish,
    release,
  }
}

describe("takes that go home as soon as they are said", () => {
  it("says a release it couldn't keep once, and asks again only at the next opening", () => {
    const on = desk(false)
    const said = saidTakesRuntime(on.takes, "2026-w46", Date.now)
    const detach = said.attach()
    on.list.push(take("t1", true))
    expect(() => on.publish()).not.toThrow()
    expect(on.release).toHaveBeenCalledTimes(1)
    expect(said.getSnapshot().notice).toBe("notKept")
    // Another take kept, or anything else the desk tells: not asked again.
    on.publish()
    expect(on.release).toHaveBeenCalledTimes(1)
    detach()
    said.attach()
    expect(on.release).toHaveBeenCalledTimes(2)
  })

  it("lets go a take still being kept when the screen is left, once it is kept", () => {
    const on = desk(true)
    const said = saidTakesRuntime(on.takes, "2026-w46", Date.now)
    const detach = said.attach()
    on.said(LINE)
    detach()
    // As apps/www's desk does it: the take is listed kept, then the
    // pattern says it is over.
    on.list.push(take("t1", true))
    on.publish()
    expect(on.release).toHaveBeenCalledWith(["t1"])
    on.said(null)
    // Over, it listens no more.
    on.list.push(take("t2", true))
    on.publish()
    expect(on.release).toHaveBeenCalledTimes(1)
  })

  it("lets go a focus kept on the desk, and never a take for an answer (RR34)", () => {
    const on = desk(true)
    const said = saidTakesRuntime(on.takes, "2026-w46", Date.now)
    said.attach()
    on.list.push(take("point", true, "2026-w46:QM-311:2"))
    on.list.push(take("focus", true, "2026-w46:FOCUS:2026-11-19T18:00:00.000Z"))
    on.publish()
    expect(on.release).toHaveBeenCalledWith(["focus"])
    expect(on.release).not.toHaveBeenCalledWith(
      expect.arrayContaining(["point"])
    )
    expect(said.getSnapshot().notice).toBe("kept")
  })

  it("lets go one of an earlier week as a week opens, saying nothing", () => {
    const on = desk(true)
    on.list.push({
      ...take("old", true),
      answers: "2026-w45:QM-1:voice:friction",
    })
    const said = saidTakesRuntime(on.takes, "2026-w46", Date.now)
    expect(on.release).toHaveBeenCalledWith(["old"])
    expect(said.getSnapshot().notice).toBeNull()
  })
})
