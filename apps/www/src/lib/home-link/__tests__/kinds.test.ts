/**
 * Each home-owned kind's reader asks the route the table names (HOME-STATE
 * HS1, #4050): the module `at` names holds the route's path up to its first
 * parameter. `pnpm check:home-kinds` holds the table to home's routes.
 */
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

import { HOME_KINDS } from "@/lib/home-link/kinds"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../../../..")

/** The route's path up to its first parameter: what its reader spells. */
const prefixOf = (route: string): string =>
  (route.split(" ")[1] ?? "").split("/:")[0] ?? ""

describe("HOME_KINDS", () => {
  it("names, for each kind read back, a reader that asks its route", () => {
    const misses = Object.entries(HOME_KINDS).flatMap(([id, kind]) => {
      if (kind.read.by === "later" || kind.read.by === "none") return []
      const source = readFileSync(join(ROOT, kind.read.at), "utf8")
      return source.includes(prefixOf(kind.read.route))
        ? []
        : [`${id}: ${kind.read.at} doesn't ask ${kind.read.route}`]
    })
    expect(misses).toEqual([])
  })

  it("says what a second phone misses until a kind is read back, and why one never is", () => {
    for (const kind of Object.values(HOME_KINDS))
      if (kind.read.by === "none")
        expect(kind.read.why.length).toBeGreaterThan(0)
      else if (kind.read.by === "later")
        expect(kind.read.gap.length).toBeGreaterThan(0)
  })
})
