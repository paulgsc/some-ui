// The machinery the counted repo checks share: R1 (`react-coordination.ts`),
// F1 (`foreign-boundary.ts`) and SN1 (`listener-sets.ts`), in
// docs/monorepo-boundaries.md, HS3 (`stays-put.ts`), CDL1 (`card-links.ts`)
// and FG1 (`figures.ts`), in docs/ui-fit/README.md, and WT1 (`waits.ts`). Each
// counts sites of one syntactic shape per source file and compares the
// counts, exactly and in both directions, with an allowlist whose entries are
// reasoned by a comment line. What a site is, and which reasons an entry may
// give, is each check's own; the scope and the allowlist are here, and the
// parse is syntax.ts's.
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import {
  gitOrNull,
  repoRoot,
  resolveBaseRef,
  worktreeFiles,
} from "./git-tree.ts"

/** `.then`, `.catch`, `.finally`: a promise chained, a site in both checks. */
export const PROMISE_CHAIN: ReadonlySet<string> = new Set([
  "then",
  "catch",
  "finally",
])

const SCOPE = /^(?:apps|packages|extensions)\//
/** The labels of groups that only shrink, unless a check names its own. */
const RATCHETS: ReadonlyArray<string> = ["Grandfathered"]

/** The first only-shrinking label `line` carries, or null. */
function ratchetOf(
  line: string,
  ratchets: ReadonlyArray<string>
): string | null {
  for (const label of ratchets)
    if (new RegExp(`^#\\s*${label}:\\s*\\S`).test(line)) return label
  return null
}
const SOURCE = /\.[cm]?[jt]sx?$/
const OUT_OF_SCOPE = [
  /(?:^|\/)(?:node_modules|dist|__tests__|__mocks__|tests|test-support|e2e|lint-fixtures)\//,
  /\.(?:test|spec|stories)\.[cm]?[jt]sx?$/,
  /\.d\.[cm]?ts$/,
  /\.gen\.[cm]?[jt]sx?$/,
]

/**
 * Whether `path` (repo-relative, `/`-separated) is source a counted check
 * covers: under `apps`, `packages` or `extensions`, and not a test, story,
 * fixture, generated file or declaration.
 */
export function isInScope(path: string): boolean {
  return (
    SCOPE.test(path) &&
    SOURCE.test(path) &&
    !OUT_OF_SCOPE.some((pattern) => pattern.test(path))
  )
}

export type AllowlistEntry = {
  readonly path: string
  readonly sites: number
  readonly line: number
  /** Whether its group's comment block has a line matching the reason. */
  readonly reasoned: boolean
  /**
   * Whether that block has a `Grandfathered:` line, or another label its
   * check ratchets: debt that only shrinks.
   */
  readonly grandfathered: boolean
  /** Which only-shrinking label, when `grandfathered`; null otherwise. */
  readonly ratchet: string | null
}

export type AllowlistProblem = {
  readonly line: number
  readonly text: string
}

/**
 * Entries are `<sites> <path>` lines. A blank line ends a group, and every
 * entry is reasoned by its group's `#` lines: one of them must match
 * `reason` (each check names the labels it accepts).
 */
export function parseCountAllowlist(
  text: string,
  reason: RegExp,
  ratchets: ReadonlyArray<string> = RATCHETS
): {
  entries: Array<AllowlistEntry>
  problems: Array<AllowlistProblem>
} {
  const entries: Array<AllowlistEntry> = []
  const problems: Array<AllowlistProblem> = []
  let group: Array<{ path: string; sites: number; line: number }> = []
  let reasoned = false
  let ratchet: string | null = null
  const close = (): void => {
    for (const entry of group)
      entries.push({
        ...entry,
        reasoned,
        grandfathered: ratchet !== null,
        ratchet,
      })
    group = []
    reasoned = false
    ratchet = null
  }
  for (const [index, raw] of text.split("\n").entries()) {
    const line = raw.trim()
    if (line === "") {
      close()
      continue
    }
    if (line.startsWith("#")) {
      if (reason.test(line)) reasoned = true
      ratchet ??= ratchetOf(line, ratchets)
      continue
    }
    const entry = /^(?<sites>\d+)\s+(?<path>\S+)$/.exec(line)?.groups
    if (entry?.sites === undefined || entry.path === undefined) {
      problems.push({ line: index + 1, text: raw })
      continue
    }
    group.push({
      path: entry.path,
      sites: Number(entry.sites),
      line: index + 1,
    })
  }
  close()
  return { entries, problems }
}

