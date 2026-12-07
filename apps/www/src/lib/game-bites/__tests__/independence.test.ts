/**
 * Collecting game bites stands apart from rendering them (#2074; the owner,
 * 2026-12-07: the two layers "truly independent"). The lane a bite travels
 * on its way home (the recorder in `@some-ui/game-week`, this store, and
 * home-link's voice and live modules) reaches no rendering workspace, and
 * enters Takes' workspace only at its contract, so a change to how videos are
 * made can't reach a bite being said.
 *
 * What it may read from a rendering workspace is named here (`MAY_READ`),
 * each a module that imports nothing, so both the choice and its shape are
 * reviewed: today video-render's `spoken-line` (how a take's line names a
 * spoken card), `feedback` (an episode note's categories) and `opening` (the
 * most questions an opening asks, which Rust Rounds' week holds). A
 * type-only import is erased, so it is allowed.
 *
 * The walk parses each file with TypeScript and reads what it loads: import
 * and export declarations, `import()`, `import x = require()`,
 * `import.meta.glob()` and `new URL(…, import.meta.url)`. It follows each to
 * source in this repository, through symlinks to the real file: relative
 * paths, each workspace's own path aliases (its `tsconfig.json` `paths`, as
 * www's `@/` and game-week's `@game-week/`), and every workspace in
 * `pnpm-workspace.yaml` by its `exports`, into its `src`. What it reaches is
 * judged by the file it resolves to, so a relative path into a rendering
 * workspace counts as an import of it, and so does a glob, a worker URL or a
 * computed `import()` whose fixed part points into one. A specifier naming a
 * workspace or alias that it can't resolve fails, unless it is an asset
 * (JSON, CSS, media, fonts, `?raw` or `?url`) or a Vite virtual module.
 * Third-party packages are not followed.
 */
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"
import { describe, expect, it } from "vitest"
import { z } from "zod"

const ROOT = realpathSync(
  join(dirname(fileURLToPath(import.meta.url)), "../../../../../..")
)
/** The rendering workspaces, any of their paths. */
const RENDERING = /^@some-ui\/(video-render|video-motion|burn-ins)(\/|$)/u
/** Their directories, so a path into one by any route is seen. */
const RENDERING_DIRS: ReadonlyArray<string> = [
  "packages/video-render/",
  "packages/video-motion/",
  "packages/ui/burn-ins/",
]
/** The rendering modules the lane may read, each one that imports nothing. */
const MAY_READ: ReadonlySet<string> = new Set([
  "packages/video-render/src/spoken-line.ts",
  "packages/video-render/src/feedback.ts",
  "packages/video-render/src/opening.ts",
])
/** Takes' workspace, which the lane enters only at its contract. */
const SOUNDBITES_DIR = "packages/ui/soundbites/"
const SOUNDBITES_CONTRACT = "packages/ui/soundbites/src/contract.ts"
/** What the walk can't follow and needn't: assets and Vite's virtual modules. */
const NOT_CODE =
  /\.(json|css|md|svg|png|jpe?g|webp|gif|mp3|wav|ogg|woff2?|ttf|otf)(\?.*)?$|\?(raw|url)$|^virtual:/u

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

type Imported = {
  readonly from: string
  readonly typeOnly: boolean
  /** A pattern (a glob, a worker URL, a computed `import()`): judged by its fixed part, never followed. */
  readonly pattern: boolean
}

const isImportMeta = (node: ts.Node): boolean =>
  ts.isMetaProperty(node) &&
  node.keywordToken === ts.SyntaxKind.ImportKeyword &&
  node.name.text === "meta"

/** The text a template fixes before its first substitution. */
const fixedPart = (node: ts.Expression): string | null =>
  ts.isStringLiteralLike(node)
    ? node.text
    : ts.isTemplateExpression(node)
      ? node.head.text
      : null

