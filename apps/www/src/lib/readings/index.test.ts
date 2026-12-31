import { describe, expect, it } from "vitest"

import type { DeskSeen } from "@/lib/auth/desk/runtime"
import type { Reading, Step } from "@/lib/readings"
import {
  byMark,
  listOf,
  openingOf,
  READINGS,
  READINGS_WORDS,
} from "@/lib/readings"
import type { Asked } from "@/lib/readings/asked"
import type { MarksSeen } from "@/lib/readings/marks"
import { isReadingName } from "@/lib/readings/marks"

const PAIRED: DeskSeen = { kind: "paired", expiresAt: 1 }
const NOT_PAIRED = [
  "reading",
  "unread",
  "unpaired",
  "none-here",
] as const satisfies ReadonlyArray<DeskSeen["kind"]>

/** A home that keeps marks, with none on anything. */
const NO_MARKS: MarksSeen = {
  kind: "known",
  read: new Set(),
  saved: new Set(),
}

const stepsOf = (
  reading: Reading,
  desk: DeskSeen,
  marks: MarksSeen
): ReadonlyArray<Step> => {
  const opening = openingOf(reading, desk, marks)
  return opening.kind === "steps" ? opening.steps : []
}

const commandsOf = (desk: DeskSeen): ReadonlyArray<string> =>
  READINGS.flatMap((reading) =>
    stepsOf(reading, desk, NO_MARKS).map(({ command }) => command)
  )

/** A page the machine may lack, whether or not one is listed now. */
const COMMIT = "0123456789abcdef0123456789abcdef01234567"
const BROUGHT: Reading = {
  kind: "page",
  name: "a-page",
  from: { repo: "dotfiles", commit: COMMIT, path: "readings/a-page.typ" },
  title: "A page",
  covers: "What a page covers.",
}

/** The one source a command may name: a file of a public repository of the owner's, at a commit in full. */
const SOURCE =
  / (dotfiles|some-ui|server)@[0-9a-f]{40}:[a-z0-9][a-z0-9/-]*\.typ$/

describe("the readings' commands", () => {
  it("are each one plain command: nothing joined, quoted or put in a file, and no address, host or key", () => {
    const steps = [...READINGS, BROUGHT].flatMap((reading) =>
      stepsOf(reading, PAIRED, NO_MARKS)
    )
    expect(steps.length).toBeGreaterThan(READINGS.length)
    for (const { command } of steps) {
      // Words and single spaces: no `;`, `&`, `|`, `(`, `$`, `>`, quote or newline.
      expect(command).toMatch(/^reading( [a-z0-9@:./-]+)+$/)
      const rest = command.replace(SOURCE, "")
      expect(rest).toMatch(/^reading( [a-z0-9-]+)+$/)
      expect(rest).not.toMatch(/token|secret|\bkey\b|[0-9a-f]{7,}/)
    }
  })

  it("save a page the machine may lack, then open it, until it is saved", () => {
    const [save, open, ...more] = stepsOf(BROUGHT, PAIRED, NO_MARKS)
    expect(more).toEqual([])
    expect(save).toMatchObject({
      command: `reading get a-page dotfiles@${COMMIT}:readings/a-page.typ`,
      writes: "page",
    })
    expect(open).toMatchObject({
      command: "reading a-page",
      writes: "blank-if-none",
    })
    const has = new Set(["a-page"])
    // One marked read was there to be read.
    for (const marks of [
      { ...NO_MARKS, saved: has },
      { ...NO_MARKS, read: has },
      { ...NO_MARKS, read: has, saved: null },
    ])
      expect(stepsOf(BROUGHT, PAIRED, marks)).toEqual([open])
    // Never taken as saved while home doesn't say.
    for (const marks of [
      { ...NO_MARKS, saved: null },
      { kind: "unread" },
      { kind: "none-here" },
      { kind: "reading" },
    ] as const)
      expect(stepsOf(BROUGHT, PAIRED, marks)).toEqual([save, open])
  })

  it("bring a page from a file named plainly, at a commit in full", () => {
    // Both go into the command as they are.
    for (const reading of [...READINGS, BROUGHT]) {
      if (reading.kind !== "page" || reading.from === null) continue
      expect(reading.from.path).toMatch(/^[a-z0-9][a-z0-9/-]*\.typ$/)
      expect(reading.from.commit).toMatch(/^[0-9a-f]{40}$/)
    }
  })

  it("hold a page's name as `reading` takes it, each once", () => {
    const names = READINGS.flatMap((reading) =>
      reading.kind === "page" ? [reading.name] : []
    )
    // Home keeps no mark under another shape of name, and answers 422.
    for (const name of names) expect(isReadingName(name)).toBe(true)
    // `reading`'s own words, which open no page of theirs, and its weeks'.
    for (const taken of ["get", "week", "pair", "practice", "stop", "drafts"])
      expect(names).not.toContain(taken)
    for (const name of names) expect(name).not.toMatch(/^\d{4}-w\d\d$/)
    expect(new Set(names).size).toBe(names.length)
  })

  it("offer the week's only once home says a desk is paired", () => {
    expect(commandsOf(PAIRED)).toContain("reading week")
    for (const kind of NOT_PAIRED) {
      expect(commandsOf({ kind })).not.toContain("reading week")
      // The pages never wait on it.
      expect(commandsOf({ kind })).toHaveLength(commandsOf(PAIRED).length - 1)
    }
  })

  it("never ask the owner to pair", () => {
    const { copy, marks, said, step, outcomes, ...others } = READINGS_WORDS
    const lines = Object.values(others).filter(
      (line) => typeof line === "string"
    )
    for (const line of [
      ...lines,
      ...Object.values(outcomes),
      ...Object.values(said),
      copy("x", "y"),
      step(1, 2),
      marks("x", "y"),
    ])
      expect(line).not.toMatch(/pair (it|your|this)|settings/i)
  })
})

