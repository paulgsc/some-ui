/**
 * Who is let off the microphone's one owner (MIC7, #2377). `one-owner`'s
 * three rules keep a screen, or a test, from opening the microphone, running
 * a take or saying how one ended beside `@some-ui/voice-capture`; a line in
 * the code can switch each off. Every such line is counted here by file, so
 * a new one is a change to this list too, and one that goes lowers it.
 *
 * It counts each time a file names one of the rules, whatever the comment or
 * config around it, outside the kit that owns the microphone and the
 * package that defines the rules.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { worktreeFiles } from "@eslint/git-tree.js"
import { expect, it } from "vitest"

const ROOT = fileURLToPath(new URL("../../../", import.meta.url))

const RULE =
  /one-owner\/no-(?:local-microphone|hand-written-microphone|local-take-words)\b/g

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

it("lets off no file but these, and none more often than it says", () => {
  const found = Object.fromEntries(
    worktreeFiles(ROOT, ["apps", "packages", "extensions"])
      .filter(
        (file) =>
          /\.(?:[cm]?[jt]sx?|jsonc?)$/.test(file) &&
          !/^packages\/(?:eslint|voice-capture)\//.test(file)
      )
      .map(
        (file) =>
          [
            file,
            readFileSync(join(ROOT, file), "utf8").match(RULE)?.length ?? 0,
          ] as const
      )
      .filter(([, times]) => times > 0)
  )
  expect(found).toEqual({ ...STUDIO, ...SHELF_ONLY })
})
