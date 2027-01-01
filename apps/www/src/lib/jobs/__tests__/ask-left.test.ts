/**
 * Whether an email asking something of me is still in my inbox (C3221), as
 * home last said, and for how long I put it aside (C3227).
 */
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import { ASIDE_DAYS, isAskLeft } from "@/lib/jobs/ask-left"
import type { JobsState } from "@/lib/jobs/model"
import { EMPTY, step } from "@/lib/jobs/model"
import { openStored, STORAGE_KEY, writeStored } from "@/lib/jobs/stored"

const AT = "2026-12-29T17:00:00.000Z"
const later = (hours: number, ms = 0): Date =>
  new Date(Date.parse(AT) + hours * 3_600_000 + ms)
const says = (state: JobsState, asksLeft: boolean, at = later(0)): JobsState =>
  step(state, { type: "fetched", digests: [], asksLeft, at: at.toISOString() })
const aside = (state: JobsState, at = later(0)): JobsState =>
  step(state, { type: "ask-left-aside", at: at.toISOString() })

describe("isAskLeft", () => {
  it("stands a day from home's yes, and no longer", () => {
    const state = says(EMPTY, true)
    expect(isAskLeft(EMPTY, later(0))).toBe(false)
    expect(isAskLeft(state, later(0))).toBe(true)
    expect(isAskLeft(state, later(24, -1))).toBe(true)
    expect(isAskLeft(state, later(24))).toBe(false)
  })

  it("goes with home's next answer that doesn't say it", () => {
    expect(isAskLeft(says(says(EMPTY, true), false), later(0))).toBe(false)
    const silent = step(says(EMPTY, true), {
      type: "fetched",
      digests: [],
      at: AT,
    })
    expect(isAskLeft(silent, later(0))).toBe(false)
  })

  it("stays put aside for its days while home goes on saying it, then is said again", () => {
    const days = ASIDE_DAYS * 24
    let state = aside(says(EMPTY, true))
    for (let hours = 0; hours < days; hours += 8) {
      state = says(state, true, later(hours))
      expect(isAskLeft(state, later(hours))).toBe(false)
    }
    state = says(state, true, later(days, -1))
    expect(isAskLeft(state, later(days, -1))).toBe(false)
    expect(isAskLeft(state, later(days))).toBe(true)
  })

  it("tells of the next one at once when home stopped saying it in between", () => {
    const gone = says(aside(says(EMPTY, true)), false, later(8))
    expect(isAskLeft(says(gone, true, later(16)), later(16))).toBe(true)
  })

  it("holds neither for long when the clock was ahead and is set back", () => {
    const ahead = aside(says(EMPTY, true, later(240)), later(240))
    expect(isAskLeft(ahead, later(0))).toBe(false)
    const heard = says(ahead, true)
    expect(isAskLeft(heard, later(0))).toBe(true)
    // The minute clock runs a little behind what was just heard.
    expect(isAskLeft(says(EMPTY, true), later(0, -59_000))).toBe(true)
  })

  it("holds anew when put aside again after its days", () => {
    const days = ASIDE_DAYS * 24
    const again = aside(
      says(aside(says(EMPTY, true)), true, later(days)),
      later(days)
    )
    expect(isAskLeft(again, later(days))).toBe(false)
  })

  it("has nothing to put aside while home says no such thing", () => {
    expect(aside(EMPTY)).toBe(EMPTY)
  })
})

describe("what this phone keeps of it", () => {
  const kept = (): string => {
    const storage = inMemoryStorage()
    expect(writeStored(storage, aside(says(EMPTY, true)))).toBe(true)
    return storage.getItem(STORAGE_KEY) ?? ""
  }
  const reopened = (raw: string): JobsState => {
    const storage = inMemoryStorage()
    storage.setItem(STORAGE_KEY, raw)
    const read = openStored(storage)
    if (!("state" in read)) throw new Error(read.kind)
    return read.state
  }
  it("holds both over a restart, and reads a record from before either, or an odd one, as none", () => {
    expect(reopened(kept()).home).toMatchObject({
      asksLeftAt: AT,
      asksLeftAside: AT,
    })
    const part = `"asksLeftAt":"${AT}","asksLeftAside":"${AT}",`
    expect(kept()).toContain(part)
    for (const old of ["", '"asksLeftAt":"soon","asksLeftAside":3,']) {
      expect(reopened(kept().replace(part, old)).home).toMatchObject({
        asksLeftAt: null,
        asksLeftAside: null,
        lookedAt: AT,
      })
    }
  })
})
