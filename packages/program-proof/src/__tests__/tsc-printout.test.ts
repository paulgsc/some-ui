import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { plainText, tscDiagnostics } from "@program-proof/tsc-printout"
import { TSC_FLAGS, TSC_MAJOR } from "@program-proof/typescript"
import { afterAll, describe, expect, it } from "vitest"

/**
 * Read from what the pinned tsc really prints: a version that prints another
 * way fails here, before a routine records a run it can't lay out.
 */
const TSC = join(
  dirname(createRequire(import.meta.url).resolve("typescript/package.json")),
  "bin/tsc"
)
const dir = mkdtempSync(join(tmpdir(), "tsc-printout-"))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function printed(source: string): string {
  writeFileSync(join(dir, "main.ts"), source)
  const ran = spawnSync(
    process.execPath,
    [TSC, "main.ts", "--pretty", ...TSC_FLAGS],
    { cwd: dir, encoding: "utf8" }
  )
  return plainText(ran.stdout)
}
const read = (source: string): ReturnType<typeof tscDiagnostics> =>
  tscDiagnostics(printed(source), "main.ts", source)

const span = (
  lineStart: number,
  columnStart: number,
  lineEnd: number,
  columnEnd: number
): object => ({ lineStart, columnStart, lineEnd, columnEnd })

describe("tsc's errors, read from its printout", () => {
  it("is the major version a person is told to run", () => {
    const said = spawnSync(process.execPath, [TSC, "--version"], {
      encoding: "utf8",
    }).stdout
    expect(said).toMatch(new RegExp(`^Version ${TSC_MAJOR}\\.`))
  })

  it("takes a program with nothing wrong in it", () => {
    expect(printed("export const at: number = Date.now()\n")).toBe("")
  })

  it("reads each error's code, whole message and place, in order", () => {
    expect(
      read(
        [
          'type Signal = { kind: "alarm" } | { kind: "mode"; mode: string }',
          "export const modeOf = (s: Signal): string => s.mode",
          "export const f: (a: { a: number }) => void =",
          "  (x: { a: string }): void => console.log(x)",
          "",
        ].join("\n")
      )
    ).toEqual([
      {
        code: "TS2339",
        message:
          "Property 'mode' does not exist on type 'Signal'.\n  Property 'mode' does not exist on type '{ kind: \"alarm\"; }'.",
        at: { file: "main.ts", span: span(2, 48, 2, 52) },
        related: [],
      },
      expect.objectContaining({
        code: "TS2322",
        message: expect.stringContaining(
          "\n  Types of parameters 'x' and 'a' are incompatible.\n"
        ),
        at: { file: "main.ts", span: span(3, 14, 3, 15) },
      }),
    ])
  })

  it("reads what explains an error, and where", () => {
    const [error] = read(
      "function f(a: number, b: string): void {}\nf(1)\nexport {}\n"
    )
    expect(error).toMatchObject({
      code: "TS2554",
      at: { file: "main.ts", span: span(2, 1, 2, 2) },
      related: [
        {
          message: "An argument for 'b' was not provided.",
          at: { file: "main.ts", span: span(1, 23, 1, 32) },
        },
      ],
    })
  })

  it("ends a stretch of several lines on its last, elided or not", () => {
    const lines = (n: number): string =>
      Array.from({ length: n }, (_, i) => `  k${i}: ${i},`).join("\n")
    for (const n of [2, 12]) {
      const [error] = read(`export const same = {\n${lines(n)}\n} === "x"\n`)
      expect(error, String(n)).toMatchObject({
        code: "TS2367",
        at: { span: span(1, 21, n + 2, 10) },
      })
    }
  })

  it("counts characters where tsc counts UTF-16 units", () => {
    const [error] = read('\texport const o: { "😀": number } = { "😀": "1" }\n')
    expect(error).toMatchObject({
      code: "TS2322",
      at: { span: span(1, 38, 1, 41) },
      related: [{ at: { span: span(1, 20, 1, 23) } }],
    })
  })

  it("reads syntax node can't run by erasing the types as an error", () => {
    expect(read("export enum Mode { Home }\n")[0]?.code).toBe("TS1294")
  })

  it("never takes a line of the program for an error", () => {
    const errors = read(
      'export const a: number = "x" // see main.ts:1:1 - error TS9999: made up\n'
    )
    expect(errors).toHaveLength(1)
    expect(errors[0]?.at?.span).toEqual(span(1, 14, 1, 15))
  })

  it("reads an error about no place, and none in words that aren't tsc's", () => {
    expect(
      tscDiagnostics(
        "error TS6053: File 'x.ts' not found.\n  The file is in the program because:\n\nFound 1 error.\n",
        "main.ts",
        ""
      )
    ).toEqual([
      {
        code: "TS6053",
        message:
          "File 'x.ts' not found.\n  The file is in the program because:",
        at: null,
        related: [],
      },
    ])
    expect(tscDiagnostics("panic: runtime error\n", "main.ts", "")).toEqual([])
  })
})
