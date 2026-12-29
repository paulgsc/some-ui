import { spawnSync } from "node:child_process"
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { NothingRun } from "@program-proof/apart"
import { prove, provesHere } from "@program-proof/prove"
import { afterEach, describe, expect, it, vi } from "vitest"

/**
 * Programs proved in the box, as the routine proves them. It takes root, as
 * `./apart.test` does: `pnpm test:apart`, which CI runs.
 */
const root = process.getuid?.() === 0
const rustc = root && spawnSync("rustc", ["--version"]).status === 0

afterEach(() => {
  vi.unstubAllEnvs()
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true })
})

/** Puts `script` first on the path as `tool`, where the box can see it: not in `/tmp`. */
function standIn(tool: string, script: string): void {
  const dir = mkdtempSync("/var/tmp/proof-tools-")
  chmodSync(dir, 0o755)
  writeFileSync(join(dir, tool), `#!/bin/sh\n${script}\n`, { mode: 0o755 })
  made.push(dir)
  vi.stubEnv("PATH", `${dir}:${process.env["PATH"] ?? ""}`)
}
const made: Array<string> = []

describe.runIf(root)("a TypeScript program proved", () => {
  it("is refused by the pinned tsc, before it is run", async () => {
    const run = await prove(
      "typescript",
      'console.log("ran")\nexport const n: number = "one"\n'
    )
    expect(run).toMatchObject({
      outcome: "compile-error",
      toolchain: createRequire(import.meta.url)("typescript/package.json")
        .version,
      code: "TS2322",
      diagnostics: [
        {
          code: "TS2322",
          at: { file: "main.ts", span: { lineStart: 2, columnStart: 14 } },
        },
      ],
    })
  }, 60_000)

  it("is proved as a routine's script runs it, outside vitest", () => {
    const ran = spawnSync(
      process.execPath,
      [
        ...["--import", "tsx", "--input-type=module", "-e"],
        'import { provesHere } from "./src/node.ts"; await provesHere("typescript")',
      ],
      { cwd: new URL("../..", import.meta.url), encoding: "utf8" }
    )
    expect(ran.stderr).toBe("")
    expect(ran.status).toBe(0)
  }, 60_000)

  it("prints, throws, or is stopped", async () => {
    expect(
      await prove(
        "typescript",
        "type A = { n: number }\nconst a: A = await Promise.resolve({ n: 2 })\nconsole.log(a.n)\n"
      )
    ).toMatchObject({ outcome: "prints", stdout: "2\n" })
    const threw = await prove(
      "typescript",
      'const boom = (): never => {\n  throw new Error("boom")\n}\nboom()\n'
    )
    expect(threw).toMatchObject({
      outcome: "throws",
      stderr: expect.stringContaining("Error: boom\n    at boom (main.ts:2:9)"),
    })
    expect(threw.outcome === "throws" && threw.stderr).not.toMatch(
      /node:internal|\/tmp/
    )
    expect(await prove("typescript", "for (;;) void 0\n")).toMatchObject({
      outcome: "stopped",
      why: "time",
    })
  }, 120_000)

  it("reads nothing of the routine's environment (PA1)", async () => {
    vi.stubEnv("PROOF_MADE_UP", "held-by-the-routine")
    vi.stubEnv("NODE_OPTIONS", "--no-such-option")
    // tsc knows no `process`, so the program finds it as untyped code would.
    const run = await prove(
      "typescript",
      `const held = globalThis as unknown as { process?: { env?: Record<string, string> } }
console.log(held.process?.env?.["PROOF_MADE_UP"] ?? "not there")
console.log(held.process?.env?.["NODE_OPTIONS"] ?? "not there")
`
    )
    expect(run).toMatchObject({ stdout: "not there\nnot there\n" })
  }, 60_000)

  it("is never blamed for a node that is missing, or can't run it", async () => {
    for (const [script, why] of [
      ["exit 127", "node isn't here"],
      ["echo '20.20.2 undefined'", "node 20.20.2 can't run TypeScript"],
    ] as const) {
      standIn("node", script)
      const proving = prove("typescript", "export {}\n")
      await expect(proving).rejects.toThrow(NothingRun)
      await expect(proving).rejects.toThrow(why)
    }
  }, 60_000)
})

describe.runIf(rustc)("a Rust program proved", () => {
  it("is compiled and run with rustc, as home does", async () => {
    await provesHere("rust")
    expect(
      await prove("rust", 'fn main() { println!("{}", 1 + 1); }\n')
    ).toMatchObject({ outcome: "prints", stdout: "2\n" })
    expect(
      await prove("rust", "fn main() { let n: u8 = -1; }\n")
    ).toMatchObject({ outcome: "compile-error", code: "E0600" })
    standIn("cc", "echo 'No space left on device' >&2; exit 1")
    expect(await prove("rust", "fn main() {}\n")).toMatchObject({
      outcome: "stopped",
      compileStderr: expect.stringContaining("No space left on device"),
    })
  }, 120_000)
})
