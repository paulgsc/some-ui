/**
 * Collecting game bites stands apart from rendering them (#2074; the owner,
 * 2026-12-07: the two layers "truly independent"). The lane a bite travels
 * on its way home (the recorder in `@some-ui/game-week`, this store, and
 * home-link's voice and live modules) reaches no rendering workspace, and
 * Takes' workspace only through its contract, so a change to how videos are
 * made can't reach a bite being said.
 *
 * What it may read from a rendering workspace is a leaf, a module that
 * imports nothing (today `@some-ui/video-render/spoken-line`, `/feedback`
 * and `/opening`), so it reaches no rendering code. A type-only import is
 * erased, so it is allowed.
 *
 * The walk parses each file with TypeScript and follows every value import
 * it can resolve to source in this repository: relative paths, each
 * workspace's own path aliases (its `tsconfig.json` `paths`, as www's `@/`
 * and game-week's `@game-week/`), and every workspace package by its
 * `exports`, into its `src`. A specifier it can't resolve (a third-party
 * package, a workspace outside `packages/` and `apps/`) is checked by its
 * name only.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"
import { describe, expect, it } from "vitest"
import { z } from "zod"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../../../..")
/** The rendering workspaces, any of their paths. */
const RENDERING = /^@some-ui\/(video-render|video-motion|burn-ins)(\/|$)/u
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
function importsOf(text: string, name = "x.ts"): Array<Imported> {
  const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest)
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

type Workspace = {
  readonly dir: string
  readonly exports: Readonly<Record<string, unknown>>
  /** Its `tsconfig.json` `paths`, each resolved to a directory or file. */
  readonly paths: ReadonlyArray<readonly [string, string]>
}

const ManifestSchema = z.object({
  name: z.string(),
  exports: z.record(z.string(), z.unknown()).optional(),
})
const TsconfigSchema = z
  .object({
    compilerOptions: z
      .object({ paths: z.record(z.string(), z.array(z.string())).optional() })
      .optional(),
  })
  .optional()

/** Every workspace under `packages/` and `apps/`, by its package name. */
const WORKSPACES: ReadonlyMap<string, Workspace> = new Map(
  ["packages", "packages/ui", "apps"].flatMap((parent) =>
    readdirSync(join(ROOT, parent), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(ROOT, parent, entry.name))
      .filter((dir) => existsSync(join(dir, "package.json")))
      .map((dir): [string, Workspace] => {
        const manifest = ManifestSchema.parse(
          JSON.parse(readFileSync(join(dir, "package.json"), "utf8"))
        )
        const config = TsconfigSchema.parse(
          ts.readConfigFile(join(dir, "tsconfig.json"), (path) =>
            existsSync(path) ? readFileSync(path, "utf8") : undefined
          ).config
        )
        const paths = Object.entries(config?.compilerOptions?.paths ?? {})
          .flatMap(([alias, targets]) =>
            targets
              .slice(0, 1)
              .map((target) => [alias, join(dir, target)] as const)
          )
          // Exact aliases before a wildcard that would also take them.
          .sort(([a], [b]) => Number(a.endsWith("*")) - Number(b.endsWith("*")))
        return [manifest.name, { dir, exports: manifest.exports ?? {}, paths }]
      })
  )
)

/** The file a path names, as TypeScript would find it, or null. */
const fileAt = (base: string): string | null =>
  ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
    .map((ext) => base + ext)
    .find((path) => /\.tsx?$/u.test(path) && existsSync(path)) ?? null

/** The workspace a file belongs to: the one whose directory holds it. */
const workspaceOf = (file: string): Workspace | undefined =>
  [...WORKSPACES.values()]
    .filter(({ dir }) => file.startsWith(`${dir}/`))
    .sort((a, b) => b.dir.length - a.dir.length)[0]

/** A workspace package's entry, in its source: `exports` to `./src` as is, a built one to `src` by its name. */
function packageEntry(from: string): string | null {
  const match = /^(@[^/]+\/[^/]+)(\/.*)?$/u.exec(from)
  const name = match?.at(1)
  const sub = match?.at(2)
  const workspace = name === undefined ? undefined : WORKSPACES.get(name)
  if (workspace === undefined) return null
  const key = sub === undefined ? "." : `.${sub}`
  const target: unknown = workspace.exports[key]
  const named =
    typeof target === "string"
      ? target
      : typeof target === "object" && target !== null && "import" in target
        ? target.import
        : undefined
  if (typeof named === "string" && named.startsWith("./src/"))
    return fileAt(join(workspace.dir, named.replace(/\.tsx?$/u, "")))
  return fileAt(
    join(workspace.dir, "src", key === "." ? "index" : key.slice(2))
  )
}

/** The source file a specifier names inside this repository, if the walk follows it. */
function resolved(from: string, importer: string): string | null {
  if (from.startsWith(".")) return fileAt(join(dirname(importer), from))
  for (const [alias, target] of workspaceOf(importer)?.paths ?? []) {
    if (alias === from) return fileAt(target.replace(/\.tsx?$/u, ""))
    if (alias.endsWith("/*") && from.startsWith(alias.slice(0, -1)))
      return fileAt(target.replace(/\*$/u, from.slice(alias.length - 1)))
  }
  return packageEntry(from)
}

/** A module that imports nothing: a leaf of a rendering workspace reaches no rendering code. */
function isLeaf(from: string): boolean {
  const file = packageEntry(from)
  return (
    file !== null && importsOf(readFileSync(file, "utf8"), file).length === 0
  )
}

/** Each rendering or Takes-root import reached from the lane, with the path to it. */
function reached(): {
  readonly walked: ReadonlySet<string>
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
    for (const { from, typeOnly } of importsOf(
      readFileSync(file, "utf8"),
      file
    )) {
      if (typeOnly) continue
      if ((RENDERING.test(from) && !isLeaf(from)) || from === SOUNDBITES_ROOT)
        problems.push(`${chain.join(" → ")} imports ${from}`)
      const target = resolved(from, file)
      if (target !== null && !isTest(target))
        queue.push({ file: target, via: chain })
    }
  }
  return {
    walked: new Set([...seen].map((file) => relative(ROOT, file))),
    problems,
  }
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
    // The walk follows the lane across its own aliases and into other
    // workspaces' source: each of these is reached only that way.
    for (const deep of [
      "apps/www/src/lib/episode-feedback/model.ts",
      "packages/ui/rust-rounds/src/lib/formats/week.ts",
      "packages/game-scenarios/src/catalog.ts",
    ])
      expect(walked).toContain(deep)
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