/** Every module a source loads, as TypeScript reads it. */
function importsOf(text: string, name = "x.ts"): Array<Imported> {
  const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest)
  const found: Array<Imported> = []
  const module = (from: string, typeOnly = false): void => {
    found.push({ from, typeOnly, pattern: false })
  }
  const pattern = (from: string): void => {
    found.push({ from, typeOnly: false, pattern: true })
  }
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      module(
        node.moduleSpecifier.text,
        ts.isImportDeclaration(node)
          ? node.importClause?.isTypeOnly === true
          : node.isTypeOnly
      )
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      ts.isStringLiteralLike(node.moduleReference.expression)
    ) {
      module(node.moduleReference.expression.text, node.isTypeOnly)
    } else if (ts.isCallExpression(node)) {
      const first = node.arguments.at(0)
      const callee = node.expression
      if (callee.kind === ts.SyntaxKind.ImportKeyword && first !== undefined) {
        // A plain string or a template with no substitution is a module;
        // a computed one, which Vite also bundles, is judged by its fixed part.
        if (ts.isStringLiteralLike(first)) module(first.text)
        else pattern(fixedPart(first) ?? "")
      } else if (
        ts.isPropertyAccessExpression(callee) &&
        callee.name.text === "glob" &&
        isImportMeta(callee.expression) &&
        first !== undefined
      ) {
        const globs = ts.isArrayLiteralExpression(first)
          ? [...first.elements]
          : [first]
        for (const glob of globs) pattern(fixedPart(glob) ?? "")
      }
    } else if (
      ts.isNewExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "URL"
    ) {
      const target = node.arguments?.at(0)
      const base = node.arguments?.at(1)
      if (
        target !== undefined &&
        base !== undefined &&
        ts.isPropertyAccessExpression(base) &&
        base.name.text === "url" &&
        isImportMeta(base.expression)
      )
        pattern(fixedPart(target) ?? "")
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

/** The directories `pnpm-workspace.yaml`'s `packages` globs name: `*` one level, `**` any depth. */
function workspaceDirs(): Array<string> {
  const yaml = readFileSync(join(ROOT, "pnpm-workspace.yaml"), "utf8")
  const list = yaml.split(/^\S.*:\s*$/mu)[1] ?? ""
  const globs = [...list.matchAll(/^\s+-\s+"?([^"\n]+?)"?\s*$/gmu)].map(
    ([, glob]) => glob
  )
  const below = (dir: string): Array<string> =>
    readdirSync(join(ROOT, dir), { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isDirectory() && !["node_modules", "dist"].includes(entry.name)
      )
      .map((entry) => join(dir, entry.name))
  const deep = (dir: string): Array<string> =>
    below(dir).flatMap((child) => [child, ...deep(child)])
  return globs
    .filter((glob) => !glob.startsWith("!"))
    .flatMap((glob) =>
      glob.endsWith("/**")
        ? deep(glob.slice(0, -3))
        : glob.endsWith("/*")
          ? below(glob.slice(0, -2))
          : [glob]
    )
    .map((dir) => join(ROOT, dir))
    .filter((dir) => existsSync(join(dir, "package.json")))
}

/** Every workspace in `pnpm-workspace.yaml`, by its package name. */
const WORKSPACES: ReadonlyMap<string, Workspace> = new Map(
  workspaceDirs().map((dir): [string, Workspace] => {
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
        targets.slice(0, 1).map((target) => [alias, join(dir, target)] as const)
      )
      // Exact aliases before a wildcard that would also take them.
      .sort(([a], [b]) => Number(a.endsWith("*")) - Number(b.endsWith("*")))
    return [manifest.name, { dir, exports: manifest.exports ?? {}, paths }]
  })
)

/** The real file a path names, as TypeScript would find it (`.js` naming its `.ts` too), or null. */
function fileAt(base: string): string | null {
  const stem = base.replace(/\.jsx?$/u, "")
  const found = [
    base,
    ...[".ts", ".tsx", "/index.ts", "/index.tsx"].map((ext) => stem + ext),
  ].find((path) => /\.tsx?$/u.test(path) && existsSync(path))
  return found === undefined ? null : realpathSync(found)
}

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

