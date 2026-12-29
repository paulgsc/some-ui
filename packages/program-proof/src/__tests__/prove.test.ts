import { spawnSync } from "node:child_process"
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { NothingRun } from "@program-proof/apart"
import { prove, proveReact, provesHere } from "@program-proof/prove"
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

/** A component that says each of its renders, and a root to render it in. */
const REACT = (body: string): string =>
  `import { act, useEffect, useRef, useState } from "react"
import { createRoot } from "react-dom/client"

${body}

const page = document.createElement("div")
await act(async () => createRoot(page).render(<App />))
`

/** What a run said on stderr, for a failure to show: one that throws says why. */
const said = (run: object): string | undefined =>
  "stderr" in run ? String(run.stderr) : undefined

describe.runIf(root)("a React program proved", () => {
  it("runs with React in a page of its own", async () => {
    const { run, react } = await proveReact(
      `${REACT(`function App() {
  const count = useRef(0)
  const [on, setOn] = useState(false)
  useEffect(() => {
    count.current += 1
    console.log("effect", count.current, on)
    if (!on) setOn(true)
  }, [on])
  return <button>{String(on)}</button>
}`)}console.log(page.innerHTML)
`
    )
    expect(react).toMatch(/^19\./)
    expect(run, said(run)).toMatchObject({
      outcome: "prints",
      stdout: "effect 1 false\neffect 2 true\n<button>true</button>\n",
    })
  }, 60_000)

  it("has what a browser's window has", async () => {
    const { run } = await proveReact(
      `localStorage.setItem("a", "1")
const input = document.createElement("input")
await new Promise((done) => requestAnimationFrame(done))
input.addEventListener("keydown", (e) => console.log(e.key))
input.dispatchEvent(new KeyboardEvent("keydown", { key: "x" }))
console.log(localStorage.getItem("a"), input instanceof HTMLInputElement, window.innerWidth > 0)
export {}
`
    )
    expect(run, said(run)).toMatchObject({
      outcome: "prints",
      stdout: "x\n1 true true\n",
    })
  }, 60_000)

  it("has them under a node with a web storage of its own", async () => {
    // As node 25 and later have, with no file to keep it in.
    standIn("node", `exec ${process.execPath} --experimental-webstorage "$@"`)
    const { run } = await proveReact(
      `sessionStorage.setItem("a", "1")
localStorage.setItem("b", "2")
console.log(sessionStorage.getItem("a"), localStorage.getItem("b"), navigator === window.navigator)
export {}
`
    )
    expect(run, said(run)).toMatchObject({
      outcome: "prints",
      stdout: "1 2 true\n",
    })
  }, 60_000)

  it("calls a form's action with what was typed, and an abort's listener", async () => {
    const { run } = await proveReact(
      `${REACT(`function App() {
  return (
    <form action={(data: FormData) => console.log("got", data.get("q"))}>
      <input name="q" defaultValue="hi" />
      <button type="submit">Send</button>
    </form>
  )
}`)}document.body.append(page)
await act(async () => page.querySelector("button")!.click())
const stop = new AbortController()
stop.signal.addEventListener("abort", () => console.log("aborted"))
page.addEventListener("x", () => console.log("heard"), { signal: stop.signal })
stop.abort()
page.dispatchEvent(new Event("x"))
`
    )
    expect(run, said(run)).toMatchObject({
      outcome: "prints",
      stdout: "got hi\naborted\n",
    })
  }, 60_000)

  it("gives web classes that take one another", async () => {
    const { run } = await proveReact(
      `const form = new FormData()
form.set("q", "hi")
console.log(await new Response(new Blob(["zz"])).text())
console.log((await new Request("https://a.test/", { method: "POST", body: form }).formData()).get("q"))
const url = URL.createObjectURL(new Blob(["a"]))
URL.revokeObjectURL(url)
console.log(url.startsWith("blob:"), new URL("/b", "https://a.test").pathname)
console.log(new URLSearchParams("a=1").get("a"), new TextDecoder().decode(new TextEncoder().encode("ok")))
const stop = new AbortController()
console.log(stop.signal instanceof AbortSignal, structuredClone([1]) instanceof Array)
const { port1, port2 } = new MessageChannel()
port2.onmessage = ({ data }) => { console.log(data); port2.close() }
port1.postMessage("sent")
try { new URL("nope") } catch (error) { console.log(error instanceof TypeError) }
try { void fetch("https://a.test") } catch (error) { console.log(String(error)) }
window.fetch = async () => new Response("mine")
console.log(await (await fetch("/x")).text())
export {}
`
    )
    expect(run, said(run)).toMatchObject({
      outcome: "prints",
      stdout:
        "zz\nhi\ntrue /b\n1 ok\ntrue true\ntrue\nError: fetch answers nothing in a proof: give the program one of its own\nmine\nsent\n",
    })
  }, 60_000)

  it("is refused by tsc where React's own types refuse it, in its own file", async () => {
    const { run } = await proveReact(
      REACT(`function App() {
  return <button disabled="yes">x</button>
}`)
    )
    expect(run, said(run)).toMatchObject({
      outcome: "compile-error",
      code: "TS2322",
      diagnostics: [{ at: { file: "main.tsx", span: { lineStart: 5 } } }],
    })
  }, 60_000)

  it("throws what React throws", async () => {
    const { run } = await proveReact(
      REACT(`function App() {
  if (useRef(1).current === 1) throw new Error("no")
  return <p />
}`)
    )
    expect(run, said(run)).toMatchObject({ outcome: "throws" })
  }, 60_000)
})
