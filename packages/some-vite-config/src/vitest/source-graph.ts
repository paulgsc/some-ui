import { existsSync, readFileSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import type {
  ExportAllDeclaration,
  ExportNamedDeclaration,
  ImportDeclaration,
  Node,
} from "oxc-parser"

import {
  forEachChild,
  lineOf,
  parseSource,
  stringText,
} from "@some-ui/eslint-kit/syntax"

/** How a package's own imports name its source. */
export type SourceGraph = {
  /** Where the walk's paths are read from, absolute: the package's `src`, or a monorepo's root for a walk across workspaces (`beyond`). */
  readonly src: string
  /**
   * Specifiers that name the package's own code. A key ending in `/` is a
   * prefix mapped to a directory under `src` (`"@speech/": ""`); any other
   * key is an exact specifier mapped to a file (`"@some-ui/speech":
   * "index.ts"`).
   */
  readonly aliases: Readonly<Record<string, string>>
  /**
   * Follow type-only imports too (`import type`, and an inline
   * `import("./x").T`). Off, the walk is what a bundle reaches; on, it is every
   * module whose vocabulary the entry can name.
   */
  readonly types?: boolean
  /**
   * Where a specifier the aliases don't name leads, for a walk across a
   * monorepo's workspaces: a source file to walk into (absolute), or null to
   * leave it a package. Without it, every such specifier is a package.
   */
  readonly beyond?: (specifier: string, from: string) => string | null
  /**
   * Leave an asset (JSON, a stylesheet, media, fonts, a `?raw` text) or a
   * Vite virtual module alone as a package, rather than fail to resolve it.
   */
  readonly assets?: boolean
}

export type Reached = {
  /** Every file reached, relative to `src`. */
  readonly files: ReadonlySet<string>
  /** Every other package named by a followed import. */
  readonly packages: ReadonlySet<string>
  /**
   * The packages among those that a runtime import names, each with where
   * (`<file relative to src>:<line>`). A package only a type import names is
   * in `packages` and not here.
   */
  readonly values: ReadonlyMap<string, ReadonlyArray<string>>
  /**
   * Imports the walk cannot follow, with where: an `import()` whose specifier
   * is not a string literal, an `import.meta.glob`, and a `new URL(…,
   * import.meta.url)`, which a worker built from it runs.
   */
  readonly unreadable: ReadonlyArray<string>
  /** How each file was first reached: the file that imported it, both relative to `src`. */
  readonly via: ReadonlyMap<string, string>
  /** Every file each reached file imports, relative to `src`. */
  readonly imports: ReadonlyMap<string, ReadonlySet<string>>
}

const CANDIDATES = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]

/**
 * What an import names that is no source to walk: an asset, a source file
 * read as text (`?raw`), a Vite virtual module. A code file's `?url` is not
 * one: a worker built from it runs it, so it fails to resolve, loudly.
 */
const NOT_SOURCE =
  /\.(json|css|md|txt|vtt|svg|png|jpe?g|webp|avif|gif|ico|mp3|mp4|webm|m4a|aac|flac|wav|ogg|woff2?|ttf|otf|wasm|onnx|bin)(\?.*)?$|\?raw$|^virtual:/

/** A source file for an import of the package's own code, or null. */
function resolveImport(
  graph: SourceGraph,
  from: string,
  specifier: string
): string | null {
  if (graph.assets === true && NOT_SOURCE.test(specifier)) return null
  let base: string | null = specifier.startsWith(".")
    ? join(dirname(from), specifier)
    : null
  for (const [alias, target] of Object.entries(graph.aliases)) {
    if (
      alias.endsWith("/") ? specifier.startsWith(alias) : specifier === alias
    ) {
      base = join(
        graph.src,
        target,
        alias.endsWith("/") ? specifier.slice(alias.length) : ""
      )
      break
    }
  }
  if (base === null) return graph.beyond?.(specifier, from) ?? null
  for (const suffix of CANDIDATES) {
    const path = `${base}${suffix}`
    if (/\.tsx?$/.test(path) && existsSync(path)) return path
  }
  throw new Error(`cannot resolve "${specifier}" from ${from}`)
}

