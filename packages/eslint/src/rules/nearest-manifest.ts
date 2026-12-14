import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"

/** A package.json as read: its directory and its parsed fields. */
export type Manifest = {
  readonly dir: string
  readonly fields: Readonly<Record<string, unknown>>
}

// Keyed by directory; every directory walked while resolving a file is
// memoized to the same answer, so each package.json is read at most once
// across the whole lint run.
const byDir = new Map<string, Manifest | null>()

function read(dir: string): Manifest | null {
  try {
    const fields: unknown = JSON.parse(
      readFileSync(join(dir, "package.json"), "utf8")
    )
    return typeof fields === "object" && fields !== null
      ? { dir, fields: Object.fromEntries(Object.entries(fields)) }
      : null
  } catch {
    // Ignored: an unreadable package.json reads as no manifest, which each
    // rule treats as nothing to check.
    return null
  }
}

/** The nearest package.json above `file`, or null at the filesystem root. */
export function nearestManifest(file: string): Manifest | null {
  const walked: Array<string> = []
  let dir = dirname(file)
  for (;;) {
    const known = byDir.get(dir)
    if (known !== undefined) {
      for (const d of walked) byDir.set(d, known)
      return known
    }
    walked.push(dir)
    if (existsSync(join(dir, "package.json"))) {
      const manifest = read(dir)
      for (const d of walked) byDir.set(d, manifest)
      return manifest
    }
    const parent = dirname(dir)
    if (parent === dir) {
      for (const d of walked) byDir.set(d, null)
      return null
    }
    dir = parent
  }
}

/** The names a manifest field (`dependencies`, `peerDependencies`, …) lists. */
export function namesIn(manifest: Manifest, field: string): Set<string> {
  const value = manifest.fields[field]
  return new Set(
    typeof value === "object" && value !== null ? Object.keys(value) : []
  )
}
