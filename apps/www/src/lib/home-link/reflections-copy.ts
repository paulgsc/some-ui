/**
 * The written reflections home keeps, read back (HOME-STATE HS5,
 * #4050; `./kinds`' `reflections`, over `./home-copy`), so one typed on one
 * phone is read on the other. Home gives them whole and never drops one, so
 * this is a log's copy of one page, asked for as a screen that reads them
 * opens and as the app comes back to the front, and kept, so they are read
 * away from home too.
 *
 * It holds only what this phone lacks and what its person hasn't let go
 * here: one let go leaves it then, text and all (`sweep`). `lib/session-reflection` is handed it (`wireReflectionsHome`) and
 * lays it beside this phone's own, which it never touches: what goes home,
 * and what may leave the phone, is this phone's own alone.
 *
 * RHW1 (promise, #4050):
 * - Claim: a written reflection one phone sent home is read on the other the
 *   next time a screen that shows reflections opens or the app comes back to
 *   the front with home answering; one let go on a phone stays gone from
 *   that phone, its text with it; none is shown twice; and what the read brings is never sent
 *   home, counted as this phone's own, or written to its list.
 * - Family: which phone wrote it (this one, another) × where this phone's
 *   own is (kept, past the offline set, let go, never here) × the order of
 *   its send, its let go and each read × home answering, away, or a home
 *   from before this read × the pairing (one home, still being read,
 *   unpaired, another home).
 * - Tolerance: moments after a whole read, a screen shown again reads as
 *   that one stops answering, up to 30 s late with home answering (`./freshness`, #4572); home gives its newest 1,000, and the copy keeps
 *   `COPIES.reflections` of them, the oldest going first; home holds
 *   every one. One that leaves this phone's offline set is out of reach from
 *   then until the next read of home. One let go here by a build before this
 *   one shows again, until it is let go again. The phone remembers the 1,000
 *   let go that were said most recently (`LET_GO_KEPT`), as many as home
 *   gives: where some of those never reached this home, one said before them
 *   can show again at a read, and be let go again. Where the phone's storage
 *   won't take the smaller copy, the text of one let go stays in it, unshown,
 *   until it does at a later read. A reflection names its session by the id
 *   it has on the phone it was typed on: a session copied home before C2875
 *   has another there, so what one phone wrote about it is read apart from it
 *   on the other, both ways (`components/reflection/elsewhere`).
 * - Proof: `__tests__/reflections-copy.test.ts`, over the app's own list and
 *   copy `__tests__/reflections-let-go.test.ts`,
 *   `lib/session-reflection/__tests__/store.test.ts`, and, for a session and
 *   its reflections meeting on both phones,
 *   `lib/study-sessions/__tests__/two-phones.test.ts`.
 */
import { z } from "zod"

import { reflections } from "@/lib/session-reflection"

import { COPIES } from "./copy-keys"
import type { CopySpec, Held, HomeCopy } from "./home-copy"
import { homeCopy, isHeld } from "./home-copy"
import { askReflections } from "./logs-read"
import { phoneCopy } from "./phone-copy"
import { mayHoldAnswers } from "./session-notes"
import { answersAtHome } from "./session-notes-copy"

/** `GET /routine/reflections`, each as home gave it. */
const ANSWER = z
  .object({ reflections: z.array(z.unknown()) })
  .transform((body): ReadonlyArray<Held> => body.reflections.filter(isHeld))

/** The copy over `ports`: what the app uses, and what a test hands in. */
export const reflectionsCopy = (
  ports: Pick<
    CopySpec<"all", "all">,
    | "key"
    | "ask"
    | "own"
    | "takes"
    | "storage"
    | "inFront"
    | "pairing"
    | "watchPairing"
  >
): HomeCopy =>
  homeCopy<"all", "all">({
    ...ports,
    pages: () => ["all"],
    through: () => "all",
    readThrough: (value) => (value === "all" ? value : null),
    answer: ANSWER,
    order: ({ createdAt }) =>
      typeof createdAt === "string" ? Date.parse(createdAt) || 0 : 0,
    maxBytes: COPIES.reflections.bytes,
  })

const copy = reflectionsCopy({
  ...phoneCopy("reflections"),
  ask: askReflections,
  own: () => new Set(reflections.getSnapshot().kept.map((r) => r.id)),
  takes: (record) => !reflections.wasLetGo(record.id),
})

/** Hands the copy to the reflections' screens, with the one-tap answers beside it (`./session-notes-copy`). */
export const wireReflectionsHome = (): void =>
  reflections.fromHome({
    held: copy.held,
    answers: answersAtHome.answers,
    heldAnswers: answersAtHome.heldAnswers,
    subscribe: (listener) => {
      const stops = [
        copy.subscribe(listener),
        answersAtHome.subscribe(listener),
      ]
      return (): void => {
        for (const stop of stops) stop()
      }
    },
    watch: () => {
      const stops = [copy.watch(), answersAtHome.watch()]
      return (): void => {
        for (const stop of stops) stop()
      }
    },
    sweep: copy.sweep,
    mayHoldAnswers,
  })

/** Reads the written ones now; whether home gave them. */
export const readReflectionsNow = (): Promise<boolean> => copy.readNow()
