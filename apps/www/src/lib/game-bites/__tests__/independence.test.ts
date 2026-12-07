/**
 * Collecting game bites stands apart from rendering them (#2074; the owner,
 * 2026-12-07: the two layers "truly independent"). The lane a bite travels
 * on its way home (the recorder in `@some-ui/game-week`, this store, and
 * home-link's voice and live modules) reaches no rendering workspace, and
 * enters Takes' workspace only at its contract, so a change to how videos
 * are made can't reach a bite being said.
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
 * `import.meta.glob()` and a worker's `new URL(…, import.meta.url)`, a
 * Vite query such as `?worker` read as the file it names. A glob, or a
 * computed `import()` with its substitutions read as wildcards, is expanded
 * on disk and each match walked; its fixed folder is also judged, so one
 * whose folder holds or lies in a rendering workspace or Takes' fails even
 * where nothing matches yet. A `new URL(…, import.meta.url)` has its folder
 * judged, and the file it names walked when that is code (a worker runs it,
 * however the URL reaches `new Worker`).
 *
 * It follows each module to source in this repository, through symlinks to
 * the real file: relative paths (a leading `/` from the importer's
 * workspace, as the Vite that builds it reads it), each workspace's own
 * path aliases (its `tsconfig.json` `paths`, as www's `@/` and game-week's `@game-week/`), and
 * every workspace `pnpm ls -r` lists, by its `exports`, into its `src`. What
 * it reaches is judged by the real file it lands on, so a relative path into
 * a rendering workspace counts as an import of it. An asset is skipped
 * wherever it is: text, images, audio, video, fonts, model files, wasm (whose
 * `?init` does run, and no rendering workspace holds any), `?raw` or `?url`,
 * and Vite's virtual modules. Any other
 * specifier that names a place (relative, `/` or an alias) or a workspace
 * and that the walk can't resolve fails. Third-party packages are not
 * followed, and a specifier computed with no fixed folder (`import(name)`)
 * can't be judged.
 */
import { execFileSync } from "node:child_process"
import {
  existsSync,
  globSync,
  readdirSync,
  readFileSync,
  realpathSync,
} from "node:fs"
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
  /\.(json|css|md|txt|vtt|svg|png|jpe?g|webp|avif|gif|ico|mp3|mp4|webm|m4a|aac|flac|wav|ogg|woff2?|ttf|otf|wasm|onnx|bin)(\?.*)?$|\?(raw|url)$|^virtual:/u