/** The directory or file a pattern's fixed part names, through the importer's aliases, or null. */
function placeOf(text: string, importer: string): string | null {
  // A glob's fixed part ends at its first wildcard.
  const fixed = text.replace(/[*?[{].*$/su, "")
  if (fixed.startsWith(".") || fixed.startsWith("/"))
    return relative(
      ROOT,
      join(fixed.startsWith("/") ? ROOT : dirname(importer), fixed)
    )
  for (const [alias, target] of workspaceOf(importer)?.paths ?? [])
    if (alias.endsWith("/*") && fixed.startsWith(alias.slice(0, -1)))
      return relative(
        ROOT,
        target.replace(/\*$/u, fixed.slice(alias.length - 1))
      )
  const name = /^(@[^/]+\/[^/]+)/u.exec(fixed)?.at(1)
  const workspace = name === undefined ? undefined : WORKSPACES.get(name)
  return workspace === undefined ? null : relative(ROOT, workspace.dir)
}

/** Whether a pattern could load code from rendering or Takes: its place holds one, or lies in one. */
function patternRefusal(fixed: string, importer: string): string | null {
  const place = placeOf(fixed, importer)
  if (place === null) return null
  const guarded = [...RENDERING_DIRS, SOUNDBITES_DIR]
  const near = (dir: string): boolean =>
    `${place}/`.startsWith(dir) || dir.startsWith(`${place}/`) || place === ""
  return guarded.some(near) ? `loads a pattern into ${place} (${fixed})` : null
}

/** Whether a specifier names a workspace, or an alias of the importer's, as source the walk should find. */
function namesOurs(from: string, importer: string): boolean {
  if (NOT_CODE.test(from)) return false
  if (from.startsWith(".")) return true
  const aliases = workspaceOf(importer)?.paths ?? []
  if (
    aliases.some(([alias]) =>
      alias.endsWith("/*")
        ? from.startsWith(alias.slice(0, -1))
        : alias === from
    )
  )
    return true
  const name = /^(@[^/]+\/[^/]+)/u.exec(from)?.at(1)
  return name !== undefined && WORKSPACES.has(name)
}

/** Why an import the lane makes is refused, or null. */
function refusal(
  from: string,
  target: string | null,
  importer: string
): string | null {
  if (target === null)
    return RENDERING.test(from) || from === "@some-ui/soundbites"
      ? `imports ${from}, which the walk can't find`
      : null
  if (
    RENDERING_DIRS.some((dir) => target.startsWith(dir)) &&
    !MAY_READ.has(target)
  )
    return `imports ${from} (${target})`
  if (
    target.startsWith(SOUNDBITES_DIR) &&
    !importer.startsWith(SOUNDBITES_DIR) &&
    target !== SOUNDBITES_CONTRACT
  )
    return `enters Takes' workspace past its contract (${target})`
  return null
}

/** Each rendering import, or entry to Takes past its contract, reached from the lane, with the path to it. */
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
    const at = relative(ROOT, file)
    for (const { from, typeOnly, pattern } of importsOf(
      readFileSync(file, "utf8"),
      file
    )) {
      if (typeOnly) continue
      if (pattern) {
        const why = patternRefusal(from, file)
        if (why !== null) problems.push(`${chain.join(" → ")} ${why}`)
        continue
      }
      const found = resolved(from, file)
      const target = found === null ? null : relative(ROOT, found)
      const why = refusal(from, target, at)
      if (why !== null) problems.push(`${chain.join(" → ")} ${why}`)
      else if (found === null && namesOurs(from, file))
        problems.push(
          `${chain.join(" → ")} imports ${from}, which the walk can't find`
        )
      if (found !== null && !isTest(found))
        queue.push({ file: found, via: chain })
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

  it("reads from rendering only modules that import nothing", () => {
    for (const file of MAY_READ)
      expect(importsOf(readFileSync(join(ROOT, file), "utf8"), file)).toEqual(
        []
      )
  })

  it("reaches no rendering workspace, and Takes only at its contract", () => {
    expect(problems).toEqual([])
  })

  it("reads each way a module is loaded, and nothing in a comment or a string", () => {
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
          "const h = await import(`@some-ui/video-render`)",
          'import i = require("@some-ui/burn-ins")',
          'const j = import.meta.glob(["../x/*.ts", "@some-ui/video-motion/*"])',
          'const k = new Worker(new URL("./w.ts", import.meta.url))',
          "const l = await import(`./parts/${n}.ts`)",
        ].join("\n")
      )
    ).toEqual([
      ...[
        ["@some-ui/video-render", false],
        ["@some-ui/burn-ins/game-card", false],
        ["@some-ui/video-render", true],
        ["@some-ui/soundbites", false],
        ["@some-ui/video-motion", false],
        ["./side-effect", false],
        ["@some-ui/video-motion/x", false],
        ["@some-ui/video-render", false],
        ["@some-ui/burn-ins", false],
      ].map(([from, typeOnly]) => ({ from, typeOnly, pattern: false })),
      ...["../x/*.ts", "@some-ui/video-motion/*", "./w.ts", "./parts/"].map(
        (from) => ({ from, typeOnly: false, pattern: true })
      ),
    ])
  })
})
