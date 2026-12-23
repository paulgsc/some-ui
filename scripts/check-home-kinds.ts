#!/usr/bin/env node
// Guardrail: every record the phone sends home is a declared kind with its
// read back named (HOME-STATE HS1, #4050; rule in
// packages/eslint/src/home-kinds.ts, table in
// apps/www/src/lib/home-link/kinds.ts). Wired into the root `lint` script
// and pr.yml's `guards` job, which CI Gate requires. Runs on Node's built-in
// type stripping, with no install.
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

// Relative imports on purpose: Node's type stripping resolves no path aliases.
// oxlint-disable-next-line no-restricted-imports
import type { HomeKind } from "../apps/www/src/lib/home-link/kinds.ts"
// oxlint-disable-next-line no-restricted-imports
import { HOME_KINDS, NOT_KINDS } from "../apps/www/src/lib/home-link/kinds.ts"
// oxlint-disable-next-line no-restricted-imports
import { repoRoot } from "../packages/eslint/src/git-tree.ts"
// oxlint-disable-next-line no-restricted-imports
import type { KindRow } from "../packages/eslint/src/home-kinds.ts"
// oxlint-disable-next-line no-restricted-imports
import { findHomeKindDrift } from "../packages/eslint/src/home-kinds.ts"

const root = repoRoot()

const asRow = (id: string, kind: HomeKind): KindRow => ({
  id,
  shape: kind.shape,
  writes: kind.writes,
  read:
    kind.read.by === "later" || kind.read.by === "none"
      ? { route: kind.read.route, at: null }
      : { route: kind.read.route, at: kind.read.at },
})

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

const problems = findHomeKindDrift({
  kinds,
  notKinds: NOT_KINDS,
  served: snapshot.routes.map((r) => `${r.method} ${r.path}`),
  exists: (path) => existsSync(join(root, path)),
})
const none = Object.entries(HOME_KINDS).flatMap(([id, kind]) =>
  kind.read.by === "none" ? [id] : []
)
const later = Object.entries(HOME_KINDS).flatMap(([id, kind]) =>
  kind.read.by === "later" ? [`${id} (${kind.read.story})`] : []
)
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
    `[home-kinds] ok (${kinds.length} kinds; not read back yet: ${later.join(", ")}; shown by no phone screen: ${none.join(", ")})\n`
  )
}