/** Vite's queries that load the code of the file they name. */
const CODE_QUERY = /\?(worker|sharedworker|inline)(&.*)?$/u
/** A glob's wildcards. */
const WILD = /[*?[{]/u

const isTest = (path: string): boolean =>
  /(^|\/)__tests__\/|\.test\.tsx?$/u.test(path)

const sources = (dir: string, keep: (name: string) => boolean): Array<string> =>
  readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .filter(
      (name) =>
        /\.tsx?$/u.test(name) &&
        !name.endsWith(".d.ts") &&
        keep(name) &&
        !isTest(name)
    )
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
  /** A glob or a computed `import()`: expanded on disk, and its fixed folder judged. */
  readonly pattern: boolean
  /**
   * A `new URL(…, import.meta.url)`: its folder is judged, and the file it
   * names is walked when it is code, since a worker built from it, however
   * the URL is passed (`.href`, a cast), runs it.
   */
  readonly address?: true
}

const isImportMeta = (node: ts.Node): boolean =>
  ts.isMetaProperty(node) &&
  node.keywordToken === ts.SyntaxKind.ImportKeyword &&
  node.name.text === "meta"

/** A string, or a template with each substitution read as a wildcard; null for anything else. */
function globOf(node: ts.Expression): string | null {
  if (ts.isStringLiteralLike(node)) return node.text
  if (!ts.isTemplateExpression(node)) return null
  return (
    node.head.text +
    node.templateSpans.map((span) => `*${span.literal.text}`).join("")
  )
}

/** Every module a source loads, as TypeScript reads it. */
function importsOf(text: string, name = "x.ts"): Array<Imported> {
  const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true)
  const found: Array<Imported> = []
  const load = (from: string | null): void => {
    if (from !== null)
      found.push({ from, typeOnly: false, pattern: WILD.test(from) })
  }
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      found.push({
        from: node.moduleSpecifier.text,
        typeOnly: ts.isImportDeclaration(node)
          ? node.importClause?.isTypeOnly === true
          : node.isTypeOnly,
        pattern: false,
      })
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      ts.isStringLiteralLike(node.moduleReference.expression)
    ) {
      found.push({
        from: node.moduleReference.expression.text,
        typeOnly: node.isTypeOnly,
        pattern: false,
      })
    } else if (ts.isCallExpression(node)) {
      const first = node.arguments.at(0)
      const callee = node.expression
      if (callee.kind === ts.SyntaxKind.ImportKeyword && first !== undefined) {
        // A plain string, or a template whose substitutions Vite expands.
        if (ts.isStringLiteralLike(first))
          found.push({ from: first.text, typeOnly: false, pattern: false })
        else load(globOf(first))
      } else if (
        ts.isPropertyAccessExpression(callee) &&
        callee.name.text === "glob" &&
        isImportMeta(callee.expression) &&
        first !== undefined
      ) {
        const globs = ts.isArrayLiteralExpression(first)
          ? [...first.elements]
          : [first]
        for (const glob of globs) {
          const text = globOf(glob)
          if (text !== null && !text.startsWith("!"))
            found.push({ from: text, typeOnly: false, pattern: true })
        }
      }
    } else if (
      ts.isNewExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "URL"
    ) {
      const target = node.arguments?.at(0)
      const base = node.arguments?.at(1)
      const text = target === undefined ? null : globOf(target)
      if (
        text !== null &&
        base !== undefined &&
        ts.isPropertyAccessExpression(base) &&
        base.name.text === "url" &&
        isImportMeta(base.expression)
      ) {
        found.push({
          from: text,
          typeOnly: false,
          pattern: true,
          address: true,
        })
      }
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

const ListedSchema = z.array(z.object({ name: z.string(), path: z.string() }))
const ManifestSchema = z.object({
  exports: z.record(z.string(), z.unknown()).optional(),
})
const TsconfigSchema = z
  .object({
    compilerOptions: z
      .object({ paths: z.record(z.string(), z.array(z.string())).optional() })
      .optional(),
  })
  .optional()

/** Every workspace pnpm knows, by its package name. */
const WORKSPACES: ReadonlyMap<string, Workspace> = new Map(
  ListedSchema.parse(
    JSON.parse(
      execFileSync("pnpm", ["ls", "-r", "--depth", "-1", "--json"], {
        cwd: ROOT,
        encoding: "utf8",
      })
    )
  ).map(({ name, path }): [string, Workspace] => {
    const dir = realpathSync(path)
    const manifest = ManifestSchema.parse(
      JSON.parse(readFileSync(join(dir, "package.json"), "utf8"))
    )
    const config = TsconfigSchema.parse(
      ts.readConfigFile(join(dir, "tsconfig.json"), (file) =>
        existsSync(file) ? readFileSync(file, "utf8") : undefined
      ).config
    )
    const paths = Object.entries(config?.compilerOptions?.paths ?? {})
      .flatMap(([alias, targets]) =>
        targets.slice(0, 1).map((target) => [alias, join(dir, target)] as const)
      )
      // Exact aliases before a wildcard that would also take them.
      .sort(([a], [b]) => Number(a.endsWith("*")) - Number(b.endsWith("*")))
    return [name, { dir, exports: manifest.exports ?? {}, paths }]
  })
)

/** A path made real as far as it exists, so a symlinked folder reads as where it lands. */
function realAsFarAsItGoes(path: string): string {
  if (existsSync(path)) return realpathSync(path)
  const parent = dirname(path)
  return parent === path
    ? path
    : join(realAsFarAsItGoes(parent), path.slice(parent.length + 1))
}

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

/** A specifier's workspace name and the subpath after it, scoped or not. */
function packageOf(
  from: string
): { readonly name: string; readonly sub: string | undefined } | null {
  const match = /^((?:@[^/]+\/)?[^@./][^/]*)(\/.*)?$/u.exec(from)
  const name = match?.at(1)
  return name === undefined ? null : { name, sub: match?.at(2) }
}

/** A workspace package's entry, in its source: `exports` to `./src` as is, a built one to `src` by its name. */
function packageEntry(from: string): string | null {
  const named = packageOf(from)
  const workspace = named === null ? undefined : WORKSPACES.get(named.name)
  if (named === null || workspace === undefined) return null
  const key = named.sub === undefined ? "." : `.${named.sub}`
  const target: unknown = workspace.exports[key]
  const entry =
    typeof target === "string"
      ? target
      : typeof target === "object" && target !== null && "import" in target
        ? target.import
        : undefined
  if (typeof entry === "string" && entry.startsWith("./src/"))
    return fileAt(join(workspace.dir, entry.replace(/\.tsx?$/u, "")))
  return fileAt(
    join(workspace.dir, "src", key === "." ? "index" : key.slice(2))
  )
}

/** The path a specifier names by place (relative, rooted or aliased), unresolved, or null. */
function placed(from: string, importer: string): string | null {
  if (from.startsWith(".")) return join(dirname(importer), from)
  if (from.startsWith("/"))
    return join(workspaceOf(importer)?.dir ?? ROOT, from)
  for (const [alias, target] of workspaceOf(importer)?.paths ?? []) {
    if (alias === from) return target.replace(/\.tsx?$/u, "")
    if (alias.endsWith("/*") && from.startsWith(alias.slice(0, -1)))
      return target.replace(/\*$/u, from.slice(alias.length - 1))
  }
  return null
}

/** The source file a specifier names inside this repository, if the walk follows it. */
function resolved(from: string, importer: string): string | null {
  const place = placed(from, importer)
  return place === null ? packageEntry(from) : fileAt(place)
}

/** Whether a specifier names a workspace, or a place, as source the walk should find. */
function namesOurs(from: string, importer: string): boolean {
  if (NOT_CODE.test(from)) return false
  if (placed(from, importer) !== null) return true
  const named = packageOf(from)
  return named !== null && WORKSPACES.has(named.name)
}

const isRendering = (target: string): boolean =>
  RENDERING_DIRS.some((dir) => target.startsWith(dir))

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
  if (isRendering(target) && !MAY_READ.has(target))
    return `imports ${from} (${target})`
  if (
    target.startsWith(SOUNDBITES_DIR) &&
    !importer.startsWith(SOUNDBITES_DIR) &&
    target !== SOUNDBITES_CONTRACT
  )
    return `enters Takes' workspace past its contract (${target})`
  return null
}