/** Whether `node` is `import.meta.url`. */
const isImportMetaUrl = (node: Node | undefined): boolean =>
  node !== undefined &&
  node.type === "MemberExpression" &&
  !node.computed &&
  node.property.type === "Identifier" &&
  node.property.name === "url" &&
  node.object.type === "MetaProperty"

/** Whether an import or export declaration survives type erasure. */
function isRuntime(
  node: ImportDeclaration | ExportNamedDeclaration | ExportAllDeclaration
): boolean {
  if (node.type === "ExportAllDeclaration") return node.exportKind !== "type"
  if (node.type === "ExportNamedDeclaration") {
    if (node.exportKind === "type") return false
    if (node.specifiers.length > 0)
      return node.specifiers.some((element) => element.exportKind !== "type")
    return true
  }
  if (node.importKind === "type") return false
  const specifiers = node.specifiers
  if (specifiers.length === 0) return true // a side-effect import, or `{}`
  return specifiers.some(
    (specifier) =>
      specifier.type !== "ImportSpecifier" || specifier.importKind !== "type"
  )
}

/**
 * Every file the `entries` (relative to `src`) reach, and every other
 * package they name. An import of the package's own code that resolves to
 * no file throws, so a walk never ends early without saying so.
 */
export function reachedFrom(
  graph: SourceGraph,
  entries: string | ReadonlyArray<string>
): Reached {
  const seen = new Set<string>()
  const via = new Map<string, string>()
  const imports = new Map<string, Set<string>>()
  const packages = new Set<string>()
  const values = new Map<string, Array<string>>()
  const unreadable: Array<string> = []
  const visit = (file: string, parent: string | null): void => {
    if (seen.has(file)) return
    seen.add(file)
    if (parent !== null)
      via.set(relative(graph.src, file), relative(graph.src, parent))
    const text = readFileSync(file, "utf-8")
    const source = parseSource(file, text)
    const where = (node: Node): string =>
      `${relative(graph.src, file)}:${lineOf(text, node.start)}`
    const follow = (specifier: Node | null, runtime: boolean): void => {
      if (!specifier) return
      const named = stringText(specifier)
      if (named === null) {
        unreadable.push(where(specifier))
        return
      }
      const target = resolveImport(graph, file, named)
      if (target) {
        const from = relative(graph.src, file)
        imports.set(
          from,
          (imports.get(from) ?? new Set()).add(relative(graph.src, target))
        )
        visit(target, file)
      } else {
        packages.add(named)
        if (runtime) {
          const sites = values.get(named) ?? []
          sites.push(where(specifier))
          values.set(named, sites)
        }
      }
    }
    // Every node, not only top-level statements: a lazy `import()` anywhere
    // reaches its module as surely as a static import does.
    const walk = (node: Node): void => {
      if (
        node.type === "ImportDeclaration" ||
        node.type === "ExportNamedDeclaration" ||
        node.type === "ExportAllDeclaration"
      ) {
        const runtime = isRuntime(node)
        if (graph.types === true || runtime) {
          follow(node.source, runtime)
        }
      } else if (
        node.type === "TSImportEqualsDeclaration" &&
        (graph.types === true || node.importKind !== "type") &&
        node.moduleReference.type === "TSExternalModuleReference"
      ) {
        follow(node.moduleReference.expression, node.importKind !== "type")
      } else if (node.type === "ImportExpression") {
        follow(node.source, true)
      } else if (graph.types === true && node.type === "TSImportType") {
        follow(node.source, false)
      } else if (
        node.type === "CallExpression" &&
        node.callee.type === "MemberExpression" &&
        !node.callee.computed &&
        node.callee.object.type === "MetaProperty" &&
        node.callee.property.type === "Identifier" &&
        node.callee.property.name.startsWith("glob")
      ) {
        unreadable.push(where(node))
      } else if (
        node.type === "NewExpression" &&
        node.callee.type === "Identifier" &&
        node.callee.name === "URL" &&
        isImportMetaUrl(node.arguments.at(1))
      ) {
        unreadable.push(where(node))
      }
      forEachChild(node, walk)
    }
    walk(source)
  }
  for (const entry of typeof entries === "string" ? [entries] : entries)
    visit(join(graph.src, entry), null)
  return {
    files: new Set([...seen].map((file) => relative(graph.src, file))),
    packages,
    values,
    unreadable,
    via,
    imports,
  }
}
