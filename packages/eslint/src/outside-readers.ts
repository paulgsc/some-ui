// ORD1 (#4306): a test that reads files outside its workspace, where the
// workspace doesn't depend on whose they are, runs when they change. Turbo's
// `...[HEAD^1]` (pr.yml) selects a workspace for its own files and its
// dependencies', and knows of no other reading, so #4262 broke a test its own
// checks never ran.
//
// - Claim: every such test is listed here with what it reads, and pr.yml's
//   unit-test job runs it when a listed file changes; or its entry says what
//   else runs it, or why Trunk, which runs every test after each merge, is
//   soon enough.
// - Family: each test file, or helper beside one, that names a relative path
//   out of its workspace, to a workspace it doesn't depend on or to none; and
//   each listed file, changed alone.
// - Proof: `pnpm check:outside-readers` (`unlistedReaders`, `staleEntries`),
//   `tests/outside-readers.test.ts`, and `scripts/run-outside-readers.ts`,
//   which pr.yml runs.
// - Tolerance: a path is seen where one literal climbs out, so one built
//   of single `".."`s, or with none, isn't. For a path that starts at the
//   root, or at a folder above what the entry lists, nothing checks that `reads` names every file read. The entries were
//   made from a record of what each test opened (#4306).
//
// Imports only Node's, so the scripts run with no install.
import { posix } from "node:path"

export type OutsideReader = {
  /** The test file, or a folder of them (ending `/`), from the repo root. */
  readonly test: string
  /** The files and folders (ending `/`) whose change runs it. */
  readonly reads: ReadonlyArray<string>
} & (
  | { readonly runs: "when-read-changes" }
  /** Not run for them on a pull request, and why that is enough. */
  | { readonly runs: "elsewhere"; readonly why: string }
)

const when = (test: string, reads: ReadonlyArray<string>): OutsideReader => ({
  test,
  reads,
  runs: "when-read-changes",
})
const elsewhere = (
  test: string,
  reads: ReadonlyArray<string>,
  why: string
): OutsideReader => ({ test, reads, runs: "elsewhere", why })

const WWW = "apps/www/src"
const OWN =
  "It climbs to the repo root to reach files of its own workspace, or of one it depends on."

