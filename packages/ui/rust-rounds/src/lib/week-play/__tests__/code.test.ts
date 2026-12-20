import { codeLanguageOf } from "@rust-rounds/lib/week-play/code"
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
