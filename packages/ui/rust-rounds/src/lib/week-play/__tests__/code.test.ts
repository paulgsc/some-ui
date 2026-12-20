import { codeLanguageOf } from "@rust-rounds/lib/week-play/code"
import { WEEK_WORDS } from "@rust-rounds/lib/week-play/words"
import { describe, expect, it } from "vitest"

describe("codeLanguageOf (RR32)", () => {
  it.each([
    ["apps/servers/file_host/src/handlers/clock.rs", "rust"],
    ["apps/www/src/lib/clock/signals-home.ts", "typescript"],
    ["apps/www/src/components/clock/index.tsx", "typescript"],
    ["crates/x/build.RS", "rust"],
    ["native/ring.h", "c"],
    ["native/ring.cpp", "cpp"],
    ["Cargo.toml", "typescript"],
    [".github/workflows/pr.yml", "typescript"],
    ["Makefile", "typescript"],
    [".rs", "typescript"],
  ])("reads %s as %s", (path, language) => {
    expect(codeLanguageOf(path)).toBe(language)
  })
})

describe("where a ticket's real code is", () => {
  const { where } = WEEK_WORDS.flow.code
  it("names the repo, the file, its lines and the commit's first seven digits", () => {
    expect(
      where("server", "src/clock.rs", [88, 104], "1afd7030d2be8bc47f742b75")
    ).toBe("server · src/clock.rs · lines 88–104 · at 1afd703")
    expect(where("some-ui", "a.ts", [5, 5], "26dc0c969f32")).toBe(
      "some-ui · a.ts · line 5 · at 26dc0c9"
    )
  })
})
