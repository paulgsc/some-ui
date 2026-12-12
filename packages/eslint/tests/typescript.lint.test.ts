/**
 * Lint-time integration tests for typescript.config.ts, each a snippet
 * linted by the real Oxlint at the path it names (globs, such as the rollup
 * override, match that path).
 *
 * Only rules where the config makes a non-default choice, or where wiring is
 * non-trivial; typescript.config.test.ts checks severities exhaustively.
 * Rules needing a real module graph or full dependencies are out of scope.
 */

import typescriptConfig from "@eslint/configs/typescript.config.js"
import { describe, expect, it } from "vitest"

import { expectSnippet, lintSnippet } from "./helpers/oxlint.js"

// ── Snippets ───────────────────────────────────────────────────────────────
//
// Each at the path it is linted as.
const SNIPPETS: Readonly<Record<string, string>> = {
  "array-type/generic.ts":
    "// fixture: array-type should NOT fire\nexport function ids(): Array<number> {\n  return []\n}\n",
  "array-type/shorthand.ts":
    "// fixture: array-type should FIRE (T[] instead of Array<T>)\nexport function ids(): number[] {\n  return []\n}\n",
  "consistent-type-assertions/angle-bracket.ts":
    '// fixture: consistent-type-assertions should FIRE\n// assertionStyle: "never" bans angle-bracket cast wrappers\ntype Foo = { x: number }\nconst raw: unknown = {}\nexport const foo = <Foo>raw\n',
  "consistent-type-assertions/non-object-as.ts":
    '// fixture: consistent-type-assertions should FIRE\n// assertionStyle: "never" bans non-object inline assertions as well\nexport function narrow(x: unknown): string {\n  return x as string\n}\n',
  "consistent-type-assertions/object-literal-as.ts":
    '// fixture: consistent-type-assertions should FIRE\n// assertionStyle: "never" bans casting object literals completely\ntype Foo = { x: number }\nexport const foo = {} as Foo\n',
  "consistent-type-assertions/valid-type-guard.ts":
    '// fixture: consistent-type-assertions should NOT fire\n// Safe type guards are the design-approved alternative pattern to assertions\ntype User = { id: string }\nexport function isUser(x: unknown): x is User {\n  return typeof x === "object" && x !== null && "id" in x\n}\n',
  "consistent-type-definitions/interface.ts":
    "// fixture: consistent-type-definitions should FIRE (interface instead of type)\nexport interface Foo {\n  bar: string\n}\n",
  "consistent-type-definitions/type-alias.ts":
    "// fixture: consistent-type-definitions should NOT fire\nexport type Foo = { bar: string }\n",
  "consistent-type-imports/type-style.ts":
    '// fixture: consistent-type-imports should NOT fire\nimport type { Linter } from "eslint"\n\nexport type Bar = Linter.Config\n',
  "consistent-type-imports/value-style.ts":
    '// fixture: consistent-type-imports should FIRE (missing "type" keyword)\nimport { Linter } from "eslint"\n\nexport type Bar = Linter.Config\n',
  "explicit-return-type/js-file.js":
    '// fixture: explicit-function-return-type should NOT fire for .js (JS override)\nexport function greet(name) {\n  return "hello " + name\n}\n',
  "explicit-return-type/missing.ts":
    '// fixture: explicit-function-return-type should FIRE (missing return type)\nexport function greet(name: string) {\n  return "hello " + name\n}\n',
  "explicit-return-type/present.ts":
    '// fixture: explicit-function-return-type should NOT fire (return type present)\nexport function greet(name: string): string {\n  return "hello " + name\n}\n',
  "explicit-return-type/rollup.config.ts":
    "// fixture: explicit-function-return-type should NOT fire (rollup override)\nexport function build() {\n  return {}\n}\n",
  "no-explicit-any/using-any.ts":
    "// fixture: no-explicit-any should FIRE\nexport function process(data: any): void {\n  void data\n}\n",
  "no-explicit-any/using-unknown.ts":
    "// fixture: no-explicit-any should NOT fire\nexport function process(data: unknown): void {\n  void data\n}\n",
  "no-restricted-syntax/dot-access.ts":
    "// fixture: no-restricted-syntax should NOT fire (dot access)\nconst obj = { x: 1 }\nexport const x = obj.x\n",
  "no-restricted-syntax/indexed-access.ts":
    "// fixture: no-restricted-syntax should FIRE (computed member access)\nconst arr = [1, 2, 3]\nexport const x = arr[0]\n",
  "no-unused-vars/js-file.js":
    "// fixture: no @typescript-eslint rules should fire on .js\nasync function x() {\n  Promise.resolve(1)\n}\nexport { x }\n",
  "no-unused-vars/underscore-var.ts":
    "// fixture: no-unused-vars should NOT fire (_-prefixed ignored)\nconst _ignored = 42\nexport const x = 1\n",
  "no-unused-vars/unused-var.ts":
    "// fixture: no-unused-vars should FIRE (@typescript-eslint version)\nconst unused = 42\nexport const x = 1\n",
  "no-useless-constructor/empty-ctor.ts":
    "// fixture: no-useless-constructor should FIRE\nexport class Foo {\n  constructor() {}\n}\n",
  "no-useless-constructor/meaningful-ctor.ts":
    "// fixture: no-useless-constructor should NOT fire\nexport class Foo {\n  private x: number\n  constructor(x: number) {\n    this.x = x\n  }\n}\n",
}

