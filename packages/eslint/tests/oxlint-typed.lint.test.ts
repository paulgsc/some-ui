/**
 * The type-aware rules moved from typescript-eslint to Oxlint (#3854 phase
 * 2, C2160). These run the real `oxlint --type-aware` with the root
 * `.oxlintrc.json` over a throwaway tree, so the config's overrides are
 * tested as Oxlint reads them: globs rooted at the config file, a later
 * override replacing an earlier one's setting.
 *
 * typescript.config.test.ts holds the other half: ESLint enables no rule that
 * needs type information.
 */

import { spawnSync } from "node:child_process"
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { PACKAGE_ROOT } from "./helpers/eslint-resolver.js"

const REPO_ROOT = path.resolve(PACKAGE_ROOT, "../..")
const BIN = path.join(REPO_ROOT, "node_modules/.bin")

/** Every type-aware rule ESLint ran before phase 2, with the options it had. */
const MOVED: ReadonlyArray<readonly [string, unknown]> = [
  ["no-unsafe-return", undefined],
  ["no-unsafe-argument", undefined],
  ["no-unnecessary-condition", { allowConstantLoopConditions: true }],
  ["no-floating-promises", { ignoreVoid: true }],
  ["no-misused-promises", { checksVoidReturn: { attributes: false } }],
  ["await-thenable", undefined],
  ["require-await", undefined],
  ["no-deprecated", undefined],
  ["no-mixed-enums", undefined],
  ["prefer-string-starts-ends-with", { allowSingleElementEquality: "always" }],
  [
    "restrict-template-expressions",
    {
      allowNumber: true,
      allowBoolean: false,
      allowAny: false,
      allowNullish: false,
      allowRegExp: true,
    },
  ],
  [
    "prefer-nullish-coalescing",
    { ignoreConditionalTests: true, ignorePrimitives: true },
  ],
  ["no-unnecessary-type-arguments", undefined],
  ["no-unnecessary-type-assertion", undefined],
  ["no-unnecessary-type-parameters", undefined],
  ["no-confusing-void-expression", { ignoreArrowShorthand: true }],
]

const ASYNC = `export async function f(): Promise<number> {
  await Promise.resolve()
  return 1
}
`
const FLOATING = `${ASYNC}f()\n`
const DEPRECATED = `/** @deprecated use g */
export function old(): number {
  return 1
}
export const n: number = old()
`
const SWITCH = `type A = "a" | "b"
export function g(x: A): number {
  switch (x) {
    case "a": {
      return 1
    }
    default: {
      throw new Error(x)
    }
  }
}
`

/** Paths are relative to the throwaway root, which stands for the repo's. */
const FILES: Readonly<Record<string, string>> = {
  "src/floating.ts": FLOATING,
  "src/voided.ts": `${ASYNC}void f()\n`,
  "src/floating.test.ts": FLOATING,
  "tests/floating.ts": FLOATING,
  "vite.config.ts": FLOATING,
  "src/template.ts": `const n = 1\nconst b = true\nexport const s = \`\${n}\`\nexport const t = \`\${String(b)}\${b}\`\n`,
  "src/loop.ts": `export function h(): void {\n  while (true) {\n    break\n  }\n}\n`,
  "src/deprecated.ts": DEPRECATED,
  "scripts/deprecated.ts": DEPRECATED,
  "src/switch.ts": SWITCH,
  "apps/www/src/switch.ts": SWITCH,
  "src/optional.ts": `export function k(x: { k: number } | null): boolean {\n  return x !== null && x.k === 1\n}\n`,
}

type Diagnostic = { readonly file: string; readonly rule: string }

let root = ""
let diagnostics: ReadonlyArray<Diagnostic> = []

function rulesAt(file: string): ReadonlyArray<string> {
  return diagnostics.filter((d) => d.file === file).map((d) => d.rule)
}

