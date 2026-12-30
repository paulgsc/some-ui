/**
 * @vitest-environment jsdom
 *
 * A written reflection let go on this phone, over the app's own list and copy
 * (`wireReflectionsHome`, RHW1): its text leaves the phone's copy of home's as
 * it is let go, and home's later answers don't bring it back.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

import { COPIES } from "@/lib/home-link/copy-keys"
import type { Pairing } from "@/lib/home-link/model"
import { wireReflectionsHome } from "@/lib/home-link/reflections-copy"
import type { Asked } from "@/lib/home-link/while-busy"
import { FRESH_MS } from "@/lib/pull-refresh/policy"
import type { Reflection } from "@/lib/session-reflection"
import { LET_GO_KEPT, reflections } from "@/lib/session-reflection"

const LET_GO_KEY = "some-ui:reflections-let-go"

const home = vi.hoisted((): { held: Array<unknown> } => ({ held: [] }))

/** As home answers: its newest 1,000, by when each was said. */
vi.mock("@/lib/home-link/logs-read", () => ({
  askSessionNotes: (): Promise<Asked> =>
    Promise.resolve({ kind: "unreachable" }),
  askReflections: (): Promise<Asked> => {
    const at = (r: unknown): string =>
      String(Reflect.get(Object(r), "createdAt"))
    const newest = [...home.held]
      .sort((a, b) => at(b).localeCompare(at(a)))
      .slice(0, 1_000)
    return Promise.resolve({
      kind: "answered",
      answer: { status: 200, body: JSON.stringify({ reflections: newest }) },
    })
  },
}))

// The link alone is stood in for: a phone paired, and in front.
vi.mock("@/lib/home-link/phone-copy", async (): Promise<unknown> => {
  const keys = await import("@/lib/home-link/copy-keys")
  return {
    phoneCopy: (kind: keyof typeof COPIES): unknown => ({
      key: keys.COPIES[kind].key,
      storage: (): Storage => localStorage,
      inFront: (): boolean => true,
      pairing: (): Pairing => ({ kind: "paired", id: "p1" }),
      watchPairing: (): (() => void) => () => undefined,
    }),
  }
})

/** The `n`th said: one a minute. */
const line = (n: number): Reflection => ({
  id: `r${String(n)}`,
  sessionId: "s1",
  createdAt: new Date(Date.UTC(2026, 10, 1, 9, n)).toISOString(),
  atMs: null,
  body: { kind: "text", text: `words ${String(n)}.` },
})

const copyText = (): string =>
  localStorage.getItem(COPIES.reflections.key) ?? ""
const shown = (): Array<string> =>
  reflections.getSnapshot().read.map((r) => r.id)

let now = Date.now()
/** Opens a screen that reads them, a while after the last, until home has answered it. */
const readHome = async (): Promise<void> => {
  now += FRESH_MS
  vi.spyOn(Date, "now").mockReturnValue(now)
  const stop = reflections.watchHome()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await new Promise((resolve) => setTimeout(resolve, 0))
  stop()
}

/** The phone's storage taking anything but `refused`. */
const refuse = (refused: string): { mockRestore: () => void } => {
  const { setItem } = Storage.prototype
  return vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    this: Storage,
    key,
    value
  ) {
    if (key === refused) throw new DOMException("full", "QuotaExceededError")
    setItem.call(this, key, value)
  })
}

wireReflectionsHome()
// The app's lane listens from its start.
reflections.subscribe(() => undefined)

beforeEach(async () => {
  home.held = []
  localStorage.clear()
  // The copy in memory outlives the storage: emptied by letting all of it go.
  reflections.letGo(shown())
  localStorage.clear()
  reflections.leftMoved()
  await readHome()
  expect(shown()).toEqual([])
})

