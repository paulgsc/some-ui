import { expectMatches } from "@program-proof/proof"
import {
  TypeScriptExpectSchema,
  TypeScriptRunSchema,
} from "@program-proof/typescript"
import type { TypeScriptRan } from "@program-proof/typescript-run"
import { PRINTED_MOST, typeScriptRun } from "@program-proof/typescript-run"
import { describe, expect, it } from "vitest"

const TOOK = { status: 0, stdout: "" }
const ran = (
  run: Partial<NonNullable<TypeScriptRan["run"]>> | null,
  compile: TypeScriptRan["compile"] = TOOK
): ReturnType<typeof typeScriptRun> =>
  typeScriptRun({
    source: "f(1)\n",
    toolchain: "7.0.2",
    node: "22.24.0",
    compile,
    run: run && { status: 0, stopped: null, stdout: "", stderr: "", ...run },
  })

describe("typeScriptRun", () => {
  it("reads how a run ended", () => {
    expect(ran({ stdout: "hi\n" })).toEqual({
      language: "typescript",
      toolchain: "7.0.2",
      node: "22.24.0",
      outcome: "prints",
      stdout: "hi\n",
    })
    expect(ran({ status: 1 }).outcome).toBe("throws")
    for (const [run, why] of [
      [{ status: null, stopped: "time" }, "time"],
      [{ status: null, stopped: "output" }, "output"],
      [{ stdout: "x".repeat(PRINTED_MOST + 1) }, "output"],
      [{ status: 134, stderr: "JavaScript heap out of memory" }, "memory"],
      [{ status: 13 }, "exit"],
    ] as const)
      expect(ran(run)).toMatchObject({ outcome: "stopped", why })
    expect(ran(null, { status: null, stdout: "" })).toMatchObject({
      outcome: "stopped",
      why: "time",
    })
  })

  it("keeps an uncaught error in the program's own places", () => {
    expect(
      ran({
        status: 1,
        stderr:
          "file:///tmp/work/main.ts:2\nError: boom\n    at f (file:///tmp/work/main.ts:2:32)\n    at ModuleJob.run (node:internal/modules/esm/module_job:271:25)\n    at async node:internal/main/run_main_module:36:49\n",
      })
    ).toMatchObject({
      stderr: "main.ts:2\nError: boom\n    at f (main.ts:2:32)\n",
    })
  })

  it("keeps the errors that start in what it keeps of tsc's words", () => {
    const one = (n: number): string =>
      `main.ts:1:1 - error TS2554: ${String(n)}${"é".repeat(900)}\n\n1 f(1)\n  ~\n\n`
    const run = ran(null, {
      status: 1,
      stdout: `\u001B[96m${one(1)}\u001B[0m${one(2)}${one(3)}${one(4)}`,
    })
    expect(run).toMatchObject({ outcome: "compile-error", code: "TS2554" })
    if (run.outcome !== "compile-error") return
    expect(run.stderr.startsWith("main.ts:1:1 - error")).toBe(true)
    expect(run.stderr).not.toContain("\uFFFD")
    expect(run.diagnostics.map(({ message }) => message.slice(0, 1))).toEqual([
      "1",
      "2",
      "3",
    ])
    expect(TypeScriptRunSchema.parse(run)).toEqual(run)
  })
})

describe("expectMatches, over both languages", () => {
  it("holds a run to its outcome, code and output", () => {
    const refused = ran(null, {
      status: 1,
      stdout: "main.ts:1:1 - error TS2554: Expected 2.\n\n1 f(1)\n  ~\n",
    })
    const compileError = (code: string): boolean =>
      expectMatches(
        TypeScriptExpectSchema.parse({ outcome: "compile-error", code }),
        refused
      )
    expect(compileError("TS2554")).toBe(true)
    expect(compileError("TS2322")).toBe(false)
    const prints = { outcome: "prints", stdout: "hi" } as const
    expect(expectMatches(prints, ran({ stdout: "hi\n" }))).toBe(true)
    expect(expectMatches(prints, ran({ stdout: "ho\n" }))).toBe(false)
    expect(expectMatches({ outcome: "throws" }, ran({ status: 1 }))).toBe(true)
    expect(expectMatches({ outcome: "panics" }, ran({ status: 1 }))).toBe(false)
    expect(expectMatches(prints, ran({ status: 13 }))).toBe(false)
  })

  it("refuses an expect in the other language's terms", () => {
    expect(
      TypeScriptExpectSchema.safeParse({
        outcome: "compile-error",
        code: "E0277",
      }).success
    ).toBe(false)
    expect(
      TypeScriptExpectSchema.safeParse({ outcome: "panics" }).success
    ).toBe(false)
  })
})
