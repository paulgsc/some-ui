/**
 * How a week's send goes home, whatever kind of week it is (#4049; Rust
 * Rounds' in `./rust-kept`, the interview week's in `./interview`). Home
 * keeps one draft of a week and each send replaces it whole
 * (paulgsc/server `rust_round_repo::draft`), so the phone never sends what it
 * holds alone: it reads home's draft, joins the two, and sends the join when
 * home lacks some of it, naming the draft it was joined over
 * (paulgsc/server#1653), so home refuses it if another stands by then.
 *
 * **WJ1 (promise): no phone's send drops an answer another phone's draft
 * holds.**
 * - _Claim:_ in `sendWeeks`, to a home that reads which draft a send names,
 *   every `PUT` that can replace home's draft of a week names the draft it
 *   was joined over, read whole in the same turn, and carries every ticket,
 *   point, question, card, hand-off, decided fork and opening take that draft
 *   holds, each with the take recorded last (every one, of the opening);
 *   where another send replaced that draft since, the phone joins again over
 *   the one that stands, in `OFFERS_PER_RUN` offers at most, and what is left
 *   waits, kept, for the next run; a phone whose answers another send dropped
 *   puts them back at its next run while the week is open; two phones with
 *   nothing new to say stop sending; and a take here that a send doesn't
 *   name, another phone's standing over it, goes home with that send, and is
 *   never deleted on this phone until it has (`owed`, voice-capture's
 *   `lib/bundle`).
 *   No page of a week, as it opens or while it is open, says an answer its
 *   send holds wasn't said.
 * - _Family:_ kind of week (Rust Rounds, interview) × which phone sends
 *   first, and whose send is the later by its own clock × what each holds of
 *   an item (only one side, both with one take newer, both at one moment, the
 *   same take) × what a send carries (answers by ticket and by point, reads,
 *   decisions, hand-offs, opening takes, an older one included) × home's
 *   answer to the read (a draft, none, closed, unreadable, refused, no
 *   answer) and to a send (kept, its draft whole, none, unreadable, or
 *   refused) × how often its draft moves within a run × whether home reads
 *   which draft a send names, or stopped since it said so × a
 *   week whose tickets grew since a send × a pick made since the last Send
 *   × what this phone remembers of home, or lost, and a store that
 *   can't keep the join × a send landing between a phone's read and its own
 *   × a page open as the join is kept, or not
 *   × a take owed home (let go with its Send, or not until the next opening)
 *   by what comes between (a Redo, a later Send, Delete all, a Send not kept).
 * - _Proof:_ `__tests__/week-sends.test.ts`, two phones on one home in
 *   memory, for both kinds; `@some-ui/rust-rounds`'
 *   `lib/week-play/__tests__/join.test.ts` for a week's own fields;
 *   voice-capture's `lib/__tests__/bundle.test.ts` "a take another phone's
 *   newer one stands over" for the takes owed;
 *   the two weeks' screen tests, "#4049", for what their pages say, and their
 *   runtime tests, "#4228", for a page open as the join is kept.
 * - _Tolerance:_ a send from a build before this, or one made while home
 *   hasn't said it serves this build (an older home, or an app just opened),
 *   names no draft, and a home put back to an older version since it said so
 *   doesn't read one. Such a send can drop what landed since its phone read
 *   home, and an older opening take home's record doesn't name; each is back
 *   once the phone that said it next runs, but not after the deadline; two
 *   phones each holding one can go on putting theirs back at a home put back
 *   so, until either asks it again whether it serves this build. A
 *   decision so dropped is not put back, since home holding another then
 *   reads as one made since. Takes are ordered by the clocks of the phones
 *   that made them. An owed take is forgotten where the phone can write
 *   neither the draft nor the take's mark, and one owed goes home with no
 *   send kept where the app dies between the two. A join over home's 16 KiB
 *   is refused, as one phone's own send that long is. An answer to Rust
 *   Rounds' opening, which its page reads from home's record as it opens,
 *   shows there once the page is reopened.
 *
 * **How home's draft is read whole.** The week's record tells every answer,
 * but of the opening only the take the week plays. So the phone first
 * offers its join over the record as one joined over no draft: a home that
 * holds one answers with it whole and writes nothing (`412`), and a home that
 * holds none keeps the send (`sendOver`). An older home is sent to as `sendUnnamed` says.
 *
 * What stands on home once the turn is over is kept beside the phone's own
 * sends (`add`), so the next Send here carries it too, and a closed week
 * finds the send home names (RR30). A record this phone can't read sends
 * nothing: the send waits for the next run rather than replace what it
 * can't see (C2811).
 */