function snippet(file: string): string {
  const code = SNIPPETS[file]
  if (code === undefined) throw new Error(`No snippet for ${file}`)
  return code
}

describe("lint: typescript.config snippets", () => {
  it.each<readonly [string, string, string, boolean]>([
    [
      "explicit-function-return-type fires on a function missing a return type",
      "explicit-return-type/missing.ts",
      `typescript/explicit-function-return-type`,
      true,
    ],
    [
      "explicit-function-return-type does NOT fire on an explicit return type",
      "explicit-return-type/present.ts",
      `typescript/explicit-function-return-type`,
      false,
    ],
    [
      "explicit-function-return-type does NOT fire for .js files (JS override)",
      "explicit-return-type/js-file.js",
      `typescript/explicit-function-return-type`,
      false,
    ],
    [
      "explicit-function-return-type does NOT fire for rollup config files",
      "explicit-return-type/rollup.config.ts",
      `typescript/explicit-function-return-type`,
      false,
    ],
    [
      "no-explicit-any fires when any is used as a type annotation",
      "no-explicit-any/using-any.ts",
      `typescript/no-explicit-any`,
      true,
    ],
    [
      "no-explicit-any does NOT fire when a proper type is used",
      "no-explicit-any/using-unknown.ts",
      `typescript/no-explicit-any`,
      false,
    ],
    [
      "consistent-type-imports fires when a type-only import lacks the type keyword",
      "consistent-type-imports/value-style.ts",
      `typescript/consistent-type-imports`,
      true,
    ],
    [
      "consistent-type-imports does NOT fire when import type is used",
      "consistent-type-imports/type-style.ts",
      `typescript/consistent-type-imports`,
      false,
    ],
    [
      "consistent-type-definitions fires when interface is used instead of type",
      "consistent-type-definitions/interface.ts",
      `typescript/consistent-type-definitions`,
      true,
    ],
    [
      "consistent-type-definitions does NOT fire when a type alias is used",
      "consistent-type-definitions/type-alias.ts",
      `typescript/consistent-type-definitions`,
      false,
    ],
    // assertionStyle "never": every assertion is banned; narrow with guards.
    [
      "consistent-type-assertions fires on {} as Foo",
      "consistent-type-assertions/object-literal-as.ts",
      `typescript/consistent-type-assertions`,
      true,
    ],
    [
      "consistent-type-assertions fires on x as string",
      "consistent-type-assertions/non-object-as.ts",
      `typescript/consistent-type-assertions`,
      true,
    ],
    [
      "consistent-type-assertions fires on <Foo>raw",
      "consistent-type-assertions/angle-bracket.ts",
      `typescript/consistent-type-assertions`,
      true,
    ],
    [
      "consistent-type-assertions does NOT fire when narrowing via type guards",
      "consistent-type-assertions/valid-type-guard.ts",
      `typescript/consistent-type-assertions`,
      false,
    ],
    [
      "array-type fires when T[] shorthand is used instead of Array<T>",
      "array-type/shorthand.ts",
      `typescript/array-type`,
      true,
    ],
    [
      "array-type does NOT fire when Array<T> is used",
      "array-type/generic.ts",
      `typescript/array-type`,
      false,
    ],
    [
      "no-useless-constructor fires on a no-op constructor",
      "no-useless-constructor/empty-ctor.ts",
      "no-useless-constructor",
      true,
    ],
    [
      "no-useless-constructor does NOT fire on a constructor that does something",
      "no-useless-constructor/meaningful-ctor.ts",
      "no-useless-constructor",
      false,
    ],
    [
      "no-restricted-syntax fires on computed member access",
      "no-restricted-syntax/indexed-access.ts",
      "restricted/syntax",
      true,
    ],
    [
      "no-restricted-syntax does NOT fire on dot property access",
      "no-restricted-syntax/dot-access.ts",
      "restricted/syntax",
      false,
    ],
    [
      "no-unused-vars fires on an unused variable",
      "no-unused-vars/unused-var.ts",
      "no-unused-vars",
      true,
    ],
    [
      "underscore-prefixed variables are ignored per config options",
      "no-unused-vars/underscore-var.ts",
      "no-unused-vars",
      false,
    ],
  ])("%s", async (title, file, rule, fires) => {
    await expectSnippet(
      typescriptConfig,
      snippet(file),
      file,
      rule,
      fires,
      title
    )
  })
})