beforeAll(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "oxlint-typed-"))
  copyFileSync(
    path.join(REPO_ROOT, ".oxlintrc.json"),
    path.join(root, ".oxlintrc.json")
  )
  writeFileSync(
    path.join(root, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        target: "es2022",
        module: "esnext",
        moduleResolution: "bundler",
        lib: ["es2022"],
        types: [],
        noUncheckedIndexedAccess: true,
      },
      include: ["**/*.ts"],
    })
  )
  for (const [file, text] of Object.entries(FILES)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    writeFileSync(path.join(root, file), text)
  }
  // Oxlint finds tsgolint on PATH; the repo's own is in its .bin.
  const run = spawnSync(
    path.join(BIN, "oxlint"),
    ["--type-aware", "--format", "unix", "."],
    {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${BIN}${path.delimiter}${process.env.PATH ?? ""}`,
      },
    }
  )
  if (run.error !== undefined) throw run.error
  diagnostics = run.stdout.split("\n").flatMap((line): Array<Diagnostic> => {
    const match = /^(.+?):\d+:\d+: .*\[\w+\/typescript\(([\w-]+)\)\]$/.exec(
      line
    )
    const file = match?.[1]
    const rule = match?.[2]
    return file === undefined || rule === undefined ? [] : [{ file, rule }]
  })
  if (run.status !== 0 && diagnostics.length === 0) {
    throw new Error(`oxlint failed:\n${run.stdout}\n${run.stderr}`)
  }
})

afterAll(() => {
  if (root !== "") rmSync(root, { recursive: true, force: true })
})

describe(".oxlintrc.json: every rule moved, with its options", () => {
  const printed = spawnSync(path.join(BIN, "oxlint"), ["--print-config"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  })
  const config: unknown = JSON.parse(printed.stdout)
  const tsRules =
    typeof config === "object" &&
    config !== null &&
    "overrides" in config &&
    Array.isArray(config.overrides)
      ? Reflect.get(config.overrides.at(0) ?? {}, "rules")
      : undefined

  it.each(MOVED)(
    "typescript/%s is an error (printed as deny)",
    (rule, options) => {
      const entry: unknown = Reflect.get(tsRules ?? {}, `typescript/${rule}`)
      if (options === undefined) expect(entry).toBe("deny")
      else expect(entry).toEqual(["deny", options])
    }
  )
})

describe("oxlint --type-aware over the config's overrides", () => {
  it("reports a floating promise in source", () => {
    expect(rulesAt("src/floating.ts")).toContain("no-floating-promises")
  })

  it("accepts a voided promise (ignoreVoid)", () => {
    expect(rulesAt("src/voided.ts")).toEqual([])
  })

  it.each(["src/floating.test.ts", "tests/floating.ts"])(
    "leaves floating promises to tests (%s)",
    (file) => {
      expect(rulesAt(file)).toEqual([])
    }
  )

  it("runs no type-aware rule on vite.config.ts", () => {
    expect(rulesAt("vite.config.ts")).toEqual([])
  })

  it("allows a number in a template, not a boolean", () => {
    expect(rulesAt("src/template.ts")).toEqual([
      "restrict-template-expressions",
    ])
  })

  it("allows a constant loop condition", () => {
    expect(rulesAt("src/loop.ts")).toEqual([])
  })

  it("reports a deprecated call in source, not in scripts", () => {
    expect(rulesAt("src/deprecated.ts")).toContain("no-deprecated")
    expect(rulesAt("scripts/deprecated.ts")).toEqual([])
  })

  it("holds www's switches to every case, a default notwithstanding", () => {
    expect(rulesAt("apps/www/src/switch.ts")).toEqual([
      "switch-exhaustiveness-check",
    ])
    expect(rulesAt("src/switch.ts")).toEqual([])
  })

  it("leaves prefer-optional-chain off while it is nursery (C2162)", () => {
    expect(rulesAt("src/optional.ts")).toEqual([])
  })
})
