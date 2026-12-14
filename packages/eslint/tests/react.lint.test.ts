/**
 * Lint-time integration tests for react.config.ts. Only rules where the
 * config makes a non-default choice, or where the wiring is non-trivial:
 * component definition style (arrow functions), nested components
 * (allowAsProps:false), useless fragments (allowExpressions:true),
 * exhaustive-deps at error, alt-text on the `Image` alias, and the
 * config's own restricted/syntax selectors, and import/no-cycle on a
 * real module graph (IC1, below). Plugin defaults are left to upstream.
 *
 * Oxlint parses TypeScript itself, so react.config.ts alone lints a TS
 * snippet: `tsReactConfig` is that config (under ESLint it added
 * typescript-eslint's recommended set for the parser).
 */

import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import reactConfig from "@eslint/configs/react.config.js"
import { describe, expect, it } from "vitest"

import {
  expectNoMessageForRule,
  expectSnippet,
  lintFile,
  lintSnippet,
  PACKAGE_ROOT,
} from "./helpers/oxlint.js"

const tsReactConfig = reactConfig

const COMPONENT = "src/Foo.tsx"
const MODULE = "src/Foo.ts"
const SYNTAX = "restricted/syntax"

describe("lint: react.config", () => {
  it.each<readonly [string, string, string, string, boolean]>([
    [
      "function-component-definition fires on a named function declaration component",
      `export function MyComponent() { return <div /> }`,
      COMPONENT,
      "react/function-component-definition",
      true,
    ],
    [
      "function-component-definition does NOT fire on an arrow function component",
      `export const MyComponent = () => <div />`,
      COMPONENT,
      "react/function-component-definition",
      false,
    ],
    [
      "no-unstable-nested-components fires when a component is defined inside a render",
      `
      export const Parent = () => {
        const Child = () => <span>hi</span>
        return <div><Child /></div>
      }
      `,
      COMPONENT,
      "react/no-unstable-nested-components",
      true,
    ],
    [
      "no-unstable-nested-components does NOT fire when the child is defined at module scope",
      `
      const Child = () => <span>hi</span>
      export const Parent = () => <div><Child /></div>
      `,
      COMPONENT,
      "react/no-unstable-nested-components",
      false,
    ],
    [
      "jsx-no-useless-fragment fires on a fragment wrapping a single literal element",
      `export const A = () => <><div /></>`,
      COMPONENT,
      "react/jsx-no-useless-fragment",
      true,
    ],
    [
      "jsx-no-useless-fragment does NOT fire on a fragment wrapping multiple children",
      `export const A = () => <><div /><span /></>`,
      COMPONENT,
      "react/jsx-no-useless-fragment",
      false,
    ],
    [
      "jsx-no-useless-fragment does NOT fire on a fragment wrapping a conditional expression",
      `
      declare const show: boolean
      export const A = () => <>{show && <div />}</>
      `,
      COMPONENT,
      "react/jsx-no-useless-fragment",
      false,
    ],
    [
      "alt-text fires on <Image> without alt (custom alias)",
      `export const A = () => <Image src="/a.png" />`,
      COMPONENT,
      "jsx-a11y/alt-text",
      true,
    ],
    [
      "alt-text does NOT fire on <Image> with alt",
      `export const A = () => <Image src="/a.png" alt="logo" />`,
      COMPONENT,
      "jsx-a11y/alt-text",
      false,
    ],
    [
      "alt-text fires on native <img> without alt",
      `export const A = () => <img src="/a.png" />`,
      COMPONENT,
      "jsx-a11y/alt-text",
      true,
    ],
    // The jsx transform makes default and namespace React imports unneeded.
    [
      "fires on a default React import",
      `import React from "react"; export const x = React.version`,
      COMPONENT,
      SYNTAX,
      true,
    ],
    [
      "fires on a namespace React import",
      `import * as React from "react"; export const x = React.version`,
      COMPONENT,
      SYNTAX,
      true,
    ],
    [
      "does NOT fire on named React imports",
      `import { useState } from "react"; export const x = useState`,
      COMPONENT,
      SYNTAX,
      false,
    ],
    // The parent-relative dynamic import guard lives here, not in
    // typescript.config.ts: this config's no-restricted-syntax replaces that
    // one for every file both match (see react.config.ts).
    [
      "fires on a parent-relative dynamic import",
      `export const load = () => import("../foo")`,
      MODULE,
      SYNTAX,
      true,
    ],
    [
      "fires on a multi-level parent-relative dynamic import",
      `export const load = () => import("../../components/foo")`,
      MODULE,
      SYNTAX,
      true,
    ],
    [
      "does NOT fire on a sibling dynamic import",
      `export const load = () => import("./foo")`,
      MODULE,
      SYNTAX,
      false,
    ],
    [
      "does NOT fire on a path-alias dynamic import",
      `export const load = () => import("@eslint/foo")`,
      MODULE,
      SYNTAX,
      false,
    ],
    [
      "fires on a parent-relative dynamic import written as a template literal",
      "export const load = () => import(`../foo`)",
      MODULE,
      SYNTAX,
      true,
    ],
    [
      "fires on a parent-relative template literal with interpolation",
      "export const load = (name) => import(`../${name}`)",
      MODULE,
      SYNTAX,
      true,
    ],
    [
      "does NOT fire on a sibling dynamic import written as a template literal",
      "export const load = (name) => import(`./${name}`)",
      MODULE,
      SYNTAX,
      false,
    ],
  ])("%s", (title, code, file, rule, fires) =>
    expectSnippet(reactConfig, code, file, rule, fires, title)
  )
})

