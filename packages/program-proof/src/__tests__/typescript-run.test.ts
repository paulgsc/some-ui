import { PRINTED_MOST } from "@program-proof/printed"
import { expectMatches } from "@program-proof/proof"
import {
  TypeScriptExpectSchema,
  TypeScriptRunSchema,
} from "@program-proof/typescript"
import type { TypeScriptRan } from "@program-proof/typescript-run"
import { typeScriptRun } from "@program-proof/typescript-run"
import { describe, expect, it } from "vitest"

const ENDED = { status: 0, stopped: null, stdout: "", stderr: "" } as const
const NODE = "\nNode.js v22.24.0\n"
const ran = (
  run: Partial<NonNullable<TypeScriptRan["run"]>> | null,
  compile: Partial<TypeScriptRan["compile"]> = {}
): ReturnType<typeof typeScriptRun> =>
  typeScriptRun({
    source: "f(1)\n",
    file: "main.ts",
    toolchain: "7.0.2",
    node: "22.24.0",
    compile: { ...ENDED, ...compile },
    run: run && { ...ENDED, ...run },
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
    expect(ran({ stdout: "\uFEFFhi" })).toMatchObject({ stdout: "\uFEFFhi" })
    expect(ran({ status: 1, stderr: `Error: x${NODE}` }).outcome).toBe("throws")
    for (const [run, why] of [
      [{ status: null, stopped: "time" }, "time"],
      [{ status: null, stopped: "output" }, "output"],
      [{ stdout: "x".repeat(PRINTED_MOST + 1) }, "output"],
      [{ status: 134, stderr: "JavaScript heap out of memory" }, "memory"],
      [{ status: 13 }, "exit"],
      [{ status: 3, stderr: `Error: x${NODE}` }, "exit"],
      // An exit of its own, and syntax node never got to run.
      [{ status: 1, stderr: "said by the program" }, "exit"],
      [
        {
          status: 1,
          stderr: `main.ts:1\nSyntaxError: Unexpected identifier 'r'\n    at compileSourceTextModule (node:internal/modules/esm/utils:344:16)\n${NODE}`,
        },
        "exit",
      ],
      [
        {
          status: 1,
          stderr: `main.ts:2\nSyntaxError: The requested module 'node:fs' does not provide an export named 'nope'\n    at #asyncInstantiate (node:internal/modules/esm/module_job:326:21)${NODE}`,
        },
        "exit",
      ],
    ] as const)
      expect(ran(run)).toMatchObject({ outcome: "stopped", why })
    // A SyntaxError the program threw as it ran is its own.
    expect(
      ran({
        status: 1,
        stderr: `SyntaxError: Unexpected end of JSON input\n    at JSON.parse (<anonymous>)\n    at file:///tmp/work/main.ts:1:6${NODE}`,
      }).outcome
    ).toBe("throws")
    expect(
      ran({
        status: 1,
        stderr: `SyntaxError: Expected property name\n    at Timeout.parse [as _onTimeout] (<anonymous>)\n    at listOnTimeout (node:internal/timers:587:11)${NODE}`,
      }).outcome
    ).toBe("throws")
  })

  it("never blames the program for a tsc that fell over", () => {
    for (const why of ["time", "output"] as const)
      expect(ran(null, { status: null, stopped: why })).toMatchObject({
        outcome: "stopped",
        why,
      })
    const PLACED = "main.ts:1:1 - error TS2554: Expected 1.\n"
    for (const compile of [
      // Killed as it printed, and an error about no place in the program.
      { status: 137, stdout: PLACED },
      { status: 1, stdout: "error TS2318: Cannot find global type 'Array'.\n" },
    ])
      expect(ran(null, compile)).toMatchObject({
        outcome: "stopped",
        why: "exit",
      })
    expect(
      ran(null, { status: 2, stderr: "fatal error: out of memory" })
    ).toMatchObject({
      outcome: "stopped",
      why: "exit",
      stderr: "fatal error: out of memory",
    })
  })

  it("names tsc's own files without the box's folder", () => {
    const run = ran(null, {
      status: 1,
      stdout:
        "main.ts:1:1 - error TS2554: Expected 1.\n\n1 f(1)\n  ~\n\n  .tsc/lib.es5.d.ts:9:3 - Here.\n    9   at\n        ~~\n",
    })
    expect(run).toMatchObject({
      diagnostics: [{ related: [{ at: { file: "lib.es5.d.ts" } }] }],
      stderr: expect.not.stringContaining(".tsc"),
    })
  })

  it("keeps an uncaught error in the program's own places", () => {
    expect(
      ran({
        status: 1,
        stderr:
          "file:///tmp/work/main.ts:2\nError: boom\n    at f (file:///tmp/work/main.ts:2:32)\n    at ModuleJob.run (node:internal/modules/esm/module_job:271:25)\n    at TracingChannel.traceSync (node:diagnostics_channel:557:14)\n    at async node:internal/main/run_main_module:36:49\n\nNode.js v22.24.0\n",
      })
    ).toMatchObject({
      stderr:
        "main.ts:2\nError: boom\n    at f (main.ts:2:32)\n\nNode.js v22.24.0\n",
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
    const threw = ran({ status: 1, stderr: `Error: x${NODE}` })
    expect(expectMatches({ outcome: "throws" }, threw)).toBe(true)
    expect(expectMatches({ outcome: "panics" }, threw)).toBe(false)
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
