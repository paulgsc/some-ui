import { describe, expect, it } from "vitest"

import type { DeskSeen } from "@/lib/auth/desk/runtime"
import type { Reading } from "@/lib/readings"
import { openingOf, READINGS, READINGS_WORDS } from "@/lib/readings"

const PAIRED: DeskSeen = { kind: "paired", expiresAt: 1 }
const NOT_PAIRED = [
  "reading",
  "unread",
  "unpaired",
  "none-here",
] as const satisfies ReadonlyArray<DeskSeen["kind"]>

const commandsOf = (desk: DeskSeen): ReadonlyArray<string> =>
  READINGS.flatMap((reading) => {
    const opening = openingOf(reading, desk)
    return opening.kind === "command" ? [opening.command] : []
  })

/** A page the machine may lack, whether or not one is listed now. */
const COMMIT = "0123456789abcdef0123456789abcdef01234567"
const BROUGHT: Reading = {
  kind: "page",
  name: "a-page",
  from: { repo: "dotfiles", commit: COMMIT, path: "readings/a-page.typ" },
  title: "A page",
  covers: "What a page covers.",
}

/** The one address a command may name: the owner's public repositories'. */
const PUBLIC_REPO =
  /https:\/\/github\.com\/paulgsc\/(dotfiles|some-ui|server)\.git(?= )/g

describe("the readings' commands", () => {
  it("are one line each, with no address but a public repository's, no host or key, and any commit in full", () => {
    const brought = openingOf(BROUGHT, PAIRED)
    const commands = [
      ...commandsOf(PAIRED),
      ...(brought.kind === "command" ? [brought.command] : []),
    ]
    expect(commands).toHaveLength(READINGS.length + 1)
    for (const command of commands) {
      // One line of plain characters: nothing in it runs before it is read.
      expect(command).toMatch(/^[\x20-\x7e]+$/)
      expect(command).toBe(command.trim())
      const rest = command.replaceAll(PUBLIC_REPO, "")
      expect(rest).not.toMatch(/:\/\/|@|\.(com|net|org|dev|io|local)\b/i)
      expect(rest).not.toMatch(
        /\b\d{1,3}(\.\d{1,3}){3}\b|token|secret|\bkey\b/i
      )
      // One shorter than forty can come to name another commit.
      for (const [, commit] of command.matchAll(/\bR=(\S*?);/g))
        expect(commit).toMatch(/^[0-9a-f]{40}$/)
      expect(rest.replaceAll(/\b[0-9a-f]{40}\b/g, "")).not.toMatch(
        /\b(?=[a-f]*\d)[0-9a-f]{7,}\b/
      )
    }
  })

  it("bring a page that isn't there, never over one that is, and open it", () => {
    expect(openingOf(BROUGHT, { kind: "unpaired" })).toEqual({
      kind: "command",
      command: `(R=${COMMIT}; S=~/dev/server; D=~/readings/a-page; if [ -e $D/reading.typ ] || { { git -C $S cat-file -e $R 2>/dev/null || git -C $S -c gc.auto=0 -c maintenance.auto=false fetch -q --no-tags --no-write-fetch-head https://github.com/paulgsc/dotfiles.git $R; } && mkdir -p $D && git -C $S show "$R":readings/a-page.typ >|$D/.new && mv $D/.new $D/reading.typ; }; then reading a-page; else echo "Nothing was opened: the page couldn't be brought here."; fi)`,
    })
  })

  it("bring a page from a file named plainly, at a commit in full", () => {
    // Both go into the line as they are.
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
    for (const name of names) expect(name).toMatch(/^[a-z][a-z0-9-]*$/)
    // `reading`'s own words, which open no page of theirs.
    for (const taken of ["week", "pair", "practice", "stop"])
      expect(names).not.toContain(taken)
    expect(new Set(names).size).toBe(names.length)
  })

  it("offer the week's only once home says a desk is paired", () => {
    expect(commandsOf(PAIRED)).toContain("reading week")
    for (const kind of NOT_PAIRED) {
      expect(commandsOf({ kind })).not.toContain("reading week")
      // The pages never wait on it.
      expect(commandsOf({ kind })).toHaveLength(READINGS.length - 1)
    }
  })

  it("never ask the owner to pair", () => {
    const { copy, ...lines } = READINGS_WORDS
    for (const line of [...Object.values(lines), copy("x")])
      expect(line).not.toMatch(/pair (it|your|this)|settings/i)
  })
})