describe("lint: react-hooks/exhaustive-deps (severity escalated to error)", () => {
  it("fires at error severity when a dependency is missing from useEffect", async () => {
    const messages = await lintSnippet(
      tsReactConfig,
      `
      import { useEffect } from "react"
      export const useData = (id: string): void => {
        useEffect(() => { console.log(id) }, [])
      }
      `,
      "src/useData.ts"
    )
    const msg = messages.find((m) => m.ruleId === "react/exhaustive-deps")
    if (msg === undefined) {
      const fired = messages.map((m) => m.ruleId).join(", ") || "(none)"
      throw new Error(
        `Expected react/exhaustive-deps to fire on missing dep.\n  Rules that fired: ${fired}`
      )
    }
    expect(msg.severity).toBe(2)
  })

  it("does NOT fire when all dependencies are listed", async () => {
    const messages = await lintSnippet(
      tsReactConfig,
      `
      import { useEffect } from "react"
      export const useData = (id: string): void => {
        useEffect(() => { console.log(id) }, [id])
      }
      `,
      "src/useData.ts"
    )
    expectNoMessageForRule(
      messages,
      "react/exhaustive-deps",
      "useEffect with correct deps"
    )
  })
})

/**
 * IC1: a runtime import cycle inside a workspace fails lint.
 *
 * - Claim: under react.config.ts, import/no-cycle reports a module that sits
 *   in a runtime import cycle, and only a runtime one.
 * - Family: the source extension of each module in the cycle (.ts and
 *   .tsx), how the edges are written (a scoped-looking workspace path
 *   alias, as every workspace imports its own modules since `../` is
 *   banned, which `ignoreExternal` must not read as a package), and whether
 *   the back edge is a value or a type-only import.
 * - Proof: these cases, on real files in tests/lint-fixtures/import-cycle
 *   (a .ts and a .tsx module importing each other), linted in place, so
 *   Oxlint resolves each alias through this package's tsconfig paths
 *   (`@lint-fixtures/*`).
 *
 */
describe("lint: import/no-cycle walks the module graph (IC1)", () => {
  const CYCLE = "tests/lint-fixtures/import-cycle"
  const lintFixture = async (
    name: string
  ): Promise<Awaited<ReturnType<typeof lintSnippet>>> => {
    return lintFile(tsReactConfig, `${CYCLE}/${name}`)
  }

  it.each(["clock.ts", "ticker.tsx"])(
    "reports %s, one end of a two-module alias cycle",
    async (name) => {
      const cycles = (await lintFixture(name)).filter(
        (m) => m.ruleId === "import/no-cycle"
      )
      expect(cycles).toHaveLength(1)
      expect(cycles[0]?.severity).toBe(2)
    }
  )

  it("does not report a cycle whose back edge is type-only", async () => {
    expectNoMessageForRule(
      await lintFixture("typed-clock.ts"),
      "import/no-cycle",
      "typed-clock.ts, whose importer imports it back as a type"
    )
  })

  // ESLint answered this with import/no-unresolved, which Oxlint does not
  // carry (C2192): each alias import names a fixture that is there.
  it("resolves every fixture import, so a silent pass is not a missing file", () => {
    for (const name of ["typed-clock.ts", "typed-ticker.ts"]) {
      const code = readFileSync(path.join(PACKAGE_ROOT, CYCLE, name), "utf8")
      const targets = [...code.matchAll(/from "@lint-fixtures\/([^"]+)"/g)]
      expect(targets.length, name).toBeGreaterThan(0)
      for (const [, target = ""] of targets) {
        const base = path.join(PACKAGE_ROOT, "tests/lint-fixtures", target)
        expect(
          [".ts", ".tsx"].some((ext) => existsSync(`${base}${ext}`)),
          `${name} imports ${target}`
        ).toBe(true)
      }
    }
  })
})
