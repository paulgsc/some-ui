import { existsSync, readFileSync } from "node:fs"
import { isBuiltin } from "node:module"
import { dirname, join } from "node:path"
import type * as ESTree from "estree"
import picomatch from "picomatch"

import type { Rule } from "./rule-api.js"

/**
 * import-x's `no-extraneous-dependencies`, which Oxlint's import plugin does
 * not carry (C2191): a module imports only the packages its own
 * `package.json` declares, and a devDependency only from a file the
 * `devDependencies` globs name.
 *
 * import-x resolved each specifier to tell a package from a path alias. This
 * rule asks the file system instead: a specifier names a package when that
 * name is a directory in a `node_modules` above the file. A path alias
 * (`@/lib`, `@topik/core`) is in none, nor is a module nothing installs,
 * which import-x skipped as unresolved too. Type-only imports are skipped,
 * as import-x's `includeTypes: false` default did.
 */
type Manifest = {
  dir: string
  name: string | undefined
  exports: boolean
  dependencies: Set<string>
  devDependencies: Set<string>
  peerDependencies: Set<string>
  optionalDependencies: Set<string>
}

type Options = { devDependencies?: boolean | Array<string> }

const manifests = new Map<string, Manifest | null>()
const installed = new Map<string, boolean>()

function readManifest(path: string, dir: string): Manifest | null {
  try {
    const pkg: Record<string, unknown> = JSON.parse(readFileSync(path, "utf8"))
    const keys = (field: string): Set<string> => {
      const value = pkg[field]
      return new Set(
        typeof value === "object" && value !== null ? Object.keys(value) : []
      )
    }
    return {
      dir,
      name: typeof pkg.name === "string" ? pkg.name : undefined,
      exports: pkg.exports !== undefined,
      dependencies: keys("dependencies"),
      devDependencies: keys("devDependencies"),
      peerDependencies: keys("peerDependencies"),
      optionalDependencies: keys("optionalDependencies"),
    }
  } catch {
    return null
  }
}

/** The nearest `package.json` above `file`, read once per directory. */
function manifestFor(file: string): Manifest | null {
  const walked: Array<string> = []
  let dir = dirname(file)
  for (;;) {
    const known = manifests.get(dir)
    if (known !== undefined) {
      for (const d of walked) manifests.set(d, known)
      return known
    }
    walked.push(dir)
    const path = join(dir, "package.json")
    if (existsSync(path)) {
      const manifest = readManifest(path, dir)
      for (const d of walked) manifests.set(d, manifest)
      return manifest
    }
    const parent = dirname(dir)
    if (parent === dir) {
      for (const d of walked) manifests.set(d, null)
      return null
    }
    dir = parent
  }
}

/** Whether `name` is installed in a `node_modules` at or above `dir`. */
function isInstalled(name: string, dir: string): boolean {
  const key = `${dir}\0${name}`
  const known = installed.get(key)
  if (known !== undefined) return known
  let at = dir
  let found = false
  for (;;) {
    if (existsSync(join(at, "node_modules", name))) {
      found = true
      break
    }
    const parent = dirname(at)
    if (parent === at) break
    at = parent
  }
  installed.set(key, found)
  return found
}

/** `@scope/name/sub` → `@scope/name`; `name/sub` → `name`; else null. */
function packageName(specifier: string): string | null {
  if (
    specifier.startsWith(".") ||
    specifier.startsWith("/") ||
    specifier.includes(":") ||
    isBuiltin(specifier)
  ) {
    return null
  }
  const parts = specifier.split("/")
  const [first = "", second = ""] = parts
  if (!specifier.startsWith("@")) return first === "" ? null : first
  return first === "@" || second === "" ? null : `${first}/${second}`
}

type ModuleNode =
  | ESTree.ImportDeclaration
  | ESTree.ExportNamedDeclaration
  | ESTree.ExportAllDeclaration

/** `import type …`, `export type …`, or every specifier `type`-qualified. */
function isTypeOnly(node: ModuleNode): boolean {
  const kind = (value: object): unknown =>
    "importKind" in value
      ? value.importKind
      : "exportKind" in value
        ? value.exportKind
        : undefined
  if (kind(node) === "type") return true
  if (node.type === "ExportAllDeclaration") return false
  const specifiers: ReadonlyArray<object> = node.specifiers
  return (
    specifiers.length > 0 && specifiers.every((spec) => kind(spec) === "type")
  )
}

export const noExtraneousDependencies: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Forbid importing a package the nearest package.json does not declare (import-x's no-extraneous-dependencies)",
    },
    schema: [
      {
        type: "object",
        properties: {
          devDependencies: { type: ["boolean", "array"] },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      missing:
        "'{{packageName}}' should be listed in the project's dependencies. Run 'npm i -S {{packageName}}' to add it",
      devDep:
        "'{{packageName}}' should be listed in the project's dependencies, not devDependencies.",
      selfImport:
        "'{{packageName}}' imports itself, and its package.json has no `exports` to resolve that by.",
    },
  },
  create(context) {
    const options: Options = context.options[0] ?? {}
    const filename = context.filename
    const manifest = manifestFor(filename)
    if (manifest === null) return {}
    const dev = options.devDependencies ?? true
    const allowDev =
      typeof dev === "boolean"
        ? dev
        : dev.some((glob) => picomatch.isMatch(filename, glob, { dot: true }))

    function check(node: ESTree.Node, specifier: unknown): void {
      if (typeof specifier !== "string" || manifest === null) return
      const name = packageName(specifier)
      if (name === null) return
      if (name === manifest.name) {
        if (!manifest.exports) {
          context.report({
            node,
            messageId: "selfImport",
            data: { packageName: name },
          })
        }
        return
      }
      if (!isInstalled(name, dirname(filename))) return
      if (
        manifest.dependencies.has(name) ||
        manifest.peerDependencies.has(name) ||
        manifest.optionalDependencies.has(name)
      ) {
        return
      }
      if (manifest.devDependencies.has(name)) {
        if (allowDev) return
        context.report({
          node,
          messageId: "devDep",
          data: { packageName: name },
        })
        return
      }
      context.report({
        node,
        messageId: "missing",
        data: { packageName: name },
      })
    }

    function checkModule(node: ModuleNode): void {
      if (node.source === null || node.source === undefined) return
      if (isTypeOnly(node)) return
      check(node.source, node.source.value)
    }

    return {
      ImportDeclaration: checkModule,
      ExportNamedDeclaration: checkModule,
      ExportAllDeclaration: checkModule,
      ImportExpression(node): void {
        if (node.source.type === "Literal")
          check(node.source, node.source.value)
      },
      CallExpression(node): void {
        const [argument] = node.arguments
        if (
          node.callee.type === "Identifier" &&
          node.callee.name === "require" &&
          node.arguments.length === 1 &&
          argument?.type === "Literal"
        ) {
          check(argument, argument.value)
        }
      },
    }
  },
}