// ── One unused-vars rule ──────────────────────────────────────────────────
//
// ESLint ran core `no-unused-vars` and typescript-eslint's beside it, the core
// one off on TS. Oxlint has one rule that reads TypeScript, so the case that
// the core rule stayed quiet becomes: an unused variable is reported once.

describe("lint: one no-unused-vars report per unused variable", () => {
  it("reports the unused variable once", async () => {
    const file = "no-unused-vars/unused-var.ts"
    const msgs = await lintSnippet(typescriptConfig, snippet(file), file)
    expect(msgs.filter((m) => m.ruleId === "no-unused-vars")).toHaveLength(1)
  })
})

// ── JS bleed guard ────────────────────────────────────────────────────────

describe("lint: JS file — no TypeScript rule messages emitted", () => {
  it("no typescript/* rules fire on a plain .js file", async () => {
    const file = "no-unused-vars/js-file.js"
    const msgs = await lintSnippet(typescriptConfig, snippet(file), file)
    const tsMessages = msgs.filter((m) => m.ruleId.startsWith("typescript/"))
    if (tsMessages.length > 0) {
      throw new Error(
        `No typescript/* rules should fire on .js, but got:\n${tsMessages
          .map((m) => `  ${m.ruleId} (line ${String(m.line)})`)
          .join("\n")}`
      )
    }
  })
})

// ── Severity check for consistent-type-assertions ─────────────────────────

describe("lint: consistent-type-assertions severity is error (not warn)", () => {
  it("message severity is 2 (error) when object literal as fires", async () => {
    const file = "consistent-type-assertions/object-literal-as.ts"
    const msgs = await lintSnippet(typescriptConfig, snippet(file), file)
    const msg = msgs.find(
      (m) => m.ruleId === "typescript/consistent-type-assertions"
    )
    if (msg === undefined) {
      throw new Error(
        "Expected typescript/consistent-type-assertions to fire on {} as Foo"
      )
    }
    expect(msg.severity).toBe(2)
  })
})