import type { HomeCall } from "@some-ui/core-utils"
import { canonicalJson, isRecord, jsonOf } from "@some-ui/core-utils"
import { justAfter } from "@some-ui/voice-capture"

import type { LogReport } from "./leetype-log"
import { bucketOf } from "./leetype-log"
import { answerOrEnd } from "./shelf"

type Send = { readonly week: string; readonly at: string }

/** Home's draft of a week, as its record says it; `sent` null when it holds none. */
type Draft<S> = {
  readonly sent: S | null
  /** Home's clock is past the deadline: it takes no send. */
  readonly closed: boolean
}

/** What one kind of week says of its sends. */
export type WeekSends<S extends Send, D extends Draft<S>> = {
  /** The week's own route, which `/record` and `/sent` follow. */
  readonly path: (week: string) => string
  /** Home's draft from its record's body; null for one this phone can't read. */
  readonly draft: (week: string, body: string) => D | null
  /** A send as home's answer carries it; null for one this phone can't read. */
  readonly read: (sent: unknown) => S | null
  /** `mine` joined over home's `sent`, at `mine`'s moment; `held`, whether home had `mine` already. */
  readonly join: (draft: D, sent: S, mine: S, held: boolean) => S
  /** Every moment `sent` names besides its own: home refuses a send older than one. */
  readonly moments: (sent: S) => ReadonlyArray<string>
  /** Whether this phone remembers home holding `sent`. */
  readonly held: (sent: S) => boolean
  /** Remembers that home holds `sent`. */
  readonly hear: (sent: S) => void
  /** Keeps `sent`, which stands on home, after `mine`, the last this phone kept. */
  readonly add: (sent: S, mine: S) => void
  /** What of a send home's record tells: its opening's takes, only the one the week plays. */
  readonly told: (sent: S) => S
  /** Home's record of `sent`'s week, closed, lacks some of it (WL1, `./week-late`). */
  readonly late: (sent: S) => void
  /** Home's record of `sent`'s week couldn't be read. */
  readonly unread: (sent: S) => void
  /** Home takes a send that names the draft it was joined over (`OVER_EPOCH`). */
  readonly takesOver: boolean
}

/** The contract epoch from which home reads `over` (paulgsc/server#1656). */
export const OVER_EPOCH = 46

/**
 * How many times one run offers a week, at most: once to read home's draft
 * whole, once joined over it, and once more each time another phone's send
 * lands in between. What is left waits for the next run.
 */
export const OFFERS_PER_RUN = 5

/** This phone's send joined over a draft of home's. */
type Joined<S> = {
  /** It says something that draft doesn't. */
  readonly adds: boolean
  /** That draft, as this phone keeps it once it stands. */
  readonly stands: S
  /** What goes over it. */
  readonly next: S
}

/** Home's answer to one `PUT`. */
type Answered<S> =
  /** The draft that stands after it. */
  | { readonly kind: "stands"; readonly sent: S }
  /** Another draft stands than the one named: that one, or none. */
  | { readonly kind: "moved"; readonly sent: S | null }
  /** Home can't take this body: another at its moment, or one that breaks a rule. */
  | { readonly kind: "refused" }
  /** Counted in the report: no answer, or one this phone can't read. */
  | { readonly kind: "counted" }

const same = (a: unknown, b: unknown): boolean =>
  canonicalJson(a) === canonicalJson(b)

const later = (a: Send, b: Send): boolean => Date.parse(a.at) > Date.parse(b.at)

/**
 * What stood on home at the deadline, `draft`, has all `latest` says, or never
 * will. Home's send names no take recorded after it, so one that is newer is
 * missing there whether or not the record would tell of it.
 */
