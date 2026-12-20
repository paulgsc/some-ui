import { fenced, handOffTitle } from "@core-utils/lib/hand-off"
import { describe, expect, it } from "vitest"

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
    expect(
      handOffTitle({ purpose: "partner", week: "2026-w52", ticket: "QM-311" })
    ).toBe("Rust Rounds: QM-311, to work through together")
  })
})
