/**
 * The change-kind record (CLAUDE.md, "Two kinds of pull request"), as a pure
 * function over one commit message. `scripts/check-commit-trailers.ts` feeds
 * it the message being written (commit-msg hook) or each commit a PR adds.
 */

import {
  callIdsOf,
  siblingsOf,
  checkCommitTrailers,
  cleanCommitMessage,
  isBotIdentity,
} from "@eslint/commit-trailers.js"
import { describe, expect, it } from "vitest"

const msg = (...paragraphs: Array<string>): string => paragraphs.join("\n\n")
const coAuthor = "Co-Authored-By: Someone <someone@example.com>"

describe("checkCommitTrailers", () => {
  it("accepts a story whose kind sits with the other trailers", () => {
    expect(
      checkCommitTrailers(
        msg(
          "feat(x): a thing",
          "Why it exists.",
          `Change-Kind: story\n${coAuthor}`
        )
      )
    ).toEqual([])
  })

  it("accepts a defect with its promise and relations", () => {
    expect(
      checkCommitTrailers(
        msg(
          "fix(x): keep the place",
          [
            "Change-Kind: defect",
            "Promise: SS2 apps/www/src/lib/session-stop | stop-resume ordering, host",
            "Promise: JB1 apps/www/src/components/jobs apps/www/src/lib/jobs | leave and return, time away",
            "Relates: SS1 shares stop-resume ordering",
            "Siblings: apps/www/src/lib/session-resume, pnpm check:stays-put",
            "Relates: LA8 breaks",
            "Relates: JB1 widens",
            coAuthor,
          ].join("\n")
        )
      )
    ).toEqual([])
  })

  // TR1: a trailer reads every promise ID the repository declares, an area
  // prefix of one to eight letters and a number (Family: prefix length).
  describe("reads an area prefix of one to eight letters, as SFEED4's (TR1)", () => {
    const defect = (lines: Array<string>): string =>
      msg(
        "fix(x): y",
        [
          "Change-Kind: defect",
          ...lines,
          "Siblings: none, one port",
          coAuthor,
        ].join("\n")
      )
    const prefixes = Array.from({ length: 8 }, (_, i) =>
      "ABCDEFGH".slice(0, i + 1)
    )

    it.each(prefixes)("accepts %s4 in Promise: and Relates:", (prefix) => {
      const id = `${prefix}4`
      expect(
        checkCommitTrailers(
          defect([`Promise: ${id} a/b | series split`, `Relates: ${id} widens`])
        )
      ).toEqual([])
    })

    it.each(["ABCDEFGHI", ""])("refuses a prefix of %s", (prefix) => {
      const id = `${prefix}4`
      expect(
        checkCommitTrailers(
          defect([`Promise: ${id} a/b | timing`, `Relates: ${id} breaks`])
        )
      ).toEqual([
        { kind: "badPromise", value: `${id} a/b | timing` },
        { kind: "badRelates", value: `${id} breaks` },
      ])
    })
  })

  it("reports a missing kind, and a subject with no body", () => {
    expect(checkCommitTrailers(msg("feat(x): y", coAuthor))).toEqual([
      { kind: "missingKind" },
    ])
    expect(checkCommitTrailers("feat(x): y")).toEqual([{ kind: "missingKind" }])
  })

  it("names a kind cut off from the final paragraph by a blank line", () => {
    expect(
      checkCommitTrailers(msg("feat(x): y", "Change-Kind: story", coAuthor))
    ).toEqual([{ kind: "kindNotFinal" }])
  })

  it("rejects a value other than story or defect, and a second kind", () => {
    expect(
      checkCommitTrailers(msg("feat(x): y", "Change-Kind: feature"))
    ).toEqual([{ kind: "badKind", value: "feature" }])
    expect(
      checkCommitTrailers(msg("feat(x): y", "Change-Kind: Story"))
    ).toEqual([{ kind: "badKind", value: "Story" }])
    expect(
      checkCommitTrailers(
        msg("feat(x): y", "Change-Kind: story\nChange-Kind: defect")
      )
    ).toEqual([{ kind: "duplicateKind" }])
  })

  it("rejects a Promise or Relates line out of shape", () => {
    expect(
      checkCommitTrailers(
        msg(
          "fix(x): y",
          "Change-Kind: defect\nPromise: SS2 apps/www/src/lib/x\nSiblings: none, one port"
        )
      )
    ).toEqual([{ kind: "badPromise", value: "SS2 apps/www/src/lib/x" }])
    expect(
      checkCommitTrailers(
        msg(
          "fix(x): y",
          "Change-Kind: defect\nPromise: ss2 a/b | timing\nSiblings: none, one port"
        )
      )
    ).toEqual([{ kind: "badPromise", value: "ss2 a/b | timing" }])
    expect(
      checkCommitTrailers(
        msg("fix(x): y", "Change-Kind: defect\nRelates: SS1 shares")
      )
    ).toEqual([{ kind: "badRelates", value: "SS1 shares" }])
    expect(
      checkCommitTrailers(
        msg("fix(x): y", "Change-Kind: defect\nRelates: SS1 extends timing")
      )
    ).toEqual([{ kind: "badRelates", value: "SS1 extends timing" }])
  })

  it("keeps Promise and Relates in the final paragraph", () => {
    expect(
      checkCommitTrailers(
        msg("fix(x): y", "Promise: SS2 a/b | timing", "Change-Kind: defect")
      )
    ).toEqual([{ kind: "notFinal", key: "Promise" }])
  })

  it("asks a defect that declares a promise for the family it checked (C2455)", () => {
    const defect = (trailers: string): string =>
      msg(
        "fix(x): y",
        `Change-Kind: defect\nPromise: SS2 apps/www/src/a | ordering\n${trailers}`
      )
    expect(
      checkCommitTrailers(
        defect("Siblings: apps/www/src/b.tsx, packages/ui/shared/src/c/")
      )
    ).toEqual([])
    expect(
      checkCommitTrailers(
        defect(
          "Siblings: package.json, LICENSE, apps/www/src/routes/_dashboard/sessions/$sessionId.tsx"
        )
      )
    ).toEqual([])
    for (const value of [
      "/",
      ".",
      "./",
      "../some-ui/package.json",
      "/etc/x",
      "a//b",
    ])
      expect(checkCommitTrailers(defect(`Siblings: ${value}`))).toEqual([
        { kind: "badSiblings", value },
      ])
    expect(checkCommitTrailers(defect("Siblings: the car"))).toEqual([
      { kind: "badSiblings", value: "the car" },
    ])
    expect(
      checkCommitTrailers(defect("Siblings: pnpm check:stays-put"))
    ).toEqual([])
    expect(
      checkCommitTrailers(defect("Siblings: none, the only caller of the port"))
    ).toEqual([])
    expect(checkCommitTrailers(defect(""))).toEqual([
      { kind: "missingSiblings" },
    ])
    expect(checkCommitTrailers(defect("Siblings: none"))).toEqual([
      { kind: "badSiblings", value: "none" },
    ])
    expect(checkCommitTrailers(defect("Siblings: a/b\nSiblings: c/d"))).toEqual(
      [{ kind: "duplicateSiblings" }]
    )
    expect(
      checkCommitTrailers(
        msg("feat(x): y", "Change-Kind: story\nSiblings: apps/www/src/b.tsx")
      )
    ).toEqual([{ kind: "siblingsOnStory" }])
    expect(
      checkCommitTrailers(msg("fix(x): y", "Change-Kind: defect"))
    ).toEqual([])
  })

  it("reads a Siblings line as the paths and checks it names", () => {
    const m = (line: string): string =>
      msg(
        "fix(x): y",
        `Change-Kind: defect\nPromise: SS2 a/b | timing\n${line}`
      )
    expect(
      siblingsOf(m("Siblings: package.json, a/b/, pnpm check:stays-put"))
    ).toEqual([
      { kind: "path", path: "package.json" },
      { kind: "path", path: "a/b" },
      { kind: "check", script: "check:stays-put" },
    ])
    expect(siblingsOf(m("Siblings: none, one port"))).toEqual([])
    expect(siblingsOf(m("Siblings: the car"))).toEqual([])
  })

  it("reads a Call line as the ids of calls in docs/calls/ (ST37)", () => {
    expect(
      checkCommitTrailers(
        msg("feat(x): y", "Change-Kind: story\nCall: C13, C14")
      )
    ).toEqual([])
    expect(
      checkCommitTrailers(
        msg("feat(x): y", "Change-Kind: story\nCall: the icon")
      )
    ).toEqual([{ kind: "badCall", value: "the icon" }])
    expect(
      checkCommitTrailers(msg("feat(x): y", "Call: C1", "Change-Kind: story"))
    ).toEqual([{ kind: "notFinal", key: "Call" }])
    expect(
      callIdsOf(msg("feat(x): y", "Change-Kind: story\nCall: C13, C14"))
    ).toEqual(["C13", "C14"])
    expect(
      callIdsOf(msg("feat(x): y", "Call: C1", "Change-Kind: story"))
    ).toEqual([])
  })

  it("puts Relates with a defect, and allows Promise on a story", () => {
    expect(
      checkCommitTrailers(
        msg("feat(x): y", "Change-Kind: story\nRelates: SS1 breaks")
      )
    ).toEqual([{ kind: "relatesOnStory" }])
    expect(
      checkCommitTrailers(
        msg("feat(x): y", "Change-Kind: story\nPromise: SS2 a/b | timing")
      )
    ).toEqual([])
  })

  it("skips what commitlint skips: merges, reverts, reapplies, autosquash, version bumps", () => {
    for (const subject of [
      "Merge branch 'main' into claude/x",
      "Merge pull request #12 from a/b",
      "Merge remote-tracking branch 'origin/main' into x",
      "Merge tag 'v1.2.0'",
      "Automatic merge from main",
      "Auto-merged main into x",
      "Merged PR 42: a title",
      'Revert "feat(x): y"',
      'revert "feat(x): y"',
      'Reapply "feat(x): y"',
      "fixup! feat(x): y",
      "squash! feat(x): y",
      "amend! feat(x): y",
      "1.2.3",
      "chore: v2.0.0-rc.1 [skip ci]",
    ]) {
      expect(checkCommitTrailers(subject)).toEqual([])
    }
    for (const subject of ["feat(merge): Merge two lists", "chore: 1.2"])
      expect(checkCommitTrailers(subject)).toEqual([{ kind: "missingKind" }])
  })
})

describe("cleanCommitMessage", () => {
  it("drops comment lines and the scissors tail", () => {
    expect(
      cleanCommitMessage(
        "feat(x): y\n\nChange-Kind: story\n# Please enter the commit message\n# ------------------------ >8 ------------------------\ndiff --git a/x b/x\n"
      )
    ).toBe("feat(x): y\n\nChange-Kind: story")
  })
})

describe("isBotIdentity", () => {
  it("knows GitHub's app authors and nobody else", () => {
    expect(
      isBotIdentity(
        "github-actions[bot]",
        "41898282+github-actions[bot]@users.noreply.github.com"
      )
    ).toBe(true)
    expect(isBotIdentity("renovate[bot]", "bot@renovateapp.com")).toBe(true)
    expect(isBotIdentity("Claude", "noreply@anthropic.com")).toBe(false)
  })
})
