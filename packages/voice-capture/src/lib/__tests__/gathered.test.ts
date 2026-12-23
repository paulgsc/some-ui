/** @vitest-environment node */
import { describe, expect, it, vi } from "vitest"

import {
  gathered,
  missingSaid,
  NONE_MISSING,
} from "@voice-capture/lib/gathered"

describe("gathering takes' audio for a share", () => {
  it("asks home only for one that left this phone", async () => {
    const home = vi.fn(() => Promise.resolve(new Blob(["home"])))
    const from = gathered(home)
    const here = new Blob(["here"])
    expect(await from.audio("a", here, true)).toBe(here)
    expect(await from.audio("b", null, false)).toBeNull()
    expect(home).not.toHaveBeenCalled()
    expect(await from.audio("c", null, true)).not.toBeNull()
    expect(home.mock.calls).toEqual([["c"]])
    expect(from.missing()).toEqual(NONE_MISSING)
  })

  it("stops asking once home gave none twice in a row, and counts each it went without", async () => {
    const given = [null, new Blob(["x"]), null, null]
    const home = vi.fn(() => Promise.resolve(given.shift() ?? null))
    const from = gathered(home)
    for (const id of ["a", "b", "c", "d", "e", "f"])
      await from.audio(id, null, true)
    expect(home).toHaveBeenCalledTimes(4)
    expect(from.missing()).toEqual({ unreached: 5, none: 0 })
  })

  it("goes on past the ones home answers it has no sound for, a home restored from an older backup's newest", async () => {
    const home = vi.fn((id: string) =>
      Promise.resolve(id.startsWith("new") ? null : new Blob(["x"]))
    )
    const from = gathered(home, (id) => id.startsWith("new"))
    for (const id of ["new1", "new2", "new3"])
      expect(await from.audio(id, null, true)).toBeNull()
    expect(await from.audio("old", null, true)).not.toBeNull()
    expect(from.missing()).toEqual({ unreached: 0, none: 3 })
  })

  it("says how many, in the person's terms", () => {
    expect(missingSaid(NONE_MISSING)).toBeNull()
    expect(missingSaid({ unreached: 1, none: 0 })).toMatch(
      /^1 recording is on home/
    )
    expect(missingSaid({ unreached: 3, none: 0 })).toMatch(
      /^3 recordings are on home/
    )
    expect(missingSaid({ unreached: 0, none: 2 })).toBe(
      "Home has no sound for 2 recordings that left this phone, so they aren't in this copy."
    )
  })
})
