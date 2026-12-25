#!/usr/bin/env node
// Guardrail: every record the phone sends home is a declared kind with its
// read back named (HOME-STATE HS1, #4050; rule in
// packages/eslint/src/home-kinds.ts, table in
// apps/www/src/lib/home-link/kinds.ts). Wired into the root `lint` script
// and pr.yml's `guards` job, which CI Gate requires. Runs on Node's built-in
// type stripping, with no install.
//
//   node scripts/check-home-kinds.ts [--base <ref>]
//
// The kinds kept whole on the phone are held against the base ref's
// (`--base <ref>`, else origin/main where it resolves): that list only
// shrinks.
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

// oxlint-disable-next-line no-restricted-imports
import { COPIES } from "../apps/www/src/lib/home-link/copy-keys.ts"
// Relative imports on purpose: Node's type stripping resolves no path aliases.
// oxlint-disable-next-line no-restricted-imports
import type { HomeKind } from "../apps/www/src/lib/home-link/kinds.ts"
// oxlint-disable-next-line no-restricted-imports
import { HOME_KINDS, NOT_KINDS } from "../apps/www/src/lib/home-link/kinds.ts"
// oxlint-disable-next-line no-restricted-imports
import {
  readFilesAt,
  repoRoot,
  resolveBaseRef,
} from "../packages/eslint/src/git-tree.ts"
// oxlint-disable-next-line no-restricted-imports
import type { KindRow } from "../packages/eslint/src/home-kinds.ts"
// oxlint-disable-next-line no-restricted-imports
import { findHomeKindDrift } from "../packages/eslint/src/home-kinds.ts"

const root = repoRoot()

/** The modules a kind names as its cache's; null when it names none. */
const cacheModules = ({
  keeps: { cache },
}: HomeKind): ReadonlyArray<string> | null =>
  cache !== null && typeof cache === "object" ? cache.at : null

const asRow = (id: string, kind: HomeKind): KindRow => ({
  id,
  shape: kind.shape,
  writes: kind.writes,
  read:
    "at" in kind.read
      ? {
          route: kind.read.route,
          at: kind.read.at,
          copied:
            kind.read.by === "copy"
              ? "always"
              : kind.read.by === "exchange"
                ? "may"
                : "never",
        }
      : { route: kind.read.route, at: null, copied: "never" },
  keepsAll: kind.keeps.own.by === "all",
  copy: typeof kind.keeps.cache === "string" ? kind.keeps.cache : null,
  cachedIn: cacheModules(kind) ?? [],
  answer: kind.keeps.answer ?? null,
  proof: kind.keeps.own.by === "unsent" ? kind.keeps.own.proof : null,
  unsaid: [
    ...(kind.keeps.own.by === "all"
      ? Object.entries(kind.keeps.own).flatMap(([field, said]) =>
          said.trim() === "" ? [field] : []
        )
      : []),
    ...(cacheModules(kind)?.length === 0 ? ["cache"] : []),
  ],
})

const TABLE = "apps/www/src/lib/home-link/kinds.ts"

/**
 * The kinds the base ref's table keeps whole, read by running that table (it
 * is data, and imports types alone); null where there is no base to read, or
 * its kinds don't say what the phone keeps, as before this rule. Throws when
 * the base has no table: a move of the file is a change to this check.
 */
async function baseKeepsAll(): Promise<ReadonlySet<string> | null> {
  const { ref, resolved } = resolveBaseRef(root, process.argv.slice(2))
  if (!resolved) return null
  const text = readFilesAt(root, ref, TABLE).get(TABLE)
  if (text === undefined) throw new Error(`${ref} has no ${TABLE}`)
  const dir = mkdtempSync(join(tmpdir(), "home-kinds-"))
  try {
    const file = join(dir, "kinds.ts")
    writeFileSync(file, text)
    const base: {
      readonly HOME_KINDS: Readonly<
        Record<string, Partial<Pick<HomeKind, "keeps">>>
      >
    } = await import(pathToFileURL(file).href)
    const kept = Object.entries(base.HOME_KINDS)
    if (kept.some(([, { keeps }]) => keeps === undefined)) return null
    return new Set(
      kept.flatMap(([id, { keeps }]) => (keeps?.own.by === "all" ? [id] : []))
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const kinds = Object.entries(HOME_KINDS).map(([id, kind]) => asRow(id, kind))
const snapshot: {
  readonly routes: ReadonlyArray<{
    readonly method: string
    readonly path: string
  }>
} = JSON.parse(
  readFileSync(
    join(root, "packages/contract-harness/routes.server.json"),
    "utf8"
  )
)

const base = await baseKeepsAll()
const problems = findHomeKindDrift({
  kinds,
  notKinds: NOT_KINDS,
  served: snapshot.routes.map((r) => `${r.method} ${r.path}`),
  exists: (path) => existsSync(join(root, path)),
  copies: Object.keys(COPIES),
  baseKeepsAll: base,
})
const none = Object.entries(HOME_KINDS).flatMap(([id, kind]) =>
  kind.read.by === "none" ? [id] : []
)
const later = Object.entries(HOME_KINDS).flatMap(([id, kind]) =>
  kind.read.by === "later" ? [`${id} (${kind.read.story})`] : []
)
const whole = kinds.flatMap((kind) => (kind.keepsAll ? [kind.id] : []))
if (problems.length > 0) {
  for (const problem of problems) {
    process.stderr.write(`[home-kinds] ${problem}\n`)
  }
  process.stderr.write(
    `[home-kinds] ${problems.length} problem(s). The table is apps/www/src/lib/home-link/kinds.ts; #4050 says what a kind declares.\n`
  )
  process.exitCode = 1
} else {
  process.stdout.write(
    `[home-kinds] ok (${kinds.length} kinds; not read back yet: ${later.join(", ")}; shown by no phone screen: ${none.join(", ")}; still kept whole on the phone, ${whole.length}${base === null ? " (not compared with a base)" : ""}: ${whole.join(", ")})\n`
  )
}
