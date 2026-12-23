/**
 * How a week's send goes home, whatever kind of week it is (#4049; Rust
 * Rounds' in `./rust-kept`, the interview week's in `./interview`). Home
 * keeps one draft of a week and each send replaces it whole
 * (paulgsc/server `rust_round_repo::draft`), so the phone never sends what it
 * holds alone: it reads home's draft from the week's record, joins the two,
 * and sends the join when home lacks some of it.
 *
 * **WJ1 (promise): no phone's send drops an answer another phone's draft
 * holds.**
 * - _Claim:_ in `sendWeeks`, every `PUT` that can replace home's draft
 *   of a week follows a read of that week's record in the same turn and
 *   carries every ticket, point,
 *   question, card, hand-off and decided fork home's draft held then, each
 *   with the take recorded last; a phone whose answers another send dropped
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
 *   answer) and to the phone's own send (its draft whole, or refused) × a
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
 * - _Tolerance:_ what a send drops because it landed between this phone's
 *   read and its own, or because its phone runs a build from before this, or
 *   because home's record names only one opening take a question, is back once
 *   the phone that said it next runs; after the deadline it is not. A
 *   decision so dropped is not put back, since home holding another then
 *   reads as one made since. Takes are ordered by the clocks of the phones
 *   that made them. An owed take is forgotten where the phone can write neither the draft nor
 *   the take's mark, and one owed goes home with no send kept where the app
 *   dies between the two. A join over home's 16 KiB is refused, as one phone's own
 *   send that long is. An answer to Rust Rounds' opening, which its page
 *   reads from home's record as it opens, shows there once the page is reopened.
 *
 * paulgsc/server#1653 closes the first and the third: a send will name the
 * draft it was joined over.
 *
 * **How home's draft is read whole.** The week's record tells every answer,
 * but of the opening only the take the week plays. Home answers a send no
 * later than its draft with that draft whole, and writes nothing
 * (`superseded`, or `unchanged` for the draft itself; `put_draft`), so where
 * home's draft is the later one the phone offers its own send as it is and
 * joins over what home answers. A send later than home's would replace it, so
 * that one is joined over the record.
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
}

const same = (a: unknown, b: unknown): boolean =>
  canonicalJson(a) === canonicalJson(b)

const later = (a: Send, b: Send): boolean => Date.parse(a.at) > Date.parse(b.at)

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

  /**
   * One `PUT` of `body`: the draft that stands after it, as home says; null
   * once counted in `report` (refused, unreadable, or no answer). `over`, the
   * draft as the record tells it, stands where home refuses `body` itself:
   * another body at its moment (`409`), or one it can't take (`422`), which
   * a join over the record may cure.
   */
  const put = async (path: string, body: S, over?: S): Promise<S | null> => {
    const text = canonicalJson(body)
    const answer = await answerOrEnd(send, report, "PUT", `${path}/sent`, text)
    if (answer === null) return null
    const refused = answer.status === 409 || answer.status === 422
    if (refused && over !== undefined) return over
    const bucket = bucketOf(answer.status)
    if (bucket !== "held") {
      report[bucket] += 1
      return null
    }
    const said = jsonOf(answer.body)
    const stands = isRecord(said) ? as.read(said.sent) : null
    if (stands === null) report.differs += 1
    return stands
  }

  for (const latest of going) {
    const path = as.path(latest.week)
    const read = await answerOrEnd(send, report, "GET", `${path}/record`)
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
    // The phone's clock, or a week whose file it lost, had it open.
    if (draft.closed) continue
    // Whether home had the send as it was made: never asked of `fitted`.
    const held = as.held(latest)
    // As the week is now: a ticket added since the send is passed over in it,
    // which home asks of every send (C2565).
    const fitted = as.join(draft, latest, latest, held)
    const mine = same(fitted, latest) ? latest : fitted
    let next = mine
    if (draft.sent !== null) {
      let { sent } = draft
      if (sent.at === latest.at && held) {
        report.held += 1
        continue
      }
      if (!later(mine, sent)) {
        const whole = await put(path, mine, sent)
        if (report.forgotten || report.unreachable) return
        if (whole === null) continue
        sent = whole
      }
      const joined = as.join(draft, sent, mine, held)
      // Home's own, in the join's order, at the same moment.
      const theirs = as.join(draft, sent, { ...sent, at: mine.at }, held)
      if (same(joined, theirs)) {
        settle({ ...joined, at: sent.at }, latest)
        continue
      }
      // Home's draft adds nothing to a later send: it goes as it was made.
      next =
        same(joined, mine) && later(mine, sent)
          ? mine
          : { ...joined, at: justAfter(sent.at, mine.at) }
    }
    // A take from a phone whose clock was ahead can be later than the send
    // that carries it, which home would refuse at every run.
    const { at } = next
    const ahead = as
      .moments(next)
      .filter((moment) => Date.parse(moment) > Date.parse(at))
    if (ahead.length > 0) next = { ...next, at: ahead.reduce(justAfter) }
    const stands = await put(path, next)
    if (report.forgotten || report.unreachable) return
    if (stands === null) continue
    // Another body is a later send that landed since the read: the next run
    // reads it and joins again.
    if (same(stands, next)) settle(next, latest)
    else report.differs += 1
  }
}