/** By what a miss would cost, the dearest first. */
export const OUTSIDE_READERS: ReadonlyArray<OutsideReader> = [
  // Deletes branches.
  when("packages/eslint/tests/bucket-prune.test.ts", [
    "scripts/bucket-prune.sh",
  ]),
  // This list's own test.
  when("packages/eslint/tests/outside-readers.test.ts", [
    ".github/workflows/_detect-changes.yml",
  ]),
  // The phone app, which no pull request builds.
  when(`${WWW}/routes/__tests__/mobile-surface.test.ts`, [
    "apps/mobile/android/app/src/main/",
    "apps/mobile/review/policy.json",
  ]),
  // Which of the phone's Java reads the pairing's key or opens a connection (LA22).
  when(`${WWW}/lib/serving-privacy/__tests__/egress-choke-points.test.ts`, [
    "apps/mobile/android/app/src/main/java/",
  ]),
  when(`${WWW}/lib/phone-permissions/__tests__/launch-words.test.ts`, [
    "apps/mobile/android/app/src/androidTest/",
  ]),
  when(`${WWW}/lib/brand/favicon.test.ts`, [
    "apps/mobile/android/app/src/main/res/drawable/",
  ]),
  // What two sides of one exchange agree on.
  when("apps/mailbox/src/__tests__/core.test.ts", [
    "packages/job-desk/src/",
    "packages/ui/interview-week/src/lib/quickfire/set.ts",
    "packages/video-render/src/sample/videos/quickfire/cut-list.json",
  ]),
  when(
    "packages/ui/interview-week/src/lib/quickfire/__tests__/routine.test.ts",
    ["apps/mailbox/src/shape-checks.ts"]
  ),
  when("packages/ui/interview-week/src/lib/reading/__tests__/index.test.ts", [
    "apps/mailbox/src/reading-shapes.ts",
    "apps/mailbox/src/shape-checks.ts",
  ]),
  when("packages/job-desk/src/__tests__/home-index.test.ts", [
    "apps/mailbox/src/folders.ts",
  ]),
  when("packages/job-desk/src/__tests__/digest.test.ts", [
    "packages/ui/resume/src/",
    "packages/ui/resume/scripts/",
  ]),
  when("packages/server-routes/src/routes.consistency.test.ts", [
    "packages/contract-harness/routes.server.json",
  ]),
  // The render image, and what home's recorders and walks are given.
  when(`${WWW}/lib/render-image/__tests__/`, ["infra/render/"]),
  when(`${WWW}/lib/snips/__tests__/`, [
    ".github/workflows/snips-capture.yml",
    "apps/mobile/compat/stub-routes.json",
    "apps/mobile/snips/sample-routes.json",
  ]),
  when("packages/video-motion/src/__tests__/walk.test.ts", [
    "apps/www/tests/walk/",
    "apps/www/src/",
    "apps/mobile/snips/",
    "apps/mobile/walk/",
    "packages/ui/shared/src/components/ui/notice/",
    "packages/ui/rust-rounds/src/lib/week-play/words.ts",
  ]),
  when("packages/video-motion/src/__tests__/walkthrough.test.ts", [
    "apps/www/tests/walk/",
  ]),
  when("packages/video-motion/src/__tests__/walk-act.test.ts", [
    "apps/mobile/compat/",
  ]),
  when("packages/video-render/src/__tests__/bookends.test.ts", [
    "packages/video-motion/series/",
  ]),
  // Content, styles and settings read as they are.
  when("packages/ui/topik/src/", ["packages/some-content/prompts/"]),
  when("packages/ui/leetype/src/lib/leetype/proposition-register/__tests__/", [
    "docs/canon/complexity-witness-canon.typ",
  ]),
  when("packages/react-hooks/src/lib/use-mobile/use-mobile.test.tsx", [
    "packages/some-styles/tailwind.css",
  ]),
  // Every workspace's vitest config (VP1). A new extension's comes with its
  // entry in the lockfile.
  when("packages/some-vite-config/src/vitest/__tests__/presets.test.ts", [
    "apps/",
    "packages/",
    "extensions/common/vitest.config.ts",
    "extensions/some-censor/vitest.config.ts",
    "extensions/some-drama/vitest.config.ts",
    "extensions/some-filter/vitest.config.ts",
    "extensions/some-mujik/vitest.config.ts",
    "extensions/suspender-ledger/vitest.config.ts",
    "extensions/transport/vitest.config.ts",
    "pnpm-lock.yaml",
  ]),
  when("packages/ui/shared/src/components/ui/reading/index.test.tsx", [
    "apps/www/src/",
    "packages/ui/",
  ]),
  // Whose words say where a recording is (C2980).
  when("packages/eslint/tests/place-words.test.ts", [`${WWW}/`, "packages/"]),

  elsewhere(
    "packages/eslint/tests/extension-sign-inputs.test.ts",
    [".github/workflows/extension-sign-manual.yml"],
    "Repo guards runs it on every pull request (WS1)."
  ),
  elsewhere(
    "packages/eslint/tests/detect-changes.test.ts",
    [".github/workflows/_detect-changes.yml", "pnpm-workspace.yaml"],
    "Repo guards runs it on every pull request (CD1)."
  ),
  elsewhere(
    "packages/eslint/tests/microphone-exemptions.test.ts",
    ["apps/", "packages/", "extensions/", "scripts/"],
    "Repo guards runs it on every pull request (MIC7)."
  ),
  elsewhere(
    "packages/eslint/tests/workflow-guards.test.ts",
    [".github/workflows/server-route-snapshot.yml"],
    "`pnpm check:workflows` holds that file's fingerprint on every pull request (RS1)."
  ),
  elsewhere(
    "apps/www/tests/ui-fit/",
    ["packages/some-content/prompts/read-aloud-generator/sets/"],
    "A browser suite, which its own filter in _detect-changes.yml (`ui_fit`) runs, the sets its topik spec reads included."
  ),
  elsewhere(
    "packages/engagement/src/lib/__tests__/extensions.test.ts",
    ["extensions/"],
    "Most extensions' own pull requests run no Node job. A new extension that the list lacks is red on Trunk, and nothing reads the list until then."
  ),
  elsewhere(
    `${WWW}/landing/__tests__/show.test.ts`,
    ["CLAUDE.md"],
    "It checks only that CLAUDE.md is there, and every edit of it would start the four Node jobs."
  ),
  elsewhere(
    `${WWW}/lib/game-bites/__tests__/independence.test.ts`,
    ["packages/", "extensions/", "apps/"],
    "Outside what www depends on, it reads only each workspace's manifest and tsconfig, to resolve names."
  ),
  elsewhere(
    `${WWW}/lib/style-context/style-context.test.ts`,
    ["packages/", "extensions/", "apps/"],
    "Outside what www depends on, it reads only each workspace's manifest."
  ),
  elsewhere(
    `${WWW}/lib/demo/__tests__/load-time-modules.test.ts`,
    ["packages/"],
    "It reads the packages www loads, which www depends on, and some-content's one entry file."
  ),
  ...[
    `${WWW}/landing/__tests__/pool-dom.test.ts`,
    `${WWW}/landing/__tests__/render.test.ts`,
    `${WWW}/lib/home-link/__tests__/kinds.test.ts`,
    `${WWW}/lib/limits/__tests__/coverage.test.ts`,
    `${WWW}/lib/serving-privacy/__tests__/nginx-privacy.test.ts`,
    `${WWW}/providers/__tests__/tanstack-query.test.ts`,
    "apps/www/tests/local-mode/",
    "packages/eslint/tests/helpers/",
    "packages/eslint/tests/oxlint-typed.lint.test.ts",
  ].map((test) =>
    elsewhere(test, [`${test.split("/").slice(0, 2).join("/")}/`], OWN)
  ),
]

