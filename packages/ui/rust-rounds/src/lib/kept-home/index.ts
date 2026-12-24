/**
 * What Rust Rounds keeps on this phone that goes home to be kept there for
 * good (RR14, paulgsc/some-ui#2689; paulgsc/server#763), each item with
 * where it goes and the body it goes as. Pure over what is kept; apps/www's
 * Rust Rounds lane (`lib/home-link/rust-kept.ts`) sends them. The phone lets
 * go of a sitting once home holds it (`lib/home-link/sittings-let-go`, HS8),
 * and of nothing else here.
 *
 * - **The latest send of each week** (`lib/week-play/store`'s
 *   `weeksSent`), as it is kept, to `PUT /rust-weeks/:id/sent`, known by
 *   its `at` (`weekSendKey`), joined with home's draft of the week before it
 *   goes (#4049, `lib/week-play/home-draft`). A week is open until its deadline and can be
 *   sent again (RR22, #2832): home keeps the latest in place of the one
 *   before, and what it holds at the deadline counts, for good (the
 *   owner's call, C56). Earlier sends stay on this phone and go nowhere.
 *   Nothing goes once the week's deadline has passed on this phone's clock,
 *   since home refuses it then; the week's screen says it didn't count.
 *   Home records a week that closed unsent itself: nothing goes for
 *   silence. A take said but not sent by the deadline stays in the week's
 *   draft.
 * - **Each error pasted and kept** (`pasteStores`), to
 *   `PUT /rust-weeks/:id/pastes/:at`.
 * - **Each sitting of the card-era log** (`some-ui.rust-round-log/1`), to
 *   `PUT /rust-round-log/sessions/:id`, again whenever the cards add to it.
 * - **Each ask of the routine** (`roundAsks`, C2563): a focus folded in
 *   sooner than Monday (RR34) or a reflection to reply to (RR40), to `PUT /routine/prompts/:stamp`, the same
 *   home kind as a drama prompt (`prompts`), waiting like a week sent by
 *   points until home serves this build, since a home before it refuses
 *   the stamp.
 */
import type { Session } from "@rust-rounds/lib/formats"
import { LOG_SCHEMA } from "@rust-rounds/lib/formats"
import { keptLog } from "@rust-rounds/lib/play/store"
import type { WeekSent } from "@rust-rounds/lib/week-play/spec"
import {
  isClosed,
  latestSend,
  weekSendKey,
} from "@rust-rounds/lib/week-play/spec"
import {
  pasteStores,
  roundAsks,
  weeksSent,
} from "@rust-rounds/lib/week-play/store"
import { heldWeek, keptWeeks } from "@rust-rounds/lib/weeks"
import type { KeyedStorage, RoutineAskBody } from "@some-ui/core-utils"

type Going<Kind extends string, Wire> = {
  readonly kind: Kind
  /**
   * Its id among its kind: the week and when it was sent
   * (`weekSendKey`), when the paste was begun, the sitting, the ask's stamp.
   */
  readonly id: string
  readonly path: string
  readonly wire: Wire
}

/** One thing that goes home, by kind. */
export type KeptItem =
  | Going<"rustWeeks", WeekSent>
  | Going<"rustPastes" | "roundLog" | "prompts", unknown>

const week = (id: string): string => `/rust-weeks/${encodeURIComponent(id)}`

/** A sitting as it goes home. */
export const sittingItem = (session: Session): KeptItem => ({
  kind: "roundLog",
  id: session.id,
  path: `/rust-round-log/sessions/${encodeURIComponent(session.id)}`,
  wire: { schema: LOG_SCHEMA, ...session },
})

/**
 * Everything Rust Rounds keeps that goes home at `at` (milliseconds since
 * the epoch), in the order it goes. A week sent with takes of single points
 * (RR24), with the decisions at its forks (RR29), with the opening's
 * takes (#3269) or with its hand-offs to a chat (RR35), and an ask of the
 * routine (C2563), wait until `pointsServed`, home saying it serves this
 * build, since a home before them refuses them.
 */
export function keptGoing(
  storage: KeyedStorage | null,
  at: number,
  pointsServed: boolean
): Array<KeptItem> {
  const sends = weeksSent(storage).list() ?? []
  const held = keptWeeks(storage).held()
  const now = new Date(at).toISOString()
  const weeks = [...new Set(sends.map(({ week: id }) => id))]
    .flatMap((id) => {
      const sent = latestSend(sends.filter(({ week: of }) => of === id))
      return sent === null ? [] : [sent]
    })
    .filter((sent) => {
      const of = heldWeek(held, sent.week)
      return of === null || !isClosed(of.week, now)
    })
    .filter(
      (sent) =>
        pointsServed ||
        (sent.answers.every(({ point }) => point === undefined) &&
          (sent.verdicts ?? []).length === 0 &&
          (sent.opening ?? []).length === 0 &&
          (sent.handOffs ?? []).length === 0)
    )
    .map((sent): KeptItem => ({
      kind: "rustWeeks",
      id: weekSendKey(sent),
      path: `${week(sent.week)}/sent`,
      wire: sent,
    }))
  const pastes = pasteStores(storage)
    .pastes.list()
    .map(({ week: of, at, text, note }): KeptItem => ({
      kind: "rustPastes",
      id: at,
      path: `${week(of)}/pastes/${encodeURIComponent(at)}`,
      wire: { at, text, note },
    }))
  const sittings = keptLog(storage).sessions.map(sittingItem)
  const asks = pointsServed
    ? roundAsks(storage)
        .list()
        .map((ask): KeptItem => ({
          kind: "prompts",
          id: ask.stamp,
          path: `/routine/prompts/${encodeURIComponent(ask.stamp)}`,
          wire: ask satisfies RoutineAskBody,
        }))
    : []
  return [...weeks, ...pastes, ...sittings, ...asks]
}