/** The workspace directory a package-named pattern starts in, or null. */
function packageDir(fixed: string): string | null {
  const named = packageOf(fixed)
  return named === null ? null : (WORKSPACES.get(named.name)?.dir ?? null)
}

/** A pattern's fixed folder: everything before its first wildcard, back to a `/`. */
function folderOf(pattern: string, importer: string): string | null {
  const fixed = pattern.replace(/[*?[{].*$/su, "")
  const folder = fixed.slice(0, fixed.lastIndexOf("/") + 1)
  const place =
    placed(folder === "" ? "./" : folder, importer) ?? packageDir(folder)
  return place === null ? null : relative(ROOT, realAsFarAsItGoes(place))
}

/** Why a pattern is refused for the folder it names: one that holds, or lies in, a guarded workspace. */
function folderRefusal(pattern: string, importer: string): string | null {
  const folder = folderOf(pattern, importer)
  if (folder === null) return null
  const near = (dir: string): boolean =>
    folder === "" ||
    `${folder}/`.startsWith(dir) ||
    dir.startsWith(`${folder}/`)
  return [...RENDERING_DIRS, SOUNDBITES_DIR].some(near)
    ? `loads ${pattern}, in ${folder}`
    : null
}

/** The files a pattern matches on disk now. */
function matchesOf(pattern: string, importer: string): Array<string> {
  const place = placed(pattern, importer)
  if (place === null) return []
  return globSync(place).flatMap((match) => {
    const found = fileAt(match)
    return found === null ? [] : [found]
  })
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
    const at = relative(ROOT, file)
    const chain = [...via, at]
    const refuse = (why: string): void => {
      problems.push(`${chain.join(" → ")} ${why}`)
    }
    // A `.d.ts` is walked only when a glob loads it as a module.
    const follow = (found: string, globbed = false): void => {
      if (!isTest(found) && (globbed || !found.endsWith(".d.ts")))
        queue.push({ file: found, via: chain })
    }
    for (const { from: written, typeOnly, pattern, address } of importsOf(
      readFileSync(file, "utf8"),
      file
    )) {
      if (typeOnly) continue
      // A Vite query (`?worker`, `?inline`) loads the code of the file it names.
      const from = written.replace(CODE_QUERY, "")
      if (pattern) {
        const why = folderRefusal(from, file)
        if (why !== null) refuse(why)
        if (address === true) {
          // A file it names that is code is walked; anything else is only named.
          const named =
            NOT_CODE.test(from) || WILD.test(from) ? null : resolved(from, file)
          if (named !== null) {
            const matched = refusal(from, relative(ROOT, named), at)
            if (matched !== null) refuse(matched)
            follow(named)
          }
          continue
        }
        for (const found of matchesOf(from, file)) {
          const matched = refusal(from, relative(ROOT, found), at)
          if (matched !== null) refuse(matched)
          follow(found, true)
        }
        continue
      }
      // An asset runs no code, wherever it is (`?raw`, `?url`, media, fonts).
      if (NOT_CODE.test(from)) continue
      const found = resolved(from, file)
      const why = refusal(
        from,
        found === null ? null : relative(ROOT, found),
        at
      )
      if (why !== null) refuse(why)
      else if (found === null && namesOurs(from, file))
        refuse(`imports ${from}, which the walk can't find`)
      if (found !== null) follow(found)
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
          'const j = import.meta.glob(["../x/*.ts", "!../x/y.ts"])',
          'const k = new Worker(new URL("./w.ts", import.meta.url).href)',
          'const m = new URL("./tone.mp3", import.meta.url)',
          'import raw from "./notes.md?raw"',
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
      { from: "../x/*.ts", typeOnly: false, pattern: true },
      { from: "./w.ts", typeOnly: false, pattern: true, address: true },
      { from: "./tone.mp3", typeOnly: false, pattern: true, address: true },
      { from: "./notes.md?raw", typeOnly: false, pattern: false },
      { from: "./parts/*.ts", typeOnly: false, pattern: true },
    ])
  })
})
