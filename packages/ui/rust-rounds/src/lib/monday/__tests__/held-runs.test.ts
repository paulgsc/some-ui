import type { AskedWhatIf } from "@rust-rounds/lib/monday/held-runs"
import { heldRuns } from "@rust-rounds/lib/monday/held-runs"
import { describe, expect, it } from "vitest"

const asked = (key: string, over: Partial<AskedWhatIf> = {}): AskedWhatIf => ({
  key,
  repo: "some-ui",
  base: "1".repeat(40),
  patch: "p",
  run: "r",
  ...over,
})
const ran = { status: 1, tail: "1 failed\n" }

describe("heldRuns (#4117)", () => {
  it("gives an unchanged what-if its last run, under the place it has now", () => {
    const held = [
      { ...asked("A/academy/1", { run: "other" }), ...ran },
      { ...asked("A/academy/2"), ...ran },
    ]
    expect(heldRuns([asked("A/academy/1")], held)).toEqual([
      { ...asked("A/academy/1"), ...ran },
    ])
  })

  it.each([
    ["repo", { repo: "server" }],
    ["base", { base: "2".repeat(40) }],
    ["patch", { patch: "q" }],
    ["command", { run: "s" }],
  ] as const)("runs one again whose %s changed", (_what, over) => {
    const held = [{ ...asked("A/academy/1"), ...ran }]
    expect(heldRuns([asked("A/academy/1", over)], held)).toEqual([])
  })

  it("holds none in a file that isn't a list of runs", () => {
    expect(heldRuns([asked("A/academy/1")], { "A/academy/1": ran })).toEqual([])
    expect(heldRuns([asked("A/academy/1")], undefined)).toEqual([])
  })
})
