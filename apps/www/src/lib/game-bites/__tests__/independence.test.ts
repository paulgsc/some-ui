/**
 * Collecting game bites stands apart from rendering them (#2074; the owner,
 * 2026-12-07: the two layers "truly independent"). The lane a bite travels
 * on its way home (the recorder in `@some-ui/game-week`, this store, and
 * home-link's voice and live modules) imports no rendering workspace, and
 * reaches Takes' words only through the contract, so a change to how
 * videos are made can't reach a bite being said. The one leaf it may read
 * is `@some-ui/video-render/spoken-line`, a pure parser of a take's line
 * with no imports of its own. A type-only import is erased, so it is
 * allowed.
 */
import { readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../../../..")

/** The rendering workspaces, any of their paths. */
const RENDERING = /^@some-ui\/(video-render|video-motion|burn-ins)(\/|$)/u
/** What the lane may read from a rendering workspace. */
const MAY_READ: ReadonlySet<string> = new Set([
  "@some-ui/video-render/spoken-line",
])
/** Takes' workspace: its root carries its components and rendering. */
const SOUNDBITES_ROOT = "@some-ui/soundbites"

const sources = (dir: string, keep: (name: string) => boolean): Array<string> =>
  readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/u.test(name) && keep(name))
    .filter((name) => !/(^|\/)__tests__\/|\.test\.tsx?$/u.test(name))
    .map((name) => join(dir, name))

const LANE: ReadonlyArray<string> = [
  ...sources("packages/ui/game-week/src", () => true),
  ...sources("apps/www/src/lib/game-bites", () => true),
  ...sources("apps/www/src/lib/home-link", (name) =>
    /^(voice|live)[^/]*\.ts$/u.test(name)
  ),
]

type Imported = { readonly from: string; readonly typeOnly: boolean }

/** Every module a file imports or re-exports, statically or dynamically. */
function importsOf(text: string): Array<Imported> {
  const found: Array<Imported> = []
  const statics =
    /\b(?:import|export)\s+(type\s+)?[^;'"]*?\bfrom\s+["']([^"']+)["']/gu
  // The optional `type` group is undefined at run time when absent.
  for (const [, type, from] of text.matchAll(statics))
    found.push({ from, typeOnly: Boolean(type) })
  for (const [, from] of text.matchAll(/\bimport\s*\(\s*["']([^"']+)["']/gu))
    found.push({ from, typeOnly: false })
  for (const [, from] of text.matchAll(/^\s*import\s+["']([^"']+)["']/gmu))
    found.push({ from, typeOnly: false })
  return found
}

const problems = (file: string): Array<string> =>
  importsOf(readFileSync(join(ROOT, file), "utf8")).flatMap(
    ({ from, typeOnly }) => {
      if (typeOnly) return []
      if (RENDERING.test(from) && !MAY_READ.has(from))
        return [`${file} imports ${from}`]
      if (from === SOUNDBITES_ROOT) return [`${file} imports ${from}`]
      return []
    }
  )

describe("the game bite's lane", () => {
  it("is read in full: the recorder, the store, and home-link's voice and live modules", () => {
    const named = LANE.map((file) => relative(ROOT, join(ROOT, file)))
    for (const file of [
      "packages/ui/game-week/src/lib/machine.ts",
      "apps/www/src/lib/game-bites/runtime.ts",
      "apps/www/src/lib/home-link/voice-out.ts",
      "apps/www/src/lib/home-link/live.ts",
    ])
      expect(named).toContain(file)
  })

  it("imports no rendering workspace and Takes only through its contract", () => {
    expect(LANE.flatMap(problems)).toEqual([])
  })

  it("would see a rendering import, typed or not", () => {
    expect(
      importsOf(
        [
          'import { a } from "@some-ui/video-render"',
          "import {\n  b,\n} from '@some-ui/burn-ins/game-card'",
          'import type { C } from "@some-ui/video-render"',
          'export { d } from "@some-ui/soundbites"',
          'const e = await import("@some-ui/video-motion")',
        ].join("\n")
      )
    ).toEqual([
      { from: "@some-ui/video-render", typeOnly: false },
      { from: "@some-ui/burn-ins/game-card", typeOnly: false },
      { from: "@some-ui/video-render", typeOnly: true },
      { from: "@some-ui/soundbites", typeOnly: false },
      { from: "@some-ui/video-motion", typeOnly: false },
    ])
  })
})