it("a name home takes is short, lowercase and plain", () => {
  // The same names as paulgsc/server's `reading_mark_repo` holds its rule to.
  for (const name of ["quickfire", "desk", "2027-w01", "a", "a".repeat(64)])
    expect(isReadingName(name)).toBe(true)
  for (const name of [
    "",
    "-a",
    "Desk",
    "a b",
    "a_b",
    "a/b",
    "../a",
    "a.typ",
    "a\n",
    "é",
    "a".repeat(65),
  ])
    expect(isReadingName(name)).toBe(false)
})

/** What home says of one thing said; `of` is what came of it. */
const said = (note: string, answer: Asked["answer"]): Asked => ({
  note,
  saidAt: "2027-01-05T18:00:00Z",
  answer,
})
const AT = { at: "2027-01-06T10:20:00Z" }
const WRITTEN = said("n1", {
  ...AT,
  outcome: "written",
  page: { title: "Closures", covers: "What one holds." },
})

describe("the one list", () => {
  it("holds each reading written, the newest first, before those on the machine, and nothing else said", () => {
    const [first, ...others] = listOf([
      said("n3", null),
      WRITTEN,
      said("n4", { ...AT, outcome: "none" }),
      said("n5", { ...AT, outcome: "refused", about: "C++", why: "No." }),
    ])
    const asked: Reading = {
      kind: "asked",
      name: "n1",
      title: "Closures",
      covers: "What one holds.",
    }
    expect(first).toEqual(asked)
    expect(others).toEqual(READINGS)
    // It opens here, whatever home says of a desk.
    for (const kind of NOT_PAIRED)
      expect(openingOf(asked, { kind }, NO_MARKS)).toEqual({
        kind: "here",
        name: "n1",
      })
  })

  it("loses only what home says was read", () => {
    const all = listOf([WRITTEN])
    const read = new Set(["quickfire", "n1", "a-page-since-taken-out"])
    const { listed, read: gone } = byMark(all, {
      kind: "known",
      read,
      saved: null,
    })
    expect(gone.map(({ name }) => name)).toEqual(["n1", "quickfire"])
    expect(listed).toHaveLength(all.length - 2)
    for (const kind of ["reading", "unread", "none-here"] as const)
      expect(byMark(all, { kind })).toEqual({ listed: all, read: [] })
  })
})
