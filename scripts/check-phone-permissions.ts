#!/usr/bin/env node
// Guardrail: Settings › Permissions' table, the source AndroidManifest.xml and
// the Play review's policy.json name the same permissions, and each has its
// Data safety answer (#3908; rule in packages/eslint/src/phone-permissions.ts).
//
// Wired into the root `lint` script and pr.yml's `guards` job, which CI Gate
// requires. Runs on Node's built-in type stripping, with no install.
import { readFileSync } from "node:fs"
import { join } from "node:path"

// Relative imports on purpose: Node's type stripping resolves no path aliases.
// oxlint-disable-next-line no-restricted-imports
import type { PhonePermission } from "../apps/www/src/lib/phone-permissions/table.ts"
// oxlint-disable-next-line no-restricted-imports
import { PHONE_PERMISSIONS } from "../apps/www/src/lib/phone-permissions/table.ts"
// oxlint-disable-next-line no-restricted-imports
import { repoRoot } from "../packages/eslint/src/git-tree.ts"
// oxlint-disable-next-line no-restricted-imports
import type {
  PolicyPermissions,
  TableRow,
} from "../packages/eslint/src/phone-permissions.ts"
// oxlint-disable-next-line no-restricted-imports
import {
  findPhonePermissionDrift,
  manifestPermissions,
  pluginAliases,
} from "../packages/eslint/src/phone-permissions.ts"

const root = repoRoot()
const read = (path: string): string => readFileSync(join(root, path), "utf8")

// A parameter, so the row is read as the family, not as today's rows.
const asRow = (id: string, row: PhonePermission): TableRow => ({
  id,
  android: row.android,
  declaredBy: row.declaredBy === "app" ? "app" : "dependency",
  ask: row.kind === "prompt" ? row.ask : null,
})

const table: ReadonlyArray<TableRow> = Object.entries(PHONE_PERMISSIONS).map(
  ([id, row]) => asRow(id, row)
)
const policy: {
  readonly permissions: PolicyPermissions
  readonly dataSafetyForm?: unknown
} = JSON.parse(read("apps/mobile/review/policy.json"))
const manifest = manifestPermissions(
  read("apps/mobile/android/app/src/main/AndroidManifest.xml")
)

const aliases = pluginAliases(
  read(
    "apps/mobile/android/app/src/main/java/dev/paulgsc/someui/PermissionsPlugin.java"
  )
)

const problems = findPhonePermissionDrift({
  table,
  policy: policy.permissions,
  manifest,
  form: policy.dataSafetyForm,
  aliases,
})
if (problems.length > 0) {
  for (const problem of problems) {
    process.stderr.write(`[phone-permissions] ${problem}\n`)
  }
  process.stderr.write(
    `[phone-permissions] ${problems.length} problem(s). The table is apps/www/src/lib/phone-permissions/table.ts; apps/mobile/README.md, "Play readiness", says how the three agree.\n`
  )
  process.exitCode = 1
} else {
  process.stdout.write(`[phone-permissions] ok (${table.length} rows)\n`)
}
