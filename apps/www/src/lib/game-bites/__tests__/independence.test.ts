/**
 * Collecting game bites stands apart from rendering them (#2074; the owner,
 * 2026-12-07: the two layers "truly independent"). The lane a bite travels
 * on its way home (the recorder in `@some-ui/game-week`, this store,
 * home-link's voice and live modules, and the Game day route that mounts
 * the recorder) reaches no rendering workspace, and
 * enters Takes' workspace only at its contract, so a change to how videos
 * are made can't reach a bite being said.
 *
 * The walk is `reachedFrom`'s (`@some-ui/vite-config/vitest/source-graph`),
 * across every workspace: into each by its `exports`, to its `src`, and
 * through each workspace's own `tsconfig.json` aliases. What it can't follow
 * (a glob, a computed `import()`, a `new URL(…, import.meta.url)`) fails, for
 * a person to judge. Third-party packages are not followed.
 */
import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { reachedFrom } from "@some-ui/vite-config/vitest/source-graph"
import ts from "typescript"
import { describe, expect, it } from "vitest"
import { z } from "zod"

const ROOT = realpathSync(
  join(dirname(fileURLToPath(import.meta.url)), "../../../../../..")
)
const RENDERING_DIRS: ReadonlyArray<string> = [
  "packages/video-render/",
  "packages/video-motion/",
  "packages/ui/burn-ins/",
]
/** What the lane may read from a rendering workspace: modules that import nothing. */
const MAY_READ: ReadonlySet<string> = new Set([
  "packages/video-render/src/spoken-line.ts",
  "packages/video-render/src/feedback.ts",
  "packages/video-render/src/opening.ts",
])
const SOUNDBITES_DIR = "packages/ui/soundbites/"
const SOUNDBITES_CONTRACT = "packages/ui/soundbites/src/contract.ts"

const isTest = (path: string): boolean =>
  /(^|\/)__tests__\/|\.test\.tsx?$|\.d\.ts$/u.test(path)

const sources = (dir: string, keep: (name: string) => boolean): Array<string> =>
  readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/u.test(name) && keep(name) && !isTest(name))
    .map((name) => join(dir, name))

const LANE: ReadonlyArray<string> = [
  // The phone's Game day route, which mounts the recorder.
  "apps/www/src/routes/_dashboard/_apk/game-week.tsx",
  ...sources("packages/ui/game-week/src", () => true),
  ...sources("apps/www/src/lib/game-bites", () => true),
  ...sources("apps/www/src/lib/home-link", (name) =>
    /^(voice|live)[^/]*\.ts$/u.test(name)
  ),
]

type Workspace = {
  readonly dir: string
  readonly exports: Readonly<Record<string, unknown>>
  /** Its `tsconfig.json` `paths`: each alias and the path it names. */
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

/** The real source file a path names, as TypeScript finds one, or null. */
function fileAt(base: string): string | null {
  const stem = base.replace(/\.(jsx?|tsx?)$/u, "")
  const found = [
    base,
    ...["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((ext) => stem + ext),
  ].find((path) => /\.tsx?$/u.test(path) && existsSync(path))
  return found === undefined ? null : realpathSync(found)
}

const workspaceOf = (file: string): Workspace | undefined =>
  [...WORKSPACES.values()]
    .filter(({ dir }) => file.startsWith(`${dir}/`))
    .sort((a, b) => b.dir.length - a.dir.length)[0]

/**
 * Where a specifier the walk can't place by itself leads: an alias of the
 * importer's workspace, or a workspace by its `exports` (`./src` as is, a
 * built entry to `src` by its name). A specifier that names one of ours and
 * leads nowhere throws, as an unresolved relative import does.
 */
function beyond(specifier: string, from: string): string | null {
  const real = realpathSync(from)
  for (const [alias, target] of workspaceOf(real)?.paths ?? []) {
    const rest = alias.endsWith("/*")
      ? specifier.startsWith(alias.slice(0, -1))
        ? specifier.slice(alias.length - 1)
        : null
      : alias === specifier
        ? ""
        : null
    if (rest === null) continue
    const found = fileAt(target.replace(/\*$/u, rest))
    if (found === null)
      throw new Error(`cannot resolve "${specifier}" from ${from}`)
    return found
  }
  // A query is no part of a package's name: `@x/y?url` names `@x/y`.
  const match = /^((?:@[^/?]+\/)?[^@./?][^/?]*)(\/[^?]*)?(\?.*)?$/u.exec(
    specifier
  )
  const workspace = WORKSPACES.get(match?.at(1) ?? "")
  if (workspace === undefined) return null
  // A workspace's code under a query (`?url`, `?worker`) runs unwalked.
  if (match?.at(3) !== undefined)
    throw new Error(`cannot follow "${specifier}" from ${from}`)
  const key = `.${match?.at(2) ?? ""}`
  const target: unknown = workspace.exports[key]
  const entry =
    typeof target === "string"
      ? target
      : typeof target === "object" && target !== null && "import" in target
        ? target.import
        : undefined
  const found =
    typeof entry === "string" && entry.startsWith("./src/")
      ? fileAt(join(workspace.dir, entry))
      : fileAt(join(workspace.dir, "src", key === "." ? "index" : key.slice(2)))
  if (found === null)
    throw new Error(`cannot resolve "${specifier}" from ${from}`)
  return found
}

const reached = reachedFrom(
  { src: ROOT, aliases: {}, beyond, assets: true },
  LANE
)

/** How the lane reached `file`: the chain of importers back to a lane file. */
function chainTo(file: string): string {
  const chain = [file]
  for (
    let at = reached.via.get(file);
    at !== undefined;
    at = reached.via.get(at)
  )
    chain.unshift(at)
  return chain.join(" → ")
}

describe("the game bite's lane", () => {
  it("is walked into other workspaces' source", () => {
    expect(LANE.length).toBeGreaterThan(0)
    for (const deep of [
      "apps/www/src/lib/episode-feedback/model.ts",
      "packages/ui/rust-rounds/src/lib/formats/week.ts",
      "packages/game-scenarios/src/catalog.ts",
    ])
      expect(reached.files).toContain(deep)
  })

  it("reads from rendering only modules that import nothing", () => {
    for (const file of MAY_READ) {
      const alone = reachedFrom({ src: ROOT, aliases: {} }, file)
      expect([...alone.files, ...alone.packages]).toEqual([file])
    }
  })

  it("reaches no rendering workspace, and Takes only at its contract", () => {
    const rendering = [...reached.files].filter(
      (file) =>
        RENDERING_DIRS.some((dir) => file.startsWith(dir)) &&
        !MAY_READ.has(file)
    )
    // Every edge into Takes' workspace from outside it, not only the first.
    const intoTakes = [...reached.imports].flatMap(([from, targets]) =>
      from.startsWith(SOUNDBITES_DIR)
        ? []
        : [...targets]
            .filter(
              (to) =>
                to.startsWith(SOUNDBITES_DIR) && to !== SOUNDBITES_CONTRACT
            )
            .map((to) => `${chainTo(from)} → ${to}`)
    )
    const problems = [...rendering.map(chainTo), ...intoTakes]
    expect(problems).toEqual([])
  })

  it("loads nothing the walk can't follow", () => {
    expect(reached.unreadable).toEqual([])
  })
})
