/**
 * QF1 (C3027): nothing this package exports reaches a key, so no build of the
 * app holds one. It walks the imports from the package's door, as `exports` in
 * `package.json` gives no other.
 */
import { existsSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "vitest"

const SRC = fileURLToPath(new URL("../../..", import.meta.url))

function fileOf(from: string, name: string): string | null {
  const base = name.startsWith("@interview-week/")
    ? join(SRC, name.slice("@interview-week/".length))
    : name.startsWith(".")
      ? resolve(dirname(from), name)
      : null
  if (base === null) return null
  const found = [base, `${base}.ts`, join(base, "index.ts")].find(
    (path) => /\.\w+$/.test(path) && existsSync(path)
  )
  if (found === undefined) throw new Error(`${from}: no file for ${name}`)
  return found
}

function reachedFrom(entry: string): Set<string> {
  const reached = new Set<string>()
  const left = [entry]
  for (let file = left.pop(); file !== undefined; file = left.pop()) {
    if (reached.has(file)) continue
    reached.add(file)
    const names = readFileSync(file, "utf8").matchAll(
      /(?:from|import)\s*\(?\s*["']([^"']+)["']/g
    )
    for (const [, name = ""] of names) {
      const next = fileOf(file, name)
      if (next !== null) left.push(next)
    }
  }
  return reached
}

it("keeps the key and the sample cards out of what the package exports", () => {
  const manifest: { exports: object } = JSON.parse(
    readFileSync(join(SRC, "../package.json"), "utf8")
  )
  expect(Object.keys(manifest.exports)).toEqual(["."])

  const reached = reachedFrom(join(SRC, "index.ts"))
  expect(reached).toContain(join(SRC, "lib/quickfire/set.ts"))
  expect([...reached].filter((path) => /quickfire/.test(path)).sort()).toEqual([
    join(SRC, "lib/quickfire/copy.ts"),
    join(SRC, "lib/quickfire/set.ts"),
  ])
  // The walk does see the key from a module that imports it.
  expect(reachedFrom(join(SRC, "lib/quickfire/key.ts"))).toContain(
    join(SRC, "lib/quickfire/set.ts")
  )
})
