/**
 * @vitest-environment jsdom
 *
 * UR1 (#4421) over the reflections' own list, plain and the phone's: a
 * written reflection, or a set of quick answers, that this build couldn't
 * read is back once a build can, and goes home as any other; one let go since
 * stays gone. A later build's row is one this build can't read, made
 * readable, wherever it is stored, as the later build opens.
 */
import { memorySaving, memoryShelf } from "@some-ui/voice-capture/testing"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Reflection, reflections } from "@/lib/session-reflection"

const KEY = "some-ui:reflections"
type Store = typeof reflections

/** The app opened: a page load's own store, over what storage holds. */
async function open(which: "plain" | "phone"): Promise<Store> {
  vi.resetModules()
  const { reflections } = await import("@/lib/session-reflection")
  if (which === "phone") {
    const { reflectionVoice } = await import("@/lib/reflection-voice")
    reflectionVoice(memorySaving(memoryShelf()))
  }
  return reflections
}

const line = (
  id: string,
  at: string,
  body: Reflection["body"] = { kind: "text", text: `line ${id}` }
): Reflection => ({
  id,
  sessionId: "s1",
  createdAt: `2026-12-${at}T09:00:00.000Z`,
  atMs: 1_000,
  body,
})
/** `reflection` in a shape this build can't read. */
const later = (reflection: Reflection): object => ({
  ...reflection,
  atMs: "1000",
})
const store = (rows: ReadonlyArray<object>): void =>
  localStorage.setItem(KEY, JSON.stringify(rows))
/** The later build is installed: what it wrote reads again. */
function upgrade(): void {
  for (const key of Object.keys(localStorage))
    localStorage.setItem(
      key,
      (localStorage.getItem(key) ?? "").replaceAll(
        '"atMs":"1000"',
        '"atMs":1000'
      )
    )
}
const kept = (reflections: Store): ReadonlyArray<string> =>
  reflections.getSnapshot().kept.map(({ id }) => id)

beforeEach(() => {
  localStorage.clear()
})

describe.each(["plain", "phone"] as const)("the %s list (UR1)", (which) => {
  it("has a written one back once a build reads it, though this one wrote since, and lets it go for good", async () => {
    store([later(line("w", "26")), line("a", "25")])
    const older = await open(which)
    expect(kept(older)).toEqual(["a"])
    expect(older.keep(line("b", "27"))).toBe("kept")

    upgrade()
    const newer = await open(which)
    expect(kept(newer)).toEqual(["b", "w", "a"])
    expect(newer.letGo(["w"])).toBe(true)
    expect(kept(newer)).toEqual(["b", "a"])
    expect(kept(await open(which))).toEqual(["b", "a"])
  })

  it("never brings back one let go here since, which home's copy of it was", async () => {
    store([later(line("w", "26")), line("a", "25")])
    const older = await open(which)
    older.keep(line("b", "27"))
    // Shown from home, though this build can't read this phone's own.
    older.fromHome({
      held: () => [line("w", "26")],
      answers: () => [],
      heldAnswers: () => (): boolean => false,
      subscribe: () => (): void => undefined,
      watch: () => (): void => undefined,
      sweep: () => true,
      mayHoldAnswers: () => false,
    })
    expect(older.getSnapshot().read.map(({ id }) => id)).toContain("w")
    older.letGo(["w", "a"])
    upgrade()
    expect(kept(await open(which))).toEqual(["b"])
  })

  it("never brings back a set of quick answers let go here since, which home's copy of it was", async () => {
    const answers = { worthwhile: "yes" } as const
    const set = line("q", "26", { kind: "answers", answers })
    store([later(set), line("a", "25")])
    const older = await open(which)
    older.keep(line("b", "27"))
    const { body: _answers, ...note } = set
    older.fromHome({
      held: () => [],
      answers: () => [{ note: { ...note, answers }, writtenAt: 1 }],
      heldAnswers: () => (): boolean => false,
      subscribe: () => (): void => undefined,
      watch: () => (): void => undefined,
      sweep: () => true,
      mayHoldAnswers: () => true,
    })
    expect(older.getSnapshot().read.map(({ id }) => id)).toContain("q")
    expect(older.letGo(["q"])).toBe(true)
    upgrade()
    expect(kept(await open(which))).toEqual(["b", "a"])
  })

  it("has a set of quick answers back, joined with those given since", async () => {
    store([
      later(
        line("q", "26", {
          kind: "answers",
          answers: { worthwhile: "yes", difficulty: "right" },
        })
      ),
    ])
    const older = await open(which)
    older.answer(
      "s1",
      "difficulty",
      "too-easy",
      null,
      new Date("2026-12-27T09:00:00.000Z")
    )
    upgrade()
    const newer = await open(which)
    newer.getSnapshot()
    const { answersOf } = await import("@/lib/session-reflection")
    expect(answersOf(newer.getSnapshot().kept, "s1")).toMatchObject({
      answers: { worthwhile: "yes", difficulty: "too-easy" },
    })
  })

  it("brings a written one back from a copy whose build noted nothing, one let go there too, and lets it go for good, but no quick answers", async () => {
    store([
      later(line("w", "26")),
      line("gone", "26"),
      later(line("q", "26", { kind: "answers", answers: {} })),
    ])
    const older = await open(which)
    older.letGo(["gone"])
    older.keep(line("b", "27"))
    // As an earlier build leaves it: the copy alone.
    localStorage.removeItem(`${KEY}:unread`)
    localStorage.removeItem("some-ui:reflections-let-go")
    upgrade()
    const newer = await open(which)
    expect(kept(newer)).toEqual(["b", "w", "gone"])
    expect(newer.letGo(["gone"])).toBe(true)
    expect(kept(await open(which))).toEqual(["b", "w"])
  })
})

it("has what home was still to hear of a session's answers back once a build reads it (UR1)", async () => {
  const OWED = "some-ui:answers-owed"
  const set = (sessionId: string, createdAt: unknown): object => ({
    id: `set-${sessionId}`,
    sessionId,
    createdAt,
  })
  const at = "2026-12-26T09:00:00.000Z"
  localStorage.setItem(OWED, JSON.stringify([set("s1", 7), set("s2", at)]))
  const older = await open("plain")
  older.answer("s2", "difficulty", "right", null)
  expect(older.answerSets().owed).toEqual([])

  localStorage.setItem(
    `${OWED}:unread`,
    (localStorage.getItem(`${OWED}:unread`) ?? "").replace("7", `"${at}"`)
  )
  const newer = await open("plain")
  expect(newer.answerSets().owed.map(({ sessionId }) => sessionId)).toEqual([
    "s1",
  ])
})
