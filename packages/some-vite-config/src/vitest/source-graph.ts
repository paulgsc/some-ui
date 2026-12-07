import { existsSync, readFileSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import ts from "typescript"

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
   * Leave an asset (JSON, a stylesheet, media, fonts, `?raw` or `?url`) or a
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
const isImportMetaUrl = (node: ts.Expression | undefined): boolean =>
  node !== undefined &&
  ts.isPropertyAccessExpression(node) &&
  node.name.text === "url" &&
  ts.isMetaProperty(node.expression)

/** Whether an import or export declaration survives type erasure. */
function isRuntime(node: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
  if (ts.isExportDeclaration(node)) {
    if (node.isTypeOnly) return false
    const clause = node.exportClause
    if (clause && ts.isNamedExports(clause) && clause.elements.length > 0) {
      return clause.elements.some((element) => !element.isTypeOnly)
    }
    return true
  }
  const clause = node.importClause
  if (!clause) return true // a side-effect import
  if (clause.phaseModifier === ts.SyntaxKind.TypeKeyword) return false
  if (clause.name) return true
  const bindings = clause.namedBindings
  if (!bindings || ts.isNamespaceImport(bindings)) return true
  return (
    bindings.elements.length === 0 ||
    bindings.elements.some((element) => !element.isTypeOnly)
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
    const source = ts.createSourceFile(
      file,
      readFileSync(file, "utf-8"),
      ts.ScriptTarget.Latest
    )
    const where = (node: ts.Node): string =>
      `${relative(graph.src, file)}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}`
    const follow = (
      specifier: ts.Expression | undefined,
      runtime: boolean
    ): void => {
      if (!specifier) return
      if (!ts.isStringLiteralLike(specifier)) {
        unreadable.push(where(specifier))
        return
      }
      const target = resolveImport(graph, file, specifier.text)
      if (target) {
        const from = relative(graph.src, file)
        imports.set(
          from,
          (imports.get(from) ?? new Set()).add(relative(graph.src, target))
        )
        visit(target, file)
      } else {
        packages.add(specifier.text)
        if (runtime) {
          const named = values.get(specifier.text) ?? []
          named.push(where(specifier))
          values.set(specifier.text, named)
        }
      }
    }
    // Every node, not only top-level statements: a lazy `import()` anywhere
    // reaches its module as surely as a static import does.
    const walk = (node: ts.Node): void => {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        const runtime = isRuntime(node)
        if (graph.types === true || runtime) {
          follow(node.moduleSpecifier, runtime)
        }
      } else if (
        ts.isImportEqualsDeclaration(node) &&
        (graph.types === true || !node.isTypeOnly) &&
        ts.isExternalModuleReference(node.moduleReference)
      ) {
        follow(node.moduleReference.expression, !node.isTypeOnly)
      } else if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword
      ) {
        follow(node.arguments[0], true)
      } else if (
        graph.types === true &&
        ts.isImportTypeNode(node) &&
        ts.isLiteralTypeNode(node.argument) &&
        ts.isStringLiteralLike(node.argument.literal)
      ) {
        follow(node.argument.literal, false)
      } else if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isMetaProperty(node.expression.expression) &&
        node.expression.name.text.startsWith("glob")
      ) {
        unreadable.push(where(node))
      } else if (
        ts.isNewExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "URL" &&
        isImportMetaUrl(node.arguments?.at(1))
      ) {
        unreadable.push(where(node))
      }
      ts.forEachChild(node, walk)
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