export type CountViolation =
  | { readonly kind: "malformed"; readonly line: number; readonly text: string }
  | { readonly kind: "duplicate"; readonly path: string; readonly line: number }
  | {
      readonly kind: "unreasoned"
      readonly path: string
      readonly line: number
    }
  | { readonly kind: "unlisted"; readonly path: string; readonly sites: number }
  | {
      readonly kind: "changed"
      readonly path: string
      readonly line: number
      readonly listed: number
      readonly sites: number
    }
  | { readonly kind: "stale"; readonly path: string; readonly line: number }
  | {
      readonly kind: "joinedGrandfathered"
      readonly path: string
      readonly line: number
      /** The only-shrinking group's label: "Grandfathered". */
      readonly group: string
    }
  | {
      readonly kind: "raisedGrandfathered"
      readonly path: string
      readonly line: number
      readonly group: string
      readonly base: number
      readonly listed: number
    }

/**
 * Compares the sites found (`actual`: every in-scope file with at least one
 * site; files with none are left out) against the allowlist.
 */
export function findCountViolations(
  actual: ReadonlyMap<string, number>,
  allowlist: string,
  reason: RegExp,
  ratchets?: ReadonlyArray<string>
): Array<CountViolation> {
  const { entries, problems } = parseCountAllowlist(allowlist, reason, ratchets)
  const violations: Array<CountViolation> = problems.map((problem) => ({
    kind: "malformed",
    ...problem,
  }))
  const listed = new Map<string, AllowlistEntry>()
  for (const entry of entries) {
    if (listed.has(entry.path)) {
      violations.push({ kind: "duplicate", path: entry.path, line: entry.line })
      continue
    }
    listed.set(entry.path, entry)
    if (!entry.reasoned)
      violations.push({
        kind: "unreasoned",
        path: entry.path,
        line: entry.line,
      })
    const sites = actual.get(entry.path)
    if (sites === undefined)
      violations.push({ kind: "stale", path: entry.path, line: entry.line })
    else if (sites !== entry.sites)
      violations.push({
        kind: "changed",
        path: entry.path,
        line: entry.line,
        listed: entry.sites,
        sites,
      })
  }
  for (const [path, sites] of [...actual].sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    if (!listed.has(path)) violations.push({ kind: "unlisted", path, sites })
  }
  return violations
}

/**
 * The `Grandfathered:` group may only shrink: every entry in it must have been
 * in the base allowlist's `Grandfathered:` group, at a count no lower. A file
 * that moved counts as joining, since a move is new code under the old debt;
 * it goes under a reason of its own.
 *
 * A check may name more labels that only shrink (`ratchets`), each held
 * apart: an entry may not join one from another. A label whose `#` line the
 * base doesn't carry at all is landing for the first time, at whatever counts
 * it lands with, and only shrinks from then on; `Grandfathered` has always
 * landed. A group emptied, with its line kept, stays landed and empty.
 */