function settleClosed<S extends Send, D extends Draft<S>>(
  latest: S,
  draft: D,
  as: WeekSends<S, D>
): void {
  const { sent } = draft
  const mine = as.told(latest)
  const hasAll =
    sent !== null &&
    as
      .moments(latest)
      .every((moment) => Date.parse(moment) <= Date.parse(sent.at)) &&
    // By what they say: two phones can send at one moment.
    same(
      as.join(draft, sent, mine, false),
      as.join(draft, sent, { ...sent, at: mine.at }, false)
    )
  if (hasAll) as.hear(latest)
  else as.late(latest)
}

/** How many weeks one run settles, at most: each is a read of home. */
const SETTLES_PER_RUN = 4

/**
 * Asks home's record of the week of each of `settling` (`./week-late`'s
 * `toSettle`) whether it has all that send says, once everything a run sends
 * has gone: nothing on its way home waits for a week that is over. What can't
 * be read of one is no failure of the run.
 */
export async function settleWeeks<S extends Send, D extends Draft<S>>(
  settling: ReadonlyArray<S>,
  as: WeekSends<S, D>,
  send: HomeCall,
  report: LogReport
): Promise<void> {
  for (const latest of settling.slice(0, SETTLES_PER_RUN)) {
    if (report.forgotten || report.unreachable) return
    const read = await answerOrEnd(
      send,
      report,
      "GET",
      `${as.path(latest.week)}/record`
    )
    if (read === null) return
    const draft = read.status === 200 ? as.draft(latest.week, read.body) : null
    if (draft === null) as.unread(latest)
    // Open by home's clock: this phone's is ahead.
    else if (draft.closed) settleClosed(latest, draft, as)
  }
}

/**
 * Takes each of `going`, this phone's latest send of each open week, home
 * (the module's rules), into `report`. Every one is looked at, held or not:
 * another phone's send may have replaced it since.
 */
