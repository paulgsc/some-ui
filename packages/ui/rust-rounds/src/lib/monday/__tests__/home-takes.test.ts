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
  essayWaits,
  homeCommit,
  homeTakes,
  noTypeScript,
  PHONES_INDEX,
  renderCommit,
  weekMayHold,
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
    expect(homeTakes(HOME, now)).toEqual({ may: true })
    for (const [commit, read] of [
      [HOME, reading('"rust-week/2"')],
      ["b".repeat(40), now],
      [null, now],
      [HOME, (): ReturnType<ReadFile> => ({ kind: "no-clone" })],
    ] as const)
      expect(homeTakes(commit, read).may).toBe(false)
  })

  it("waits for its first week too, and is loud from it", () => {
    const open = { may: true } as const
    const shut = { may: false, why: "home is old" } as const
    expect(weekMayHold(REAL_CODE_FROM, open).may).toBe(false)
    expect(weekMayHold(TYPESCRIPT_FROM, open)).toEqual(open)
    expect(weekMayHold(READINGS_FROM, open)).toEqual(open)
    expect(weekMayHold(TYPESCRIPT_FROM, shut)).toEqual(shut)
    expect(noTypeScript(TYPESCRIPT_FROM, shut)).toEqual([
      `NO TYPESCRIPT IN ${TYPESCRIPT_FROM}: home is old`,
    ])
    expect(noTypeScript(TYPESCRIPT_FROM, open)).toEqual([])
    expect(noTypeScript(REAL_CODE_FROM, shut)).toEqual([])
    expect(noTypeScript(null, shut)).toEqual([])
  })
})

describe("whether home can draw its essay (C3039)", () => {
  const release = (image: string): string =>
    JSON.stringify({ services: { render: { image }, www: { image: "x" } } })
  const only =
    (text: string): ReadFile =>
    () => ({ kind: "file", text })

  it("reads the commit home's render image is built from", () => {
    const image = `pgathondu/render:${HOME}@sha256:${"0".repeat(64)}`
    expect(renderCommit("main", only(release(image)))).toBe(HOME)
    for (const text of [release("pgathondu/render:latest"), "{}", "no"])
      expect(renderCommit("main", only(text))).toBeNull()
    expect(renderCommit("main", () => ({ kind: "no-clone" }))).toBeNull()
  })

  it("says so unless that build reads a TypeScript week", () => {
    expect(
      essayWaits(HOME, only('export const TYPESCRIPT_FROM = "2027-w01"'))
    ).toBeNull()
    expect(essayWaits(HOME, only("export const READINGS_FROM"))).toMatch(
      /from before TypeScript$/
    )
    expect(essayWaits(null, only(""))).not.toBeNull()
    expect(essayWaits(HOME, () => ({ kind: "no-commit" }))).not.toBeNull()
  })
})
