/**
 * One table says where a record is kept (#4348, C2980): core-utils'
 * `record-place.ts`. This fails a words table, or a screen, that says a place
 * of its own: a whole string that is one ("On home", "On home since …",
 * "On this phone, going home"). A sentence about what an act did, or where a
 * whole lane's record stands, isn't a record's place and isn't matched. Those
 * that match and aren't one are named here with what they say instead.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { worktreeFiles } from "@eslint/git-tree.js"
import { expect, it } from "vitest"

const ROOT = fileURLToPath(new URL("../../../", import.meta.url))
const TABLE = "packages/core-utils/src/lib/record-place.ts"

/** A string that is a record's place, or opens with one. */
const PLACE =
  /(["'`])(?:(?:Only |Kept )?on (?:home|this phone)(?: and this phone)?(?: since \$\{[^}]*\})?(?:[;,] [^."'`]*)?|Sent home, [^"'`]*)\1/i

/** What each says that isn't where one record is. */
const OTHERWISE: Readonly<Record<string, string>> = {
  "apps/www/src/lib/episodes-feed/words.ts":
    "How far an episode is: being made, on home, on YouTube.",
  "apps/www/src/lib/studio-index/words.ts":
    "Every place a feed's work is kept, several at once.",
  "apps/www/src/lib/home-link/words.ts":
    "How a whole lane stands with home in Settings, Home, over its counts.",
  "apps/www/src/lib/journey/index.ts": "A step's heading in the journey.",
  "apps/www/src/lib/my-data/words.ts":
    "The count of all home keeps, whatever this phone has too.",
  "packages/ui/rust-rounds/src/lib/week-play/words.ts":
    "A heading over the weeks home keeps.",
  "packages/ui/topik/src/lib/topik/read-aloud/set-words/index.ts":
    "A heading over the word sets here, beside home's.",
  "packages/ui/leetype/src/components/session-file-picker/index.tsx":
    "A list's name for a screen reader.",
}

it("is said by no table but the one (C2980)", () => {
  const found = worktreeFiles(ROOT, ["apps/www/src", "packages"])
    .filter(
      (file) =>
        /\.tsx?$/.test(file) &&
        !/\.test\.|\/__tests__\/|\/tests\/|\/dist\//.test(file) &&
        file !== TABLE
    )
    .filter((file) =>
      readFileSync(join(ROOT, file), "utf8")
        .split("\n")
        .some((line) => !/^\s*(?:\/\/|\*|\/\*)/.test(line) && PLACE.test(line))
    )
  expect(found.sort()).toEqual(Object.keys(OTHERWISE).sort())
})

it("matches a place said on its own, and no sentence about an act", () => {
  for (const said of [
    '"On home"',
    '"Only on this phone"',
    "`On home since ${when}`",
    '"On this phone, going home"',
    '"Kept on this phone"',
    '"On home and this phone"',
  ])
    expect(PLACE.test(said), said).toBe(true)
  for (const said of [
    '"Set aside. It stays on this phone."',
    '"Clears finished sessions on this phone"',
    '"Kept on home. Up to date."'.replace("Kept", "All kept"),
  ])
    expect(PLACE.test(said), said).toBe(false)
})
