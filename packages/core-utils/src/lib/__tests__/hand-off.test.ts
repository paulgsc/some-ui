import type { CopyState } from "@core-utils/lib/hand-off"
import {
  fenced,
  handOffTitle,
  runCopy,
  settleCopy,
  startCopy,
} from "@core-utils/lib/hand-off"
import { describe, expect, it, vi } from "vitest"

describe("fenced", () => {
  it("fences plain text in three backticks, its trailing newline dropped", () => {
    expect(fenced("let x = 1;\n", "rust")).toBe("```rust\nlet x = 1;\n```")
  })

  it("fences text holding a run of backticks in a longer one", () => {
    const text = "a ``` b ```` c"
    const out = fenced(text, "text")
    expect(out.startsWith("`````text\n")).toBe(true)
    expect(out.endsWith("\n`````")).toBe(true)
  })
})

describe("handOffTitle", () => {
  it("names each case", () => {
    expect(handOffTitle({ purpose: "tutor" })).toBe(
      "Rust Rounds: the log, for a tutor"
    )
    expect(handOffTitle({ purpose: "agent" })).toBe(
      "Study context for an agent"
    )
    expect(handOffTitle({ purpose: "card", about: "Rust" })).toBe(
      "Quickfire: a question about Rust"
    )
    expect(handOffTitle({ purpose: "partner", ticket: "QM-311" })).toBe(
      "Rust Rounds: QM-311, to work through together"
    )
  })
})

/**
 * The copy step both clipboard cases share: every order of a newer copy's
 * start against an older one's answer, copied or refused.
 */
describe("the copy step", () => {
  const idle: CopyState<string> = { kind: "idle", seq: 0, what: "log" }

  it("numbers each copy after the last", () => {
    const first = startCopy(idle, "log")
    expect(first).toEqual({ kind: "copying", seq: 1, what: "log" })
    expect(startCopy(first, "fix")).toEqual({
      kind: "copying",
      seq: 2,
      what: "fix",
    })
  })

  it("settles the copy under way, copied or refused with its text", () => {
    const copying = startCopy(idle, "log")
    expect(settleCopy(copying, { type: "copied", seq: 1 })).toEqual({
      kind: "copied",
      seq: 1,
      what: "log",
    })
    expect(
      settleCopy(copying, { type: "copyFailed", seq: 1, text: "the log" })
    ).toEqual({ kind: "failed", seq: 1, what: "log", text: "the log" })
  })

  it("leaves a copy as it is for a stale answer, or one already settled", () => {
    const second = startCopy(startCopy(idle, "log"), "fix")
    expect(settleCopy(second, { type: "copied", seq: 1 })).toBe(second)
    expect(
      settleCopy(second, { type: "copyFailed", seq: 1, text: "old" })
    ).toBe(second)
    const done = settleCopy(second, { type: "copied", seq: 2 })
    expect(settleCopy(done, { type: "copyFailed", seq: 2, text: "x" })).toBe(
      done
    )
  })

  it("tells what the clipboard answered, as a signal for its copy", async () => {
    const settle = vi.fn()
    runCopy(() => Promise.resolve(), 3, "text", settle)
    runCopy(() => Promise.reject(new Error("no")), 4, "text", settle)
    await Promise.resolve()
    await Promise.resolve()
    expect(settle).toHaveBeenCalledWith({ type: "copied", seq: 3 })
    expect(settle).toHaveBeenCalledWith({
      type: "copyFailed",
      seq: 4,
      text: "text",
    })
  })
})
