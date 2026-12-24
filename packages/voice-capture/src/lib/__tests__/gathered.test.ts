/** @vitest-environment node */
import { describe, expect, it, vi } from "vitest"

import {
  gathered,
  missingSaid,
  NONE_MISSING,
} from "@voice-capture/lib/gathered"

describe("gathering takes' audio for a share", () => {
  it("asks home for each this phone has no audio of now, and for no other (SHL1)", async () => {
    const home = vi.fn(() => Promise.resolve(new Blob(["home"])))
    const from = gathered(home)
    const here = new Blob(["here"])
    expect(await from.audio("a", here)).toBe(here)
    expect(home).not.toHaveBeenCalled()
    expect(await from.audio("c", null)).not.toBeNull()
    expect(home.mock.calls).toEqual([["c"]])
    expect(from.missing()).toEqual(NONE_MISSING)
  })

  it("asks home for one this phone couldn't read, and counts it if home gives none (SHL1)", async () => {
    const given = [new Blob(["home"]), null]
    const from = gathered(() => Promise.resolve(given.shift() ?? null))
    const broken = (): Promise<never> => Promise.reject(new Error("idb"))
    expect(await from.audio("a", broken())).not.toBeNull()
    expect(await from.audio("b", broken())).toBeNull()
    expect(from.missing()).toEqual({ unreached: 1, none: 0, unread: 0 })
  })

  it("stops asking once home gave none twice in a row, and counts each it went without", async () => {
    const given = [null, new Blob(["x"]), null, null]
    const home = vi.fn(() => Promise.resolve(given.shift() ?? null))
    const from = gathered(home)
    for (const id of ["a", "b", "c", "d", "e", "f"]) await from.audio(id, null)
    expect(home).toHaveBeenCalledTimes(4)
    expect(from.missing()).toEqual({ unreached: 5, none: 0, unread: 0 })
  })

  it("keeps one it couldn't read and home hasn't apart from one that isn't here: it can still be here (SHL1)", async () => {
    const from = gathered(
      () => Promise.resolve(null),
      () => true
    )
    await from.audio("broken", Promise.reject(new Error("idb")))
    await from.audio("gone", Promise.resolve(null))
    expect(from.missing()).toEqual({ unreached: 0, none: 1, unread: 1 })
    expect(missingSaid({ unreached: 0, none: 0, unread: 1 })).toBe(
      "1 recording couldn't be read on this phone just now, and home doesn't have it, so it isn't in this copy."
    )
  })

  it("goes on past the ones home answers it has no sound for, a home restored from an older backup's newest", async () => {
    const home = vi.fn((id: string) =>
      Promise.resolve(id.startsWith("new") ? null : new Blob(["x"]))
    )
    const from = gathered(home, (id) => id.startsWith("new"))
    for (const id of ["new1", "new2", "new3"])
      expect(await from.audio(id, null)).toBeNull()
    expect(await from.audio("old", null)).not.toBeNull()
    expect(from.missing()).toEqual({ unreached: 0, none: 3, unread: 0 })
  })

  it("says how many, in the person's terms", () => {
    expect(missingSaid(NONE_MISSING)).toBeNull()
    expect(missingSaid({ unreached: 1, none: 0, unread: 0 })).toMatch(
      /^1 recording couldn't be read on this phone or fetched/
    )
    expect(missingSaid({ unreached: 3, none: 0, unread: 0 })).toMatch(
      /^3 recordings couldn't be read on this phone or fetched/
    )
    expect(missingSaid({ unreached: 0, none: 2, unread: 0 })).toBe(
      "2 recordings aren't on this phone, and home has no sound for them, so they aren't in this copy."
    )
  })
})
