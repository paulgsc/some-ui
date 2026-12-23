/**
 * `reachedFrom` across workspaces (`beyond`), with how each file was
 * reached, and what it can't follow: a glob, a computed `import()`, and a
 * `new URL(…, import.meta.url)`, which a worker built from it runs.
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

import { reachedFrom } from "@/vitest/source-graph.js"

/** A tree of source files under a new directory. */
function tree(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), "source-graph-"))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

describe("reachedFrom", () => {
  it("walks into another workspace where `beyond` leads, and says how each file was reached", () => {
    const root = tree({
      "app/a.ts": 'import "./b"\nimport "@other/x"\nimport "left-alone"',
      "app/b.ts": "export {}",
      "other/x.ts": 'import "./y"',
      "other/y.ts": "export {}",
    })
    const reached = reachedFrom(
      {
        src: root,
        aliases: {},
        beyond: (specifier: string): string | null =>
          specifier === "@other/x" ? join(root, "other/x.ts") : null,
      },
      ["app/a.ts"]
    )
    expect([...reached.files].sort()).toEqual([
      "app/a.ts",
      "app/b.ts",
      "other/x.ts",
      "other/y.ts",
    ])
    expect(reached.via.get("other/y.ts")).toBe("other/x.ts")
    expect(reached.via.get("other/x.ts")).toBe("app/a.ts")
    expect(reached.imports.get("app/a.ts")).toEqual(
      new Set(["app/b.ts", "other/x.ts"])
    )
    expect([...reached.packages]).toEqual(["left-alone"])
  })

  it("leaves an asset alone when asked, and names what it can't follow", () => {
    const root = tree({
      "a.ts": [
        'import "./look.css"',
        'import notes from "./notes.md?raw"',
        'const g = import.meta.glob("./*.ts")',
        "const c = (n: string) => import(`./${n}`)",
        'const w = new Worker(new URL("./w.ts", import.meta.url).href)',
      ].join("\n"),
    })
    const reached = reachedFrom(
      { src: root, aliases: {}, assets: true },
      "a.ts"
    )
    expect([...reached.files]).toEqual(["a.ts"])
    expect(reached.unreadable).toEqual(["a.ts:3", "a.ts:4", "a.ts:5"])
  })

  it("walks several entries in one walk, and fails a code file's ?url", () => {
    const root = tree({
      "a.ts": "export {}",
      "b.ts": 'import "./c"',
      "c.ts": "export {}",
      "d.ts": 'import w from "./c.ts?url"',
    })
    const graph = { src: root, aliases: {}, assets: true }
    expect([...reachedFrom(graph, ["a.ts", "b.ts"]).files].sort()).toEqual([
      "a.ts",
      "b.ts",
      "c.ts",
    ])
    expect(() => reachedFrom(graph, "d.ts")).toThrow(/cannot resolve/)
  })
})