export function findGrandfatherGrowth(
  allowlist: string,
  base: string,
  reason: RegExp,
  ratchets: ReadonlyArray<string> = RATCHETS
): Array<CountViolation> {
  const before = new Map<string, number>()
  const landed = new Set<string>(RATCHETS)
  for (const line of base.split("\n")) {
    const label = ratchetOf(line.trim(), ratchets)
    if (label !== null) landed.add(label)
  }
  for (const entry of parseCountAllowlist(base, reason, ratchets).entries) {
    if (entry.ratchet === null) continue
    before.set(`${entry.ratchet}\0${entry.path}`, entry.sites)
  }
  const violations: Array<CountViolation> = []
  for (const entry of parseCountAllowlist(allowlist, reason, ratchets)
    .entries) {
    if (entry.ratchet === null || !landed.has(entry.ratchet)) continue
    const was = before.get(`${entry.ratchet}\0${entry.path}`)
    if (was === undefined)
      violations.push({
        kind: "joinedGrandfathered",
        path: entry.path,
        line: entry.line,
        group: entry.ratchet,
      })
    else if (entry.sites > was)
      violations.push({
        kind: "raisedGrandfathered",
        path: entry.path,
        line: entry.line,
        group: entry.ratchet,
        base: was,
        listed: entry.sites,
      })
  }
  return violations
}

/** What a counted check says in its own words; the shared messages do the rest. */
export type CountedCheck = {
  /** The log prefix and the invariant: "react-coordination", "R1". */
  readonly tag: string
  readonly id: string
  /** Where the invariant is declared, when not docs/monorepo-boundaries.md. */
  readonly doc?: string
  readonly allowlistFile: string
  /** The `#` line a group's entries are reasoned by. */
  readonly reason: RegExp
  /** The labels whose groups only shrink; `Grandfathered` when not given. */
  readonly ratchets?: ReadonlyArray<string>
  /** The line a new entry goes under: `"# Coordination: <why>"`. */
  readonly reasonLine: string
  /** What that line must say, for an unreasoned entry. */
  readonly reasonHint: string
  /** A file's sites, or null when the check does not cover it. */
  readonly count: (path: string, source: string) => number | null
  /**
   * Narrows the files counted, over the tree: `tracked` paths and `read` for
   * any of them (a workspace's manifest, say). Every in-scope file without it.
   */
  readonly scope?: (
    tracked: ReadonlyArray<string>,
    read: (path: string) => string
  ) => (path: string) => boolean
  /** The kind of site, plural: "await/promise-chain sites". */
  readonly sites: string
  /** What an unlisted file is and the first way out, before "or add …". */
  readonly unlisted: (sites: number) => string
  /** What a raised count means, before "raise the count in …". */
  readonly raised: string
  /** What else a stale entry may be, in parentheses. */
  readonly staleAlso: string
  /** The ok line: "React modules coordinate". */
  readonly counted: string
}

// oxlint-disable-next-line one-owner/no-local-primitive -- build tooling sits below core-utils in the build graph (#2112)
export function assertNever(value: never): never {
  throw new Error(`unhandled violation: ${JSON.stringify(value)}`)
}

export function describeCountViolation(
  check: CountedCheck,
  v: CountViolation
): string {
  const file = check.allowlistFile
  switch (v.kind) {
    case "malformed": {
      return `${file}:${v.line}: not a "<sites> <path>" entry, a "#" comment or blank: ${v.text}`
    }
    case "duplicate": {
      return `${file}:${v.line}: ${v.path} is listed twice.`
    }
    case "unreasoned": {
      return `${file}:${v.line}: ${v.path} has no ${check.reasonLine} line in its group. ${check.reasonHint}`
    }
    case "unlisted": {
      return `${v.path}: ${check.unlisted(v.sites)}, or add "${v.sites} ${v.path}" under a ${check.reasonLine} line in ${file}.`
    }
    case "changed": {
      const counted = `${v.path}: ${v.sites} ${check.sites}, listed as ${v.listed}.`
      return v.sites > v.listed
        ? `${counted} ${check.raised} raise the count in ${file}:${v.line}, and if that entry is Grandfathered, move it under its own ${check.reasonLine} (${check.id}).`
        : `${counted} Lower the count in ${file}:${v.line} to match.`
    }
    case "stale": {
      return `${file}:${v.line}: ${v.path} no longer has ${check.sites} ${check.staleAlso}. Remove the entry.`
    }
    case "joinedGrandfathered": {
      return `${file}:${v.line}: ${v.path} joins the ${v.group} group, which only shrinks (${check.id}). Put it in its own group under a ${check.reasonLine} line.`
    }
    case "raisedGrandfathered": {
      return `${file}:${v.line}: ${v.path} rises from ${v.base} to ${v.listed} in the ${v.group} group, which only shrinks (${check.id}). Move the entry under its own ${check.reasonLine} line.`
    }
    default: {
      return assertNever(v)
    }
  }
}

