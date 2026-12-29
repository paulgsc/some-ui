import { readdirSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"
import type {
  DummyRule,
  ExternalPluginEntry,
  OxlintConfig,
  OxlintEnv,
  OxlintGlobals,
  OxlintOverride,
} from "oxlint"

/**
 * The kit's configs are ordered blocks, as ESLint's flat config was, and
 * `defineConfig` turns a list of them into the one Oxlint config a
 * workspace's `oxlint.config.ts` exports (C2190). Each block becomes an
 * Oxlint override in the same order: a later block replaces an earlier one's
 * value for a rule, options and all.
 *
 * - `files` is optional: a block without it covers every file.
 * - `excludeFiles` is flat config's `ignores` beside `files`.
 * - A block holding only `ignorePatterns` is flat config's global `ignores`.
 *
 * One difference from flat config is guarded here: Oxlint drops a rule's
 * options when a later block names only its severity, where ESLint kept them.
 * `defineConfig` throws on such a block instead of letting the rule run with
 * no options.
 */
export type Rules = Record<string, DummyRule>

export type Block = {
  readonly files?: ReadonlyArray<string>
  readonly excludeFiles?: ReadonlyArray<string>
  readonly rules?: Rules
  readonly globals?: OxlintGlobals
  readonly env?: OxlintEnv
  readonly ignorePatterns?: undefined
}

export type IgnoreBlock = { readonly ignorePatterns: ReadonlyArray<string> }

export type Preset = ReadonlyArray<Block | IgnoreBlock>

/**
 * What a workspace's `oxlint.config.ts` exports. Named here because a
 * workspace that emits that file's declaration can't name `oxlint`'s own type,
 * since it doesn't install `oxlint` (TS2883). The intersection keeps this name:
 * a bare alias is written out as `oxlint`'s.
 */
export type LintConfig = OxlintConfig & Record<never, never>

/** The kit's root: `dist/esm/define-config.js` built, `src/` under vitest. */
const KIT_ROOT = path.resolve(
  fileURLToPath(import.meta.url),
  import.meta.url.includes("/dist/") ? "../../.." : "../.."
)
const PLUGIN_DIR = path.join(KIT_ROOT, "dist/esm/plugins")

/**
 * Every house plugin, one module each under `dist/esm/plugins/`, plus the
 * third-party plugin Oxlint has no built-in for. All are loaded for every
 * workspace; a plugin whose rules no block turns on costs only its load.
 */
function jsPlugins(): Array<ExternalPluginEntry> {
  const house = readdirSync(PLUGIN_DIR)
    .filter((file) => file.endsWith(".js"))
    .sort()
    .map((file) => ({
      name: file.slice(0, -".js".length),
      specifier: path.join(PLUGIN_DIR, file),
    }))
  const require = createRequire(path.join(KIT_ROOT, "package.json"))
  return [
    ...house,
    {
      name: "react-you-might-not-need-an-effect",
      specifier:
        require.resolve("eslint-plugin-react-you-might-not-need-an-effect"),
    },
  ]
}

/** What no workspace lints: build output, generated and vendored files. */
const BASE_IGNORES: ReadonlyArray<string> = [
  "**/jest.config.js",
  "**/tailwind.config.js",
  "**/node_modules/**",
  "**/dist/**",
  "**/public/**",
  "**/fixtures/**",
  "**/coverage/**",
  "**/__snapshots__/**",
  "**/.docusaurus/**",
  "**/*.cache/**",
  "**/build/**",
  "**/out/**",
  "**/.next/**",
  ".stylelintrc.mjs",
  "**/vite-env.d.ts",
  ".playwright*/**",
  ".chromium*/**",
  "playwright-report/**",
  "test-results/**",
  "blob-report/**",
]

const isIgnoreBlock = (block: Block | IgnoreBlock): block is IgnoreBlock =>
  block.ignorePatterns !== undefined

/** A rule entry's level: 0 off, 1 warn, 2 error, however it is spelled. */
export function severityOf(rule: DummyRule | undefined): 0 | 1 | 2 {
  if (rule === undefined) return 0
  const level: unknown = Array.isArray(rule) ? rule[0] : rule
  if (level === "warn" || level === 1) return 1
  if (level === "error" || level === "deny" || level === 2) return 2
  return 0
}

const isOff = (rule: DummyRule): boolean => severityOf(rule) === 0

const hasOptions = (rule: DummyRule): boolean =>
  Array.isArray(rule) && rule.length > 1

export function defineConfig(...presets: Array<Preset>): LintConfig {
  const blocks = presets.flat()
  const ignorePatterns = [...BASE_IGNORES]
  const overrides: Array<OxlintOverride> = []
  const optioned = new Set<string>()

  for (const block of blocks) {
    if (isIgnoreBlock(block)) {
      ignorePatterns.push(...block.ignorePatterns)
      continue
    }
    const rules = block.rules ?? {}
    for (const [name, rule] of Object.entries(rules)) {
      if (hasOptions(rule)) optioned.add(name)
      else if (optioned.has(name) && !isOff(rule)) {
        throw new Error(
          `${name}: a block sets only its severity after one gave it options. Oxlint would run it with none; restate the options.`
        )
      }
    }
    overrides.push({
      files: [...(block.files ?? ["**"])],
      ...(block.excludeFiles ? { excludeFiles: [...block.excludeFiles] } : {}),
      ...(block.globals ? { globals: block.globals } : {}),
      ...(block.env ? { env: block.env } : {}),
      rules,
    })
  }

  return {
    plugins: ["eslint", "typescript", "unicorn", "react", "jsx-a11y", "import"],
    jsPlugins: jsPlugins(),
    // Only what a block turns on.
    categories: {
      correctness: "off",
      suspicious: "off",
      pedantic: "off",
      perf: "off",
      style: "off",
      restriction: "off",
      nursery: "off",
    },
    env: { browser: true, node: true, es2020: true },
    globals: { browser: "readonly", chrome: "readonly" },
    ignorePatterns,
    overrides,
  }
}