/** Whether `file` is `entry`, or under it when `entry` is a folder. */
export const covers = (entry: string, file: string): boolean =>
  entry.endsWith("/") ? file.startsWith(entry) : file === entry

/** Each workspace's folder, with the folders of all it depends on. */
export type Workspaces = ReadonlyMap<string, ReadonlySet<string>>

/** The workspace graph, from each manifest's folder and text. */
export function workspacesOf(
  manifests: ReadonlyMap<string, string>
): Workspaces {
  const byName = new Map<string, string>()
  const names = new Map<string, ReadonlyArray<string>>()
  for (const [dir, text] of manifests) {
    const manifest: unknown = JSON.parse(text)
    const field = (key: string): unknown => Reflect.get(Object(manifest), key)
    const name = field("name")
    if (typeof name === "string") byName.set(name, dir)
    names.set(
      dir,
      ["dependencies", "devDependencies", "peerDependencies"].flatMap((key) => {
        const deps = field(key)
        return typeof deps === "object" && deps !== null
          ? Object.keys(deps)
          : []
      })
    )
  }
  const reach = (dir: string, seen: Set<string>): Set<string> => {
    for (const name of names.get(dir) ?? []) {
      const next = byName.get(name)
      if (next === undefined || seen.has(next)) continue
      seen.add(next)
      reach(next, seen)
    }
    return seen
  }
  return new Map(
    [...names.keys()].map((dir) => [dir, reach(dir, new Set([dir]))])
  )
}

/** The workspace folder `file` is in, or null for one in none. */
export function workspaceOf(
  file: string,
  workspaces: Workspaces
): string | null {
  let dir = posix.dirname(file)
  while (dir !== ".") {
    if (workspaces.has(dir)) return dir
    dir = posix.dirname(dir)
  }
  return null
}

