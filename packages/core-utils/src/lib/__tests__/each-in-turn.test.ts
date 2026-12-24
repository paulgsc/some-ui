import type { ItemEnd } from "@core-utils/lib/each-in-turn"
import { eachInTurn, PASSED, WENT } from "@core-utils/lib/each-in-turn"
import type { HomeExchanged } from "@core-utils/lib/home-exchange"
import { createTurns } from "@core-utils/lib/turns"
import { describe, expect, it } from "vitest"

const ENDS = ["went", "passed", "waits", "failed", "ends", "thrown"] as const
type End = (typeof ENDS)[number]

const every = <T>(of: ReadonlyArray<T>, count: number): Array<Array<T>> =>
  count === 0
    ? [[]]
    : every(of, count - 1).flatMap((row) => of.map((one) => [...row, one]))

const ITEM_ENDS: Record<Exclude<End, "thrown">, (at: number) => ItemEnd> = {
  went: () => WENT,
  passed: () => PASSED,
  waits: () => ({ kind: "waits" }),
  failed: (at) => ({ kind: "failed", why: String(at) }),
  ends: (at) => ({
    kind: "ends",
    itsOwn: true,
    ended: { kind: "failed", why: `ends ${String(at)}` },
  }),
}

const endOf = (end: End, at: number): ItemEnd => {
  if (end === "thrown") throw new Error(String(at))
  return ITEM_ENDS[end](at)
}

/** What ITEM1 says of one run: which items are asked for, and how it ends. */
function expected(
  ends: ReadonlyArray<End>,
  keys: ReadonlyArray<string>
): { asked: Array<number>; ended: string } {
  const asked: Array<number> = []
  const left = new Set<string>()
  let first: string | null = null
  let hasFailedLast = false
  // Items go key by key, the first item's key first.
  const order = [...new Set(keys)].flatMap((key) =>
    keys.flatMap((each, at) => (each === key ? [at] : []))
  )
  for (const at of order) {
    const key = keys[at] ?? ""
    if (left.has(key)) continue
    asked.push(at)
    const end = ends[at]
    if (end === "thrown") return { asked, ended: `threw ${at}` }
    if (end === "ends") return { asked, ended: first ?? `failed ends ${at}` }
    if (end === "went") hasFailedLast = false
    if (end === "waits") left.add(key)
    if (end === "failed") {
      first ??= `failed ${at}`
      if (hasFailedLast) return { asked, ended: first }
      hasFailedLast = true
      left.add(key)
    }
  }
  return { asked, ended: first ?? "synced" }
}

const said = (run: Promise<HomeExchanged>): Promise<string> =>
  run.then(
    (ended) => (ended.kind === "failed" ? `failed ${ended.why}` : ended.kind),
    (error: unknown) => `threw ${error instanceof Error ? error.message : ""}`
  )

describe("the items of a step (ITEM1)", () => {
  it.each([
    ["each its own key", ["a", "b", "c", "d"]],
    ["the first and third under one", ["a", "b", "a", "c"]],
    ["two under each", ["a", "a", "b", "b"]],
  ])(
    "ITEM1: goes past what home fails at, holding back only its key, whatever the ends, with %s",
    async (_, keys) => {
      for (const ends of every(ENDS, 4)) {
        const asked: Array<number> = []
        const ended = await said(
          eachInTurn(
            createTurns(Infinity),
            [0, 1, 2, 3],
            (at) => keys[at] ?? "",
            (at) => {
              asked.push(at)
              return Promise.resolve().then(() => endOf(ends[at] ?? "went", at))
            }
          )
        )
        expect({ asked, ended }, ends.join()).toEqual(expected(ends, keys))
      }
    }
  )

  it("ITEM1: a step ended by what says nothing of the item keeps its turn, first or last as it was", async () => {
    const turns = createTurns(Infinity)
    const ends: Record<string, ItemEnd> = {}
    const run = async (): Promise<Array<string>> => {
      const asked: Array<string> = []
      await eachInTurn(turns, ["a", "b"], String, (key) => {
        asked.push(key)
        return Promise.resolve(ends[key] ?? WENT)
      })
      return asked
    }
    const busy: ItemEnd = {
      kind: "ends",
      ended: { kind: "failed", why: "busy" },
    }
    ends.a = busy
    expect(await run()).toEqual(["a"])
    expect(await run()).toEqual(["a"])
    ends.a = { kind: "failed", why: "a" }
    expect(await run()).toEqual(["a", "b"])
    ends.a = busy
    expect(await run()).toEqual(["b", "a"])
    expect(await run()).toEqual(["b", "a"])
  })

  it.each(
    (["failed", "ends", "thrown"] as const).flatMap((bad) =>
      ["abcde", "aabbc", "abacb"].map((keys) => [bad, keys] as const)
    )
  )(
    "ITEM1: whichever items always end %s, all that need none of them go within one more run than there are of them, under the keys %s",
    async (bad, keys) => {
      const items = [0, 1, 2, 3, 4]
      for (const stuck of every([true, false], items.length)) {
        const turns = createTurns(Infinity)
        const gone = new Set<number>()
        const runs = stuck.filter(Boolean).length + 1
        for (let run = 0; run < runs; run += 1) {
          await said(
            eachInTurn(
              turns,
              items.filter((at) => !gone.has(at)),
              (at) => keys[at] ?? "",
              (at) =>
                Promise.resolve().then(() => {
                  if (stuck[at] === true) return endOf(bad, at)
                  gone.add(at)
                  return WENT
                })
            )
          )
        }
        const free = items.filter(
          (at) =>
            !stuck.some(
              (isStuck, by) => isStuck && by <= at && keys[by] === keys[at]
            )
        )
        expect([...gone].sort(), stuck.join()).toEqual(free)
      }
    }
  )
})
