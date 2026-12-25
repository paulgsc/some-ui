/**
 * @vitest-environment jsdom
 */

import { memorySaving, memoryShelf } from "@some-ui/voice-capture/testing"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { Answers } from "@/lib/session-reflection"
import { answersOf, QUESTIONS, reflections } from "@/lib/session-reflection"
import { setsOf } from "@/lib/session-reflection/policy"

const LIST = "some-ui:reflections"
const OLD = "some-ui:session-reflections"
const SESSIONS = ["s1", "s2", "s3"]
const ROUNDS = 1500

/** The same numbers for the same seed, each from 0 up to `below`. */
function numbers(seed: number): (below: number) => number {
  let at = seed
  return (below) => {
    at = (Math.imul(at, 1_664_525) + 1_013_904_223) >>> 0
    return Math.floor((at / 2 ** 32) * below)
  }
}

type Stored = ReadonlyArray<readonly [string, string]>
const stored = (): Stored => Object.entries({ ...localStorage })

/** A phone with room for `spare` more characters, that notes each write. */
function phone(spare: number): { writes: Array<Stored> } {
  const size = (): number => stored().flat().join("").length
  const most = size() + spare
  const writes: Array<Stored> = []
  const { setItem, removeItem } = Storage.prototype
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function set(
    this: Storage,
    key,
    value
  ): void {
    const was = this.getItem(key)
    const without = size() - (was === null ? 0 : key.length + was.length)
    if (without + key.length + value.length > most)
      throw new DOMException("full", "QuotaExceededError")
    Reflect.apply(setItem, this, [key, value])
    writes.push(stored())
  })
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function remove(
    this: Storage,
    key
  ): void {
    Reflect.apply(removeItem, this, [key])
    writes.push(stored())
  })
  return { writes }
}

/** The app closed once `made` of `writes` were, `was` stored before them. */
function kill(was: Stored, writes: ReadonlyArray<Stored>, made: number): void {
  vi.restoreAllMocks()
  localStorage.clear()
  for (const [key, value] of [was, ...writes][made])
    localStorage.setItem(key, value)
}

/** The app started again on what is stored. */
const start = (): void => {
  reflections.letGo([])
}

const shown = (sessionId: string): Answers =>
  answersOf(reflections.getSnapshot().kept, sessionId)?.answers ?? {}

const said = (answers: Answers): string =>
  JSON.stringify(QUESTIONS.map(({ key }) => answers[key] ?? null))

