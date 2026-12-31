#!/usr/bin/env node
// Guardrail over .github/: artifact retention and the retention families
// (CLAUDE.md, "Workflow storage"), inline installs (node-ci-setup),
// turbo filters that build a folder's dependents (EXB1), caching by
// `actions/cache` alone (CRL1), settings pnpm ignores (PNV1), PR
// commits with the git hooks off (WR1), changesets/action paired with the
// Changesets CLI's major (CS1), paths-filter negations (CD1), every ui-fit spec run on a PR
// (UF1), the RS1 fingerprint and RS2
// branch-name checks (CLAUDE.md, "Cross-repo coupling"), and AMO submissions
// behind the owner's approval (AMO1). The rules live in
// packages/eslint/src/workflow-guards.ts.
//
// Wired into the root `lint` script and into pr.yml's `guards` job, which runs
// on every PR and which CI Gate requires. Like check-test-layout.ts, it runs on
// Node's built-in type stripping with no install, and reads tracked plus
// untracked, non-ignored files, so it describes the tree as it is now.
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

// A relative import on purpose: Node's type stripping resolves no path aliases.
// oxlint-disable-next-line no-restricted-imports
import { repoRoot, worktreeFiles } from "../packages/eslint/src/git-tree.ts"
// oxlint-disable-next-line no-restricted-imports
import {
  changesetsCliMajor,
  checkRetentionTriggers,
  checkRs1,
  describeWorkflowViolation,
  findAmoViolations,
  findArtifactFamilyViolations,
  findBuildRecordViolations,
  findCacheActionViolations,
  findCacheViolations,
  findChangesetsPairingViolations,
  findDependentsFilterViolations,
  findIgnoredPnpmSettingViolations,
  findInlineInstallViolations,
  findPathsFilterViolations,
  findPrCommitHookViolations,
  findRetentionViolations,
  findRs2Violations,
  isGuardedWorkflowPath,
  producerNames,
  RETENTION_FILE,
  RS1_FILE,
  UI_FIT_DIR,
  UI_FIT_RUNNER,
  findUnrunUiFitSpecs,
  type WorkflowViolation,
} from "../packages/eslint/src/workflow-guards.ts"

const root = repoRoot()
const files = worktreeFiles(root, [".github"]).filter(isGuardedWorkflowPath)

const texts = new Map(
  files.map((file) => [file, readFileSync(join(root, file), "utf8")])
)
const producers = producerNames(texts)
const cliMajor = changesetsCliMajor(
  readFileSync(join(root, "package.json"), "utf8")
)
const violations: Array<WorkflowViolation> = []
for (const [file, text] of texts) {
  violations.push(...findRetentionViolations(file, text))
  violations.push(...findRs2Violations(file, text))
  violations.push(...findAmoViolations(file, text))
  violations.push(
    ...findArtifactFamilyViolations(file, text, producers.get(file) ?? [])
  )
  violations.push(...findCacheViolations(file, text))
  violations.push(...findCacheActionViolations(file, text))
  violations.push(...findIgnoredPnpmSettingViolations(file, text))
  violations.push(...findBuildRecordViolations(file, text))
  violations.push(...findPrCommitHookViolations(file, text))
  violations.push(...findChangesetsPairingViolations(file, text, cliMajor))
  violations.push(...findInlineInstallViolations(file, text))
  violations.push(...findDependentsFilterViolations(file, text))
  violations.push(...findPathsFilterViolations(file, text))
}
const retentionPath = join(root, RETENTION_FILE)
violations.push(
  ...checkRetentionTriggers(
    existsSync(retentionPath) ? readFileSync(retentionPath, "utf8") : null,
    new Set([...producers.values()].flat())
  )
)
// UF1: every ui-fit spec runs on a PR.
violations.push(
  ...findUnrunUiFitSpecs(
    worktreeFiles(root, [UI_FIT_DIR]),
    texts.get(UI_FIT_RUNNER) ?? null
  )
)
const rs1Path = join(root, RS1_FILE)
violations.push(
  ...checkRs1(existsSync(rs1Path) ? readFileSync(rs1Path, "utf8") : null)
)

if (violations.length > 0) {
  for (const violation of violations) {
    console.error(`[workflows] ${describeWorkflowViolation(violation)}`)
  }
  console.error(`[workflows] ${violations.length} violation(s).`)
  process.exitCode = 1
} else {
  console.log(`[workflows] ok (${files.length} files)`)
}