/**
 * The allowlist as the base ref holds it, for `findGrandfatherGrowth`; null
 * when there is nothing to hold it against (`resolveBaseRef` found no ref, or
 * the ref has no allowlist yet).
 */
function baseAllowlist(
  root: string,
  file: string,
  args: ReadonlyArray<string>
): { ref: string; text: string | null } {
  const { ref, resolved } = resolveBaseRef(root, args)
  if (!resolved) return { ref, text: null }
  const text = gitOrNull(root, ["show", `${ref}:${file}`])
  if (
    text === null &&
    gitOrNull(root, ["cat-file", "-e", `${ref}:${file}`]) !== null
  )
    throw new Error(`could not read ${file} at ${ref}`)
  return { ref, text }
}

/**
 * The whole-tree run behind `scripts/check-*.ts`: every tracked file plus
 * untracked, non-ignored ones, uncached (an entry is a fact about a file that
 * may no longer exist), compared with the allowlist exactly, and the
 * allowlist's `Grandfathered:` group with the base ref's (`--base <ref>`,
 * else `origin/main` where it exists).
 */
export function runCountedCheck(
  check: CountedCheck,
  args: ReadonlyArray<string> = []
): void {
  const root = repoRoot()
  const actual = new Map<string, number>()
  const files = worktreeFiles(root)
  const covered = check.scope?.(files, (path) =>
    readFileSync(join(root, path), "utf8")
  )
  for (const path of files) {
    if (!isInScope(path) || covered?.(path) === false) continue
    const sites = check.count(path, readFileSync(join(root, path), "utf8"))
    if (sites !== null && sites > 0) actual.set(path, sites)
  }
  const allowlistPath = join(root, check.allowlistFile)
  const allowlist = existsSync(allowlistPath)
    ? readFileSync(allowlistPath, "utf8")
    : ""
  let base: { ref: string; text: string | null }
  try {
    base = baseAllowlist(root, check.allowlistFile, args)
  } catch (error) {
    process.stderr.write(
      `[${check.tag}] ${error instanceof Error ? error.message : String(error)}\n`
    )
    process.exitCode = 1
    return
  }
  const violations = [
    ...findCountViolations(actual, allowlist, check.reason, check.ratchets),
    ...(base.text === null
      ? []
      : findGrandfatherGrowth(
          allowlist,
          base.text,
          check.reason,
          check.ratchets
        )),
  ]
  const out = (line: string): void => void process.stdout.write(`${line}\n`)
  const err = (line: string): void => void process.stderr.write(`${line}\n`)
  for (const violation of violations) {
    err(`[${check.tag}] ${describeCountViolation(check, violation)}`)
  }
  if (violations.length > 0) {
    err(
      `[${check.tag}] ${violations.length} violation(s). See ${check.doc ?? "docs/monorepo-boundaries.md"}, ${check.id}.`
    )
    process.exitCode = 1
  } else {
    const held =
      base.text === null
        ? `; ${(check.ratchets ?? RATCHETS).join(" and ")} not compared, no ${check.allowlistFile} at ${base.ref}`
        : `; ${(check.ratchets ?? RATCHETS).join(" and ")} no larger than at ${base.ref}`
    out(
      `[${check.tag}] ok (${actual.size} ${check.counted}, all listed${held})`
    )
  }
}
