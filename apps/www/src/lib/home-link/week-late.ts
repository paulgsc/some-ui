/**
 * A week's send home didn't have at the deadline (#4654): made here, still on
 * this phone, and never to count, since what stood on home then is the record.
 *
 * **WL1 (promise): a week's send that didn't reach home by its deadline is
 * said to the person, and counted as refused until it has been.**
 * - _Claim:_ of each week, the last send kept on this phone that the phone
 *   doesn't remember home holding is asked of home's own record of the week
 *   once it has closed (`./week-sends`, by its lane, after all that run sends). Where that record has
 *   all the send says, it is remembered as held; where it lacks some, or has
 *   no send, it is late: counted as refused by its lane and in the phone's
 *   report (so by its alert, `PhoneRefused` in paulgsc/server), and said once over whatever screen is up
 *   (`./refused-records`), until the person puts that away or the week's page
 *   has said it didn't reach home (`saidLate`). Until such a record could be
 *   read, it is neither counted nor said. Being told ends the count alone: the
 *   send and its takes are never touched by any of this.
 * - _Family:_ kind of week (Rust Rounds, interview) × why home lacks it
 *   (refused, or never reached) × what home's record has (all of it, some, no
 *   send, still open, unreadable, no answer, no such week) × whether this
 *   phone still holds the week × what this phone remembers × told by the
 *   notice, by the page, or not.
 * - _Proof:_ `__tests__/week-sends.test.ts`, "WL1"; `week-late.test.tsx`; and
 *   each week's screen test for when its page has said so.
 * - _Tolerance:_ one home's record answers for but can't be read here is asked
 *   again only when the app next starts. One of Rust Rounds' opening made
 *   before home's last send is not looked for: its record names only the take
 *   the week plays. A send found late while home's clock ran ahead isn't
 *   offered again once that is put right. A week whose file the phone no longer
 *   holds is taken for open, so it is asked of among those, not last. Told
 *   again: one its page had told of before this build; and on a phone paired with another home, or too full to keep that it
 *   was told, or past `TOLD_CAP`.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { fingerprintOf, localStorageOrNull } from "@some-ui/core-utils"
import { weeksSent } from "@some-ui/rust-rounds"
import { latestSend, weekSendKey } from "@some-ui/voice-capture"

import { interviewSent } from "@/lib/interview-week/store"
import { movesSignal } from "@/lib/moves"

import { pairing } from "./index"
import type { Pairing } from "./model"
import type { Sent } from "./sent"
import { heldUnder, readSent, rememberSent } from "./sent"

/** The kinds of week, as `./sent` remembers their sends. */
export type WeekKind = "rustWeeks" | "interviewWeeks"

type Send = { readonly week: string; readonly at: string }

const SENDS: Readonly<
  Record<WeekKind, (storage: KeyedStorage | null) => ReadonlyArray<Send>>
> = {
  rustWeeks: (storage) => weeksSent(storage).list() ?? [],
  interviewWeeks: (storage) => interviewSent(storage).list() ?? [],
}

/** What `./sent` remembers of a late send, where it keeps the bytes of one home holds. */
export const lateWord = (sent: Send): string => `late ${fingerprintOf(sent)}`

/** Whether home's record of `sent`'s week, closed, was read to lack some of it. */
export const isLate = (
  memory: Sent | null,
  kind: WeekKind,
  sent: Send
): boolean => memory?.[kind][weekSendKey(sent)] === lateWord(sent)

/** The last send of each week. */
const lastOfEach = <S extends Send>(sends: ReadonlyArray<S>): Array<S> =>
  [...new Set(sends.map(({ week }) => week))].flatMap(
    (id) => latestSend(sends.filter(({ week }) => week === id)) ?? []
  )

/** Those whose week's record home answered and this phone couldn't read, since the app started, by pairing. */
const unreadHere = new Set<string>()

const unreadKey = (under: string, kind: WeekKind, sent: Send): string =>
  `${under} ${kind}/${weekSendKey(sent)}`

/** `sent`'s week isn't asked of home again until the app next starts. */
export const notRead = (under: string, kind: WeekKind, sent: Send): void => {
  unreadHere.add(unreadKey(under, kind, sent))
}

/** Of `sends`, the last of each week that has closed (none of `going`, those still open), home not known to hold it nor to lack it. */
export const toSettle = <S extends Send>(
  kind: WeekKind,
  sends: ReadonlyArray<S>,
  going: ReadonlyArray<S>,
  memory: Sent,
  held: (sent: S) => boolean
): Array<S> => {
  const open = new Set(going.map(({ week }) => week))
  return lastOfEach(sends).filter(
    (sent) =>
      !open.has(sent.week) &&
      !held(sent) &&
      !isLate(memory, kind, sent) &&
      !unreadHere.has(unreadKey(memory.pairing, kind, sent))
  )
}

const told = movesSignal()

/** Moves as the person is told of something home didn't take. */
export const toldMoves = told.moves
export const toldMoved = told.moved

/** How `./sent` marks that the person was told of it, as `./refused-records` does. */
const toldKey = (kind: WeekKind, sent: Send): string =>
  `${kind}/${weekSendKey(sent)}`

/** The late sends of `kind` the person hasn't been told of, each by its key. */
export function weeksLate(
  kind: WeekKind,
  storage: KeyedStorage | null,
  under: Pairing
): ReadonlyArray<string> {
  const memory = heldUnder(storage, under)
  if (memory === null) return []
  return lastOfEach(SENDS[kind](storage))
    .filter(
      (sent) =>
        isLate(memory, kind, sent) &&
        !(toldKey(kind, sent) in memory.refusedTold)
    )
    .map(weekSendKey)
}

/** The week's page has said, from home's own record, that `sent` didn't reach home. */
export function saidLate(kind: WeekKind, sent: Send): void {
  const under = pairing()
  if (under.kind !== "paired") return
  const storage = localStorageOrNull()
  const memory = readSent(storage, under.id)
  const key = toldKey(kind, sent)
  if (key in memory.refusedTold) return
  rememberSent(storage, memory, { refusedTold: { [key]: "" } })
  told.moved()
}
