import fs from "node:fs"
import path from "node:path"

/**
 * Find nearest package root (directory containing package.json)
 */
function getPackageRoot(file) {
  let dir = path.dirname(path.resolve(file))
  const root = path.parse(dir).root

  while (dir !== root) {
    if (fs.existsSync(path.join(dir, "package.json"))) {
      return dir
    }
    dir = path.dirname(dir)
  }

  return null
}

/**
 * Shared grouping utility
 */
function groupByPackage(files) {
  const byPackage = new Map()

  for (const file of files) {
    const packageRoot = getPackageRoot(file) ?? process.cwd()

    const existing = byPackage.get(packageRoot)
    if (existing) {
      existing.push(file)
    } else {
      byPackage.set(packageRoot, [file])
    }
  }

  return byPackage
}

const ESLINT_CHUNK_SIZE = 8

/**
 * `public/` directories (packages/some-content/public, packages/ui/*\/public)
 * hold static assets/data, not project source - some of them (e.g. leetype's
 * demo code samples) happen to use source-like extensions like `.ts` so
 * they're syntax-highlighted correctly at runtime, but they don't belong to
 * any package's tsconfig and shouldn't be run through project-aware
 * ESLint/tsc, which require one.
 */
function isProjectSource(file) {
  return !path.resolve(file).split(path.sep).includes("public")
}

/**
 * Escapes a value for safe interpolation inside a double-quoted string in
 * the nested `sh -c '...'` invocations below (e.g. TanStack Router's
 * $paramName.tsx files need their `$` escaped so the shell doesn't try to
 * expand it as a variable). Order matters: backslashes must be escaped
 * first, otherwise the backslashes introduced by the later replacements
 * would themselves get doubled.
 */
function escapeForDoubleQuotedShell(value) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/`/g, "\\`")
    .replace(/\$/g, "\\$")
}

/**
 * ESLint per-package execution, chunked to cap per-invocation memory.
 */
function buildEslintCommands(files) {
  const grouped = groupByPackage(files.filter(isProjectSource))
  const commands = []

  for (const [pkgRoot, pkgFiles] of grouped.entries()) {
    const safePkgRoot = escapeForDoubleQuotedShell(pkgRoot)
    for (let i = 0; i < pkgFiles.length; i += ESLINT_CHUNK_SIZE) {
      const chunk = pkgFiles.slice(i, i + ESLINT_CHUNK_SIZE)
      const relative = chunk
        .map(
          (f) => `"${escapeForDoubleQuotedShell(path.relative(pkgRoot, f))}"`
        )
        .join(" ")

      commands.push(
        [
          "sh -c",
          `'cd "${safePkgRoot}" && eslint --fix --no-ignore ${relative}'`,
        ].join(" ")
      )
    }
  }

  return commands
}

/**
 * TypeScript per-package execution (project-based)
 *
 * Prefers tsconfig.build.json when a package has one - that's the config
 * each package's own `build` script type-checks against (excluding
 * stories/demo/recap sources and other packages' source trees pulled in
 * only for editor tooling), so it's the meaningful gate for a commit hook.
 * Falls back to tsconfig.json for packages that don't define a build config.
 */
function buildTscCommands(files) {
  const grouped = groupByPackage(files.filter(isProjectSource))

  return [...grouped.keys()].map((pkgRoot) => {
    const project = fs.existsSync(path.join(pkgRoot, "tsconfig.build.json"))
      ? "tsconfig.build.json"
      : "tsconfig.json"
    const safePkgRoot = escapeForDoubleQuotedShell(pkgRoot)
    return [
      "sh -c",
      `'cd "${safePkgRoot}" && tsc -p ${project} --noEmit'`,
    ].join(" ")
  })
}

const config = {
  "**/*.{js,mjs,ts,tsx}": buildEslintCommands,
  // The type-aware rules (C2160): one run from the root, where
  // .oxlintrc.json sits; it finds each file's tsconfig itself and skips what
  // the config ignores (`public/` included), even when handed the path.
  "**/*.{ts,tsx,cts,mts}": [
    "oxlint --type-aware --no-error-on-unmatched-pattern",
  ],
  "**/*.{ts,tsx}": buildTscCommands,
  // Oxfmt skips what .oxfmtrc.jsonc ignores even when handed the path, and
  // the flag keeps a commit of only ignored files from failing.
  "**/*.{js,mjs,cjs,ts,mts,cts,tsx,md,mdx,json,jsonc,yml,yaml,css,html}": [
    "oxfmt --no-error-on-unmatched-pattern",
  ],

  "**/*.css": ["stylelint --allow-empty-input"],
}

export default config