const TEST_CODE =
  /\.(test|spec)\.[cm]?[jt]sx?$|\/(__tests__|tests)\/.*\.[cm]?[jt]sx?$/

/** Test files, and the helpers in a test folder. */
export const isTestCode = (file: string): boolean =>
  TEST_CODE.test(file) && !file.includes("/lint-fixtures/")

// Up to a `${`, so a template's fixed start counts.
const CLIMB = /["'`]((?:\.\.\/)*\.\.(?:\/[^"'`$\n]*)?)/g

export type OutsideRead = {
  readonly test: string
  readonly line: number
  readonly reads: string
}

/**
 * The relative paths in `text` that leave `file`'s workspace for something
 * that `exists`, in no workspace it depends on. The repo root, or a folder of
 * workspaces, is one: what is read under it can't be told from here.
 */
export function outsideReads(
  file: string,
  text: string,
  workspaces: Workspaces,
  exists: (path: string) => boolean
): Array<OutsideRead> {
  const own = workspaceOf(file, workspaces)
  if (own === null) return []
  const known = workspaces.get(own) ?? new Set<string>()
  return [...text.matchAll(CLIMB)].flatMap((match) => {
    const climb = match[1] ?? ""
    // From the file, or from the workspace, where a test is run.
    const target = [posix.dirname(file), own]
      .map((base) => posix.join(base, climb).replace(/\/$/, ""))
      .find((path) => !path.startsWith("..") && exists(path))
    if (target === undefined) return []
    const home = workspaces.has(target)
      ? target
      : workspaceOf(target, workspaces)
    if (home !== null && known.has(home)) return []
    const line = text.slice(0, match.index).split("\n").length
    return [{ test: file, line, reads: target }]
  })
}

/**
 * Whether `entry` says its test reads `target`. The root, or a folder above
 * what it lists, says only how a path starts, so the entry answers for it.
 */
const says = (entry: OutsideReader, target: string): boolean =>
  target === "." ||
  entry.reads.some(
    (read) =>
      covers(read, target) ||
      covers(read, `${target}/`) ||
      read.startsWith(`${target}/`)
  )

/** The outside reads no entry lists: its test, or what it reads. */
export const unlistedReaders = (
  reads: ReadonlyArray<OutsideRead>,
  entries: ReadonlyArray<OutsideReader> = OUTSIDE_READERS
): Array<OutsideRead> =>
  reads.filter(
    ({ test, reads: target }) =>
      !entries.some((entry) => covers(entry.test, test) && says(entry, target))
  )

/** The paths an entry names that aren't there. */
export const staleEntries = (
  exists: (path: string) => boolean,
  entries: ReadonlyArray<OutsideReader> = OUTSIDE_READERS
): Array<string> =>
  entries
    .flatMap(({ test, reads }) => [test, ...reads])
    .filter((path) => !exists(path.replace(/\/$/, "")))

/**
 * The tests to run for `changed`, by workspace. One whose own workspace
 * changed is left out: turbo has selected it.
 */
export function readersToRun(
  changed: ReadonlyArray<string>,
  workspaces: Workspaces,
  entries: ReadonlyArray<OutsideReader> = OUTSIDE_READERS
): ReadonlyMap<string, ReadonlyArray<string>> {
  const run = new Map<string, Array<string>>()
  const touched = new Set(changed.map((file) => workspaceOf(file, workspaces)))
  for (const entry of entries) {
    if (entry.runs !== "when-read-changes") continue
    const dir = workspaceOf(`${entry.test}x`, workspaces)
    if (dir === null || touched.has(dir)) continue
    if (!changed.some((file) => entry.reads.some((read) => covers(read, file))))
      continue
    run.set(dir, [...(run.get(dir) ?? []), entry.test.slice(dir.length + 1)])
  }
  return run
}