export async function sendWeeks<S extends Send, D extends Draft<S>>(
  going: ReadonlyArray<S>,
  as: WeekSends<S, D>,
  send: HomeCall,
  report: LogReport
): Promise<void> {
  /** Home holds `stands`, which has all `mine` says. */
  const settle = (stands: S, mine: S): void => {
    report.held += 1
    if (!as.held(mine)) as.hear(mine)
    // By its body: two phones can send at one moment.
    if (same(stands, mine)) return
    as.add(stands, mine)
    as.hear(stands)
  }

  /** One `PUT` of `body`, naming the draft it was joined `over` where home reads one. */
  const put = async (
    body: S,
    over?: { readonly sent: S | null }
  ): Promise<Answered<S>> => {
    const query =
      over === undefined
        ? ""
        : `?over=${encodeURIComponent(over.sent?.at ?? "none")}`
    const answer = await answerOrEnd(
      send,
      report,
      "PUT",
      `${as.path(body.week)}/sent${query}`,
      canonicalJson(body)
    )
    if (answer === null) return { kind: "counted" }
    const said = jsonOf(answer.body)
    if (over !== undefined && answer.status === 412) {
      if (isRecord(said) && said.sent === null) {
        return { kind: "moved", sent: null }
      }
      const moved = isRecord(said) ? as.read(said.sent) : null
      if (moved !== null) return { kind: "moved", sent: moved }
      report.differs += 1
      return { kind: "counted" }
    }
    const bucket = bucketOf(answer.status)
    if (bucket === "refused") return { kind: "refused" }
    if (bucket === "other") {
      report.other += 1
      return { kind: "counted" }
    }
    const stands = isRecord(said) ? as.read(said.sent) : null
    if (stands !== null) return { kind: "stands", sent: stands }
    report.differs += 1
    return { kind: "counted" }
  }

  /** `next` was home's answer to `put`: it stands, or the next run looks again. */
  const finish = (answer: Answered<S>, next: S, latest: S): void => {
    if (answer.kind === "refused") report.refused += 1
    else if (answer.kind === "stands" && same(answer.sent, next)) {
      settle(next, latest)
    } else if (answer.kind !== "counted") report.differs += 1
  }

  /** `body` no earlier than any take it names, which home refuses for good. */
  const dated = (body: S): S => {
    const ahead = as
      .moments(body)
      .filter((moment) => Date.parse(moment) > Date.parse(body.at))
    return ahead.length === 0 ? body : { ...body, at: ahead.reduce(justAfter) }
  }

  /**
   * To a home that reads `over`. The first offer is joined over what the
   * record tells and names no draft, so a home that holds one brings it whole
   * and writes nothing; one that adds nothing to the record is offered as the
   * draft itself. Each offer after it names the draft it was joined over. A home put back to a version that doesn't read `over` then keeps
   * the join over its record, as `sendUnnamed`'s does.
   */
  const sendOver = async (
    mine: S,
    record: S | null,
    joinOver: (sent: S) => Joined<S>,
    latest: S
  ): Promise<void> => {
    let over: S | null = null
    const first = record === null ? null : joinOver(record)
    let next = first?.adds === false ? first.stands : dated(first?.next ?? mine)
    for (let offers = 0; offers < OFFERS_PER_RUN; offers += 1) {
      const answer = await put(next, { sent: over })
      // Home's own draft as its record tells it, which a home put back to an
      // older version refuses where the record leaves something out: it has
      // all `mine` says either way.
      if (answer.kind === "refused" && next === first?.stands) {
        settle(next, latest)
        return
      }
      if (answer.kind !== "moved") {
        finish(answer, next, latest)
        return
      }
      over = answer.sent
      if (over === null) {
        next = dated(mine)
        continue
      }
      const joined = joinOver(over)
      if (!joined.adds) {
        settle(joined.stands, latest)
        return
      }
      next = dated(joined.next)
    }
    report.differs += 1
  }

  /**
   * To a home from before `over`. Home answers a send no later than its draft
   * with that draft whole, and writes nothing (`superseded`), so `mine` is
   * offered as it is where home's draft is the later one. A send later than
   * home's would replace it, so that one is joined over the record.
   */
  const sendUnnamed = async (
    mine: S,
    record: S | null,
    joinOver: (sent: S) => Joined<S>,
    latest: S
  ): Promise<void> => {
    let next = mine
    if (record !== null) {
      let stands = record
      if (!later(mine, record)) {
        const answer = await put(mine)
        if (answer.kind === "counted") return
        if (answer.kind === "stands") stands = answer.sent
      }
      const joined = joinOver(stands)
      if (!joined.adds) {
        settle(joined.stands, latest)
        return
      }
      next = joined.next
    }
    next = dated(next)
    finish(await put(next), next, latest)
  }

  for (const latest of going) {
    const read = await answerOrEnd(
      send,
      report,
      "GET",
      `${as.path(latest.week)}/record`
    )
    if (read === null) return
    if (read.status !== 200) {
      report.other += 1
      continue
    }
    const draft = as.draft(latest.week, read.body)
    if (draft === null) {
      report.differs += 1
      continue
    }
    if (draft.closed) {
      // Also one the phone's clock, or a week whose file it lost, had open.
      if (!as.held(latest)) settleClosed(latest, draft, as)
      continue
    }
    // Whether home had the send as it was made: never asked of `fitted`.
    const held = as.held(latest)
    if (draft.sent?.at === latest.at && held) {
      report.held += 1
      continue
    }
    // As the week is now: a ticket added since the send is passed over in it,
    // which home asks of every send (C2565).
    const fitted = as.join(draft, latest, latest, held)
    // At its own moment while it is joined: what this phone knows of its
    // decisions is read by it.
    const mine = same(fitted, latest) ? latest : fitted
    const joinOver = (sent: S): Joined<S> => {
      const joined = as.join(draft, sent, mine, held)
      // Home's own, in the join's order, at the same moment.
      const theirs = as.join(draft, sent, { ...sent, at: mine.at }, held)
      return {
        adds: !same(joined, theirs),
        stands: { ...joined, at: sent.at },
        // Home's draft adds nothing to a later send: it goes as it was made.
        next:
          same(joined, mine) && later(mine, sent)
            ? mine
            : { ...joined, at: justAfter(sent.at, mine.at) },
      }
    }
    await (as.takesOver ? sendOver : sendUnnamed)(
      mine,
      draft.sent,
      joinOver,
      latest
    )
    if (report.forgotten || report.unreachable) return
  }
}