/** `under` where `over` doesn't answer. */
const joined = (over: Answers, under: Answers): Answers => ({
  ...under,
  ...over,
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

/**
 * OSA1 over its Family: each round is a phone with old answers waiting, sets
 * given since and, in some, two sets an earlier build left; then a few taps,
 * each on more or less room and some cut short between two writes. Whatever
 * came of that, once there is room each session has the one set its person
 * left it with.
 */
describe.each([
  // First: loading the phone's puts it in this one's place.
  ["the plain list", (): Promise<void> => Promise.resolve()],
  [
    "the phone's list",
    async (): Promise<void> => {
      const { reflectionVoice } = await import("@/lib/reflection-voice")
      reflectionVoice(memorySaving(memoryShelf()))
    },
  ],
])("one set of answers a session (OSA1), over %s", (_, over) => {
  it("neither loses an answer nor brings one back", async () => {
    await over()
    for (let seed = 1; seed <= ROUNDS; seed += 1) {
      const pick = numbers(seed)
      const some = (): Answers =>
        Object.fromEntries(
          QUESTIONS.filter(() => pick(2) === 0).map(({ key, options }) => [
            key,
            options[pick(options.length)][0],
          ])
        )
      // None, enough for an answer or two, or for a set or more.
      const room = (): number => pick([1, 80, 500][pick(3)])
      const waiting = new Map(SESSIONS.map((id) => [id, some()]))
      const earlier = new Map(
        SESSIONS.map((id) => [id, pick(4) === 0 ? some() : {}])
      )
      const own = new Map(SESSIONS.map((id) => [id, some()]))
      const of = (from: Map<string, Answers>, id: string): Answers =>
        from.get(id) ?? {}
      const set = (id: string, sessionId: string, day: number): unknown => ({
        id,
        sessionId,
        createdAt: `2026-10-0${String(day)}T00:00:00.000Z`,
        atMs: null,
        body: {
          kind: "answers",
          answers: of(day === 1 ? earlier : own, sessionId),
        },
      })
      const has = (answers: Answers): boolean => Object.keys(answers).length > 0
      localStorage.clear()
      localStorage.setItem(
        LIST,
        JSON.stringify([
          ...SESSIONS.filter((id) => has(of(own, id))).map((id) =>
            set(`own-${id}`, id, 5)
          ),
          ...SESSIONS.filter((id) => has(of(earlier, id))).map((id) =>
            set(`legacy-${id}`, id, 1)
          ),
        ])
      )
      const odd = pick(3) === 0 ? [{ id: "odd", answers: {} }] : []
      localStorage.setItem(
        OLD,
        JSON.stringify([
          ...SESSIONS.map((id) => ({ id, answers: of(waiting, id) })),
          ...odd,
        ])
      )
      // What each session may come to: more than one, only after a kill.
      const may = new Map(
        SESSIONS.map((id) => {
          const older = joined(of(earlier, id), of(waiting, id))
          return [id, [joined(of(own, id), older)]]
        })
      )
      const steps: Array<string> = []
      const tapped = new Set<string>()

      for (let tap = 0; tap < 4; tap += 1) {
        vi.restoreAllMocks()
        const look = phone(room())
        const cut = stored()
        start()
        if (pick(3) === 0) {
          // The start itself cut short, and the app started again.
          kill(cut, look.writes, pick(look.writes.length + 1))
          phone(room())
          start()
        }
        const id = SESSIONS[pick(SESSIONS.length)]
        tapped.add(id)
        const before = shown(id)
        const all = setsOf(reflections.getSnapshot().kept, id)
        const seen = all.flatMap(({ body }) => Object.keys(body.answers))
        vi.restoreAllMocks()
        const { writes } = phone(room())
        const was = stored()
        const { key, options } = QUESTIONS[pick(QUESTIONS.length)]
        const answer = options[pick(options.length)][0]
        const act = pick(5)
        const from = may.get(id) ?? []
        let to: Array<Answers> = from
        let isKept = true
        if (act === 0) {
          const { kept } = reflections.getSnapshot()
          const ids = kept.filter((r) => r.sessionId === id).map((r) => r.id)
          // One that waits, with none given since, is not on the screen.
          if (ids.length > 0) {
            isKept = reflections.letGo(ids)
            to = [{}]
          }
        } else if (act < 3 && before[key] !== undefined) {
          isKept = reflections.answer(id, key, null, null) === "kept"
          to = from.map(({ [key]: _gone, ...others }) => others)
        } else {
          isKept = reflections.answer(id, key, answer, null) === "kept"
          to = from.map((each) => ({ ...each, [key]: answer }))
        }
        steps.push(`${id} ${String(act)} ${key} ${answer} ${String(isKept)}`)
        may.set(id, isKept ? to : from)
        vi.restoreAllMocks()
        if (pick(3) > 0) continue
        // Cut short: only the first of its writes were made.
        const made = pick(writes.length + 1)
        kill(was, writes, made)
        // Let go, but for the old ones that waited (OSA1's Tolerance).
        const rest =
          act === 0
            ? from.map((each) =>
                Object.fromEntries(
                  Object.entries(each).filter(([name]) => !seen.includes(name))
                )
              )
            : []
        may.set(id, [...from, ...to, ...rest])
        steps.push(`killed after ${String(made)}`)
      }

      start()
      // A second look, for one that found room only once the first had moved.
      start()
      const { kept } = reflections.getSnapshot()
      for (const id of SESSIONS) {
        const why = `seed ${String(seed)}, ${id}: ${steps.join("; ")}`
        expect((may.get(id) ?? []).map(said), why).toContain(said(shown(id)))
        expect(
          kept.filter((r) => r.sessionId === id).length,
          why
        ).toBeLessThanOrEqual(1)
      }
      expect(localStorage.getItem(OLD)).toBeNull()
      // A set an earlier build left that said otherwise is kept aside.
      const copies = stored().flatMap(([name, set]) =>
        name.startsWith(`${LIST}:joined:`) ? [set] : []
      )
      for (const id of SESSIONS.filter((each) => !tapped.has(each))) {
        const [was, now] = [of(earlier, id), of(own, id)]
        const isOdd = QUESTIONS.some(
          ({ key }) =>
            was[key] !== undefined &&
            now[key] !== undefined &&
            was[key] !== now[key]
        )
        const copied = copies.filter((set) => set.includes(`"legacy-${id}"`))
        expect(copied, steps.join("; ")).toEqual(
          isOdd ? [expect.stringContaining(JSON.stringify(was))] : []
        )
      }
    }
  })
})
