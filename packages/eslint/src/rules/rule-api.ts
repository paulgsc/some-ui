/**
 * The plugin API the house rules are written against: ESLint's rule API,
 * which Oxlint's JS plugins run (C2190), typed over `@types/estree` as
 * ESLint's own declarations were. Only what a rule here uses is declared.
 *
 * Oxlint's own types (`@oxlint/plugins`) describe its oxc-shaped AST, whose
 * node names differ from ESTree's (`StaticMemberExpression`, `StringLiteral`);
 * the nodes a rule receives at runtime are ESTree's, which these name.
 * `@types/eslint` would declare ESLint's whole runtime (code paths, languages,
 * the Linter class), most of which Oxlint does not run; this declares only
 * what the rules call, so a rule cannot reach for what Oxlint lacks.
 */
import type * as ESTree from "estree"

export declare namespace Rule {
  /** What every node but the Program carries besides its ESTree shape. */
  type NodeParentExtension = { parent: Node }
  type Node =
    | (ESTree.Program & { parent: null })
    | (Exclude<ESTree.Node, ESTree.Program> & NodeParentExtension)

  type RuleMetaData = {
    type?: "problem" | "suggestion" | "layout"
    docs?: { description?: string; url?: string }
    fixable?: "code" | "whitespace"
    schema?: ReadonlyArray<unknown> | Record<string, unknown> | false
    messages?: Record<string, string>
    defaultOptions?: ReadonlyArray<unknown>
  }

  type ReportFixer = {
    insertTextAfter: (nodeOrToken: Located, text: string) => Fix
    insertTextBefore: (nodeOrToken: Located, text: string) => Fix
    replaceText: (nodeOrToken: Located, text: string) => Fix
    remove: (nodeOrToken: Located) => Fix
  }
  type Fix = { range: readonly [number, number]; text: string }

  type ReportDescriptor = (
    | { node: ESTree.Node }
    | {
        loc:
          | ESTree.SourceLocation
          | { start: ESTree.Position; end: ESTree.Position }
      }
  ) &
    ({ messageId: string } | { message: string }) & {
      data?: Record<string, string | number>
      fix?: (fixer: ReportFixer) => Fix | ReadonlyArray<Fix> | null
    }

  type RuleContext = {
    readonly id: string
    // ESLint's own type for a rule's options: each rule reads them against
    // the `meta.schema` Oxlint has already validated them by.
    // oxlint-disable-next-line typescript/no-explicit-any -- see above
    readonly options: ReadonlyArray<any>
    readonly filename: string
    readonly sourceCode: SourceCode
    report: (descriptor: ReportDescriptor) => void
  }

  /** A handler for each ESTree node type, by its key, as ESLint types it. */
  type NodeListener = {
    [T in Node["type"]]?:
      | ((node: Extract<Node, { type: T }>) => void)
      | undefined
  }

  // An interface, as ESLint's is: a type alias cannot extend the node map
  // with an index signature its members' narrower handlers satisfy.
  // oxlint-disable-next-line typescript/consistent-type-definitions -- see above
  interface RuleListener extends NodeListener {
    // Any other key is a selector (`"TSAsExpression, TSSatisfiesExpression"`,
    // `"Program:exit"`), whose node type a string cannot name.
    // oxlint-disable-next-line typescript/no-explicit-any -- see above
    [selector: string]: ((node: any) => void) | undefined
  }

  type RuleModule = {
    meta?: RuleMetaData
    create: (context: RuleContext) => RuleListener
  }
}

/** A node or token, anything with a source range. */
type Located = { range?: [number, number] | undefined }

type Token = {
  type: string
  value: string
  range: [number, number]
  loc: ESTree.SourceLocation
}

export type SourceCode = {
  readonly text: string
  readonly lines: ReadonlyArray<string>
  readonly scopeManager: Scope.ScopeManager
  getText: (node?: ESTree.Node) => string
  getAllComments: () => Array<ESTree.Comment>
  getScope: (node: ESTree.Node) => Scope.Scope
  getAncestors: (node: ESTree.Node) => Array<ESTree.Node>
  getDeclaredVariables: (node: ESTree.Node) => Array<Scope.Variable>
  getCommentsBefore: (node: ESTree.Node | Token) => Array<ESTree.Comment>
  getTokenBefore: (node: ESTree.Node | Token | ESTree.Comment) => Token | null
}

export declare namespace Scope {
  type ScopeManager = {
    getDeclaredVariables: (node: ESTree.Node) => Array<Variable>
  }
  type Scope = {
    type: string
    block: ESTree.Node
    upper: Scope | null
    childScopes: Array<Scope>
    variables: Array<Variable>
    set: Map<string, Variable>
    references: Array<Reference>
    through: Array<Reference>
  }
  type Variable = {
    name: string
    scope: Scope
    identifiers: Array<ESTree.Identifier>
    references: Array<Reference>
    defs: Array<Definition>
  }
  type Reference = {
    identifier: ESTree.Identifier
    from: Scope
    resolved: Variable | null
    writeExpr: ESTree.Node | null
    init: boolean
    isWrite: () => boolean
    isRead: () => boolean
  }
  /** As ESLint types it: `node` and `parent` depend on `type`. */
  type DefinitionType =
    | { type: "CatchClause"; node: ESTree.CatchClause; parent: null }
    | {
        type: "ClassName"
        node: ESTree.ClassDeclaration | ESTree.ClassExpression
        parent: null
      }
    | {
        type: "FunctionName"
        node: ESTree.FunctionDeclaration | ESTree.FunctionExpression
        parent: null
      }
    | {
        type: "ImplicitGlobalVariable"
        node:
          | ESTree.AssignmentExpression
          | ESTree.ForInStatement
          | ESTree.ForOfStatement
        parent: null
      }
    | {
        type: "ImportBinding"
        node:
          | ESTree.ImportSpecifier
          | ESTree.ImportDefaultSpecifier
          | ESTree.ImportNamespaceSpecifier
        parent: ESTree.ImportDeclaration
      }
    | {
        type: "Parameter"
        node:
          | ESTree.FunctionDeclaration
          | ESTree.FunctionExpression
          | ESTree.ArrowFunctionExpression
        parent: null
      }
    | {
        type: "Variable"
        node: ESTree.VariableDeclarator
        parent: ESTree.VariableDeclaration
      }
  type Definition = DefinitionType & { name: ESTree.Identifier }
}
