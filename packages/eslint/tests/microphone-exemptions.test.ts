/**
 * Who is let off the microphone's one owner (MIC7, #2377). `one-owner`'s
 * three rules keep a screen, or a test, from opening the microphone, running
 * a take or saying how one ended beside `@some-ui/voice-capture`; a line in
 * the code can switch each off. Every such line is counted here by file, so
 * a new one is a change to this list too, and one that goes lowers it.
 *
 * Three shapes count, in all this repo's code but the kit that owns the
 * microphone and the package that defines the rules: one of the rules named,
 * whatever the comment or config around it; `patternEmbedder(`, which lets a
 * workspace's runtime run the take's half (MIC7b); and a lint disable that
 * names no rule, which switches off every one. Repo guards runs this on every
 * pull request, since most extensions' own start no Node job.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { worktreeFiles } from "@eslint/git-tree.js"
import { expect, it } from "vitest"

const ROOT = fileURLToPath(new URL("../../../", import.meta.url))

const LET_OFF = [
  /one-owner\/no-(?:local-microphone|hand-written-microphone|local-take-words)\b/g,
  /\bpatternEmbedder\(/g,
  /(?:ox|es)lint-disable(?:-next-line|-line)?(?:[ \t]*(?:\*\/|--|$)|[ \t]+-)/gm,
]

/** The files each `patternEmbedder` call in `text` names, as it is written. */
const embeddersIn = (text: string): Array<string> =>
  [...text.matchAll(/\bpatternEmbedder\(([^)]*)\)/g)].map(([, files]) =>
    (files ?? "").replaceAll(/\s+/g, " ").trim()
  )

const timesIn = (text: string): number =>
  LET_OFF.reduce((sum, shape) => sum + (text.match(shape)?.length ?? 0), 0)

/**
 * Studio's Record runs a take of its own, from before the kit had one to
 * embed. Debt: these only fall, as its screens are rewritten (C3040).
 */
const STUDIO: Readonly<Record<string, number>> = {
  "packages/ui/soundbites/src/lib/studio/__tests__/studio.test.ts": 3,
  "packages/ui/soundbites/src/lib/studio/machine.ts": 1,
  "packages/ui/soundbites/src/lib/studio/runtime.ts": 1,
  "packages/ui/soundbites/src/lib/studio/words.ts": 1,
}

/**
 * Tests over a module that makes its own shelf as it is imported: each puts
 * the kit's shelf in memory under it, since jsdom has no IndexedDB, and
 * leaves the microphone the kit's.
 */
const SHELF_ONLY: Readonly<Record<string, number>> = {
  "apps/www/src/lib/home-link/__tests__/once-home-holds-it.test.ts": 1,
  "apps/www/src/lib/rust-rounds/__tests__/found-again.test.ts": 1,
  "apps/www/src/lib/scene-voice/runtime.test.ts": 1,
}

/** Let off as designed: neither runs a take beside the kit's. */
const OTHERWISE: Readonly<Record<string, number>> = {
  // Generated, with every rule off, as its generator writes it.
  "apps/www/src/routeTree.gen.ts": 1,
  // Its runtime embeds the kit's own pattern (MIC7b).
  "packages/ui/game-week/oxlint.config.ts": 1,
}

it("lets off these files, each as often as it says, and no other", () => {
  const found = Object.fromEntries(
    worktreeFiles(ROOT)
      .filter(
        (file) =>
          /\.(?:[cm]?[jt]sx?|jsonc?)$/.test(file) &&
          !/^packages\/(?:eslint|voice-capture)\//.test(file)
      )
      .map(
        (file) =>
          [file, timesIn(readFileSync(join(ROOT, file), "utf8"))] as const
      )
      .filter(([, times]) => times > 0)
  )
  expect(found).toEqual({ ...STUDIO, ...SHELF_ONLY, ...OTHERWISE })
})

it("lets Game Week's runtime alone embed the pattern, and no more of its files", () => {
  const config = readFileSync(
    join(ROOT, "packages/ui/game-week/oxlint.config.ts"),
    "utf8"
  )
  expect(embeddersIn(config)).toEqual(['["src/lib/runtime.ts"]'])
})

it("counts each shape that lets a file off, and no other disable", () => {
  for (const text of [
    "// oxlint-disable-next-line one-owner/no-local-microphone -- why",
    '"one-owner/no-local-take-words": "off"',
    'patternEmbedder(["src/lib/runtime.ts"])',
    "/* eslint-disable */",
    "// oxlint-disable-next-line -- why",
    "// oxlint-disable-next-line - why",
    "x() // oxlint-disable-line\ny()",
  ])
    expect(timesIn(text), text).toBe(1)
  expect(timesIn("// oxlint-disable-next-line no-console -- why")).toBe(0)
})
