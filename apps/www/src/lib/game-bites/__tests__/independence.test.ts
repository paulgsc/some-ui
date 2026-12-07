/**
 * Collecting game bites stands apart from rendering them (#2074; the owner,
 * 2026-12-07: the two layers "truly independent"). The lane a bite travels
 * on its way home (the recorder in `@some-ui/game-week`, this store, and
 * home-link's voice and live modules) reaches no rendering workspace, and
 * Takes' workspace only through its contract, so a change to how videos are
 * made can't reach a bite being said.
 *
 * What it may read from a rendering workspace is a leaf with no imports of
 * its own: `@some-ui/video-render/spoken-line` (how a take's line names a
 * spoken card) and `@some-ui/video-render/feedback` (an episode note's
 * categories). A type-only import is erased, so it is allowed.
 *
 * The walk parses each file with TypeScript and follows every value import
 * it can resolve inside this repository's sources (`@/`, relative paths,
 * and `@some-ui/game-week`'s own `src`). Another workspace is checked by
 * its specifier only, not followed: none of the ones the lane reaches
 * (`@some-ui/shared`, `core-utils`, `voice-capture`, `game-scenarios`,
 * `topik`) imports a rendering workspace today.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"
import { describe, expect, it } from "vitest"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../../../..")
const WWW_SRC = join(ROOT, "apps/www/src")
const GAME_WEEK_SRC = join(ROOT, "packages/ui/game-week/src")

/** The rendering workspaces, any of their paths. */
const RENDERING = /^@some-ui\/(video-render|video-motion|burn-ins)(\/|$)/u
/** The leaves the lane may read from a rendering workspace. */
const MAY_READ: ReadonlySet<string> = new Set([
  "@some-ui/video-render/spoken-line",
  "@some-ui/video-render/feedback",
])
/** Takes' workspace: its root carries its components and rendering. */
const SOUNDBITES_ROOT = "@some-ui/soundbites"

const isTest = (path: string): boolean =>
  /(^|\/)__tests__\/|\.test\.tsx?$/u.test(path)

const sources = (dir: string, keep: (name: string) => boolean): Array<string> =>
  readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/u.test(name) && keep(name) && !isTest(name))
    .map((name) => join(ROOT, dir, name))

/** Where the walk starts. */
const LANE: ReadonlyArray<string> = [
  ...sources("packages/ui/game-week/src", () => true),
  ...sources("apps/www/src/lib/game-bites", () => true),
  ...sources("apps/www/src/lib/home-link", (name) =>
    /^(voice|live)[^/]*\.ts$/u.test(name)
  ),
]

type Imported = { readonly from: string; readonly typeOnly: boolean }

/** Every module a source imports or re-exports, as TypeScript reads it. */
function importsOf(text: string): Array<Imported> {
  const file = ts.createSourceFile("x.tsx", text, ts.ScriptTarget.Latest)
  const found: Array<Imported> = []
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const typeOnly = ts.isImportDeclaration(node)
        ? node.importClause?.isTypeOnly === true
        : node.isTypeOnly
      found.push({ from: node.moduleSpecifier.text, typeOnly })
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const first = node.arguments.at(0)
      if (first !== undefined && ts.isStringLiteral(first))
        found.push({ from: first.text, typeOnly: false })
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

/** The source file a specifier names inside this repository, if the walk follows it. */
function resolved(from: string, importer: string): string | null {
  const base = from.startsWith("@/")
    ? join(WWW_SRC, from.slice(2))
    : from.startsWith(".")
      ? join(dirname(importer), from)
      : from === "@some-ui/game-week"
        ? join(GAME_WEEK_SRC, "index")
        : null
  if (base === null) return null
  return (
    ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
      .map((ext) => base + ext)
      .find((path) => /\.tsx?$/u.test(path) && existsSync(path)) ?? null
  )
}

/** Each rendering or Takes-root import reached from the lane, with the path to it. */
function reached(): {
  readonly walked: number
  readonly problems: Array<string>
} {
  const seen = new Set<string>()
  const problems: Array<string> = []
  const queue: Array<{ file: string; via: ReadonlyArray<string> }> = LANE.map(
    (file) => ({ file, via: [] })
  )
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const { file, via } = next
    if (seen.has(file)) continue
    seen.add(file)
    const chain = [...via, relative(ROOT, file)]
    for (const { from, typeOnly } of importsOf(readFileSync(file, "utf8"))) {
      if (typeOnly) continue
      if (
        (RENDERING.test(from) && !MAY_READ.has(from)) ||
        from === SOUNDBITES_ROOT
      )
        problems.push(`${chain.join(" → ")} imports ${from}`)
      const target = resolved(from, file)
      if (target !== null && !isTest(target))
        queue.push({ file: target, via: chain })
    }
  }
  return { walked: seen.size, problems }
}

describe("the game bite's lane", () => {
  const { walked, problems } = reached()

  it("is walked from the recorder, the store, and home-link's voice and live modules", () => {
    const named = LANE.map((file) => relative(ROOT, file))
    for (const file of [
      "packages/ui/game-week/src/lib/machine.ts",
      "apps/www/src/lib/game-bites/runtime.ts",
      "apps/www/src/lib/home-link/voice-out.ts",
      "apps/www/src/lib/home-link/live.ts",
    ])
      expect(named).toContain(file)
    // The walk follows the lane into what it imports, well past the lane.
    expect(walked).toBeGreaterThan(LANE.length)
  })

  it("reaches no rendering workspace and Takes only through its contract", () => {
    expect(problems).toEqual([])
  })

  it("reads every import shape, and nothing in a comment or a string", () => {
    expect(
      importsOf(
        [
          'import { a } from "@some-ui/video-render"',
          "import {\n  b,\n} from '@some-ui/burn-ins/game-card'",
          'import type { C } from "@some-ui/video-render"',
          "export type Ms = number",
          'export { d } from "@some-ui/soundbites"',
          'export * from "@some-ui/video-motion"',
          'import "./side-effect"',
          'const e = await import("@some-ui/video-motion/x")',
          '/** never import x from "@some-ui/video-render" */',
          'const f = `import ${"g"} from "@some-ui/burn-ins"`',
        ].join("\n")
      )
    ).toEqual([
      { from: "@some-ui/video-render", typeOnly: false },
      { from: "@some-ui/burn-ins/game-card", typeOnly: false },
      { from: "@some-ui/video-render", typeOnly: true },
      { from: "@some-ui/soundbites", typeOnly: false },
      { from: "@some-ui/video-motion", typeOnly: false },
      { from: "./side-effect", typeOnly: false },
      { from: "@some-ui/video-motion/x", typeOnly: false },
    ])
  })
})
