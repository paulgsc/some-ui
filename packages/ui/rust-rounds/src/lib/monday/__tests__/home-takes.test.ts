/**
 * Whether next week may hold TypeScript (RR41, #4475). The family: what the
 * mailbox says home runs (a commit, nothing, something else), what the
 * server's clone holds of it (its half, a home from before, no such commit,
 * no clone), and the week's date.
 */
import {
  READINGS_FROM,
  REAL_CODE_FROM,
  TYPESCRIPT_FROM,
} from "@rust-rounds/lib/formats/week-id"
import {
  holdsTypeScript,
  homeCommit,
  homeTakes,
  PHONES_INDEX,
} from "@rust-rounds/lib/monday/home-takes"
import type { ReadFile } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

const HOME = "a".repeat(40)
const reading =
  (text: string): ReadFile =>
  (repo, commit, path) =>
    repo === "paulgsc/server" &&
    commit === HOME &&
    path === "crates/db/rust_round/src/week.rs"
      ? { kind: "file", text }
      : { kind: "no-commit" }

describe("whether next week holds TypeScript", () => {
  it("reads the commit home says it runs", () => {
    expect(PHONES_INDEX.test("index-phones-20261224T090000000Z.json")).toBe(
      true
    )
    const note = { schema: "some-ui.routine-index/1", routine: "phones" }
    expect(homeCommit({ ...note, home: HOME, phones: [] })).toBe(HOME)
    expect(homeCommit({ ...note, home: "main" })).toBeNull()
    expect(homeCommit({ ...note, routine: "rust", home: HOME })).toBeNull()
  })

  it("takes it only from a home whose own code does", () => {
    const now = reading(
      'match language {\n\t"typescript" => Some(Self::TypeScript),'
    )
    expect(homeTakes(HOME, now)).toEqual({ takes: true })
    for (const [commit, read] of [
      [HOME, reading('"rust-week/2"')],
      ["b".repeat(40), now],
      [null, now],
      [HOME, (): ReturnType<ReadFile> => ({ kind: "no-clone" })],
    ] as const)
      expect(homeTakes(commit, read).takes).toBe(false)
  })

  it("waits for its first week too", () => {
    expect(holdsTypeScript(REAL_CODE_FROM, true)).toBe(false)
    expect(holdsTypeScript(TYPESCRIPT_FROM, true)).toBe(true)
    expect(holdsTypeScript(READINGS_FROM, true)).toBe(true)
    expect(holdsTypeScript(TYPESCRIPT_FROM, false)).toBe(false)
  })
})