describe("RHW1: a reflection let go on this phone", () => {
  it("leaves the phone's copy of home's, text and all, as it is let go", async () => {
    home.held = [line(1), line(2)]
    await readHome()
    expect(shown()).toEqual(["r2", "r1"])
    expect(copyText()).toContain("words 1.")

    expect(reflections.letGo(["r1"])).toBe(true)
    expect(copyText()).not.toContain("words 1.")
    expect(copyText()).toContain("words 2.")
    expect(localStorage.getItem(LET_GO_KEY)).not.toContain("words")

    await readHome()
    expect(shown()).toEqual(["r2"])
    expect(copyText()).not.toContain("words 1.")
  })

  it("leaves at the next read where the phone wouldn't store the smaller copy, and isn't shown till then", async () => {
    home.held = [line(3), line(4)]
    await readHome()
    const full = refuse(COPIES.reflections.key)
    expect(reflections.letGo(["r3"])).toBe(true)
    expect(copyText()).toContain("words 3.")
    expect(shown()).toEqual(["r4"])
    // A read the storage refuses too leaves it for the one after.
    await readHome()
    full.mockRestore()
    expect(copyText()).toContain("words 3.")
    await readHome()
    expect(copyText()).not.toContain("words 3.")
  })

  it("keeps its own out of the copy, and one let go of its own doesn't come back from home", async () => {
    reflections.keep(line(5))
    home.held = [line(5), line(6)]
    await readHome()
    expect(copyText()).not.toContain("words 5.")
    reflections.letGo(["r5"])
    await readHome()
    expect(shown()).toEqual(["r6"])
    expect(copyText()).not.toContain("words 5.")
  })

  it(`remembers the ${String(LET_GO_KEPT)} said most recently: past them the one said longest ago is forgotten, and doesn't come back`, async () => {
    // Said 1 to 1,000 and all let go, the one said first let go last.
    home.held = Array.from({ length: LET_GO_KEPT + 1 }, (_, n) => line(n + 1))
    localStorage.setItem(
      LET_GO_KEY,
      JSON.stringify(
        Array.from({ length: LET_GO_KEPT }, (_, n) => {
          const { id, createdAt } = line(n + 1)
          return { id, createdAt }
        })
      )
    )
    reflections.leftMoved()
    await readHome()
    expect(shown()).toEqual([`r${String(LET_GO_KEPT + 1)}`])

    reflections.letGo([`r${String(LET_GO_KEPT + 1)}`])
    expect(reflections.wasLetGo("r1")).toBe(false)
    expect(reflections.wasLetGo("r2")).toBe(true)
    await readHome()
    expect(shown()).toEqual([])
    expect(copyText()).not.toContain("words")
  })

  /** Remembers `LET_GO_KEPT` let go, said after the first. */
  const rememberNewer = (): void => {
    localStorage.setItem(
      LET_GO_KEY,
      JSON.stringify(
        Array.from({ length: LET_GO_KEPT }, (_, n) => {
          const { id, createdAt } = line(n + 2)
          return { id, createdAt }
        })
      )
    )
    reflections.leftMoved()
  }

  it("lets go of one said before all it remembers: it leaves the copy, and stays gone where home no longer lists it", async () => {
    home.held = [line(1)]
    await readHome()
    rememberNewer()
    home.held = Array.from({ length: LET_GO_KEPT + 1 }, (_, n) => line(n + 1))
    expect(shown()).toEqual(["r1"])

    expect(reflections.letGo(["r1"])).toBe(true)
    expect(shown()).toEqual([])
    expect(copyText()).not.toContain("words 1.")
    await readHome()
    expect(shown()).toEqual([])
  })

  it("shows it again where those never reached home, and it can be let go again (the Tolerance)", async () => {
    home.held = [line(1)]
    await readHome()
    rememberNewer()
    reflections.letGo(["r1"])
    expect(shown()).toEqual([])
    await readHome()
    expect(shown()).toEqual(["r1"])
    expect(reflections.letGo(["r1"])).toBe(true)
    expect(shown()).toEqual([])
  })

  it("keeps one listed whose let go the phone wouldn't remember", async () => {
    home.held = [line(1)]
    await readHome()
    const full = refuse(LET_GO_KEY)
    expect(reflections.letGo(["r1"])).toBe(false)
    full.mockRestore()
    expect(shown()).toEqual(["r1"])
    expect(copyText()).toContain("words 1.")
  })

  it("says it isn't let go when one it can't remember won't leave the copy", async () => {
    home.held = [line(1)]
    await readHome()
    rememberNewer()
    const full = refuse(COPIES.reflections.key)
    expect(reflections.letGo(["r1"])).toBe(false)
    full.mockRestore()
    expect(shown()).toEqual(["r1"])
  })
})
