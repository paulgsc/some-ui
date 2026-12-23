/**
 * When the takes of the weeks, Rust Rounds' and the interview's, may leave
 * this phone (#3997, C2812): run in each week's lane after its sends, whether
 * home took or refused them (`./rust-kept`, `./interview`).
 *
 * That home once held a take is not enough. As an interview week becomes
 * final home lets go of the recordings between each question's first take and
 * its latest (C560; paulgsc/server `voice_repo::interview::let_go_retakes`),
 * once and never again; and a home put back from an older backup may have
 * lost one. A copy let go here on home's earlier word could be the last.
 *
 * **IA1 (promise): a week's take leaves this phone only while home keeps its
 * recording for good.**
 * - _Claim:_ in `letGoWeek`, a take's audio leaves only once home, asked in
 *   the same run, lists the take with its recording still there, home having
 *   taken it with the bytes this phone sent (LG1); and an interview
 *   question's only once home's record, read before that list, says its week
 *   is closed. Any other stays on this phone, and plays from it (C565), home
 *   refusing it later included (IA2, `./went-at-close`).
 * - _Family:_ the week's kind × a take (a read's; a question's first, middle,
 *   latest; a ticket's) × the week (open, closed on this phone's clock alone,
 *   closed at home) × home's answer (the recording there, let go, the take
 *   not named, unreadable, refused, none) × a take home doesn't hold yet
 *   under this pairing, one still waiting for its Send × the list naming only
 *   its newest and the one asked for × a mark this phone couldn't keep, a
 *   removal cut short after it (which no start finishes, whatever became of
 *   the list: `lib/takes-desk`'s `letGo`), a mark of deletion an older build
 *   left (#4229), a shelf this phone can't read or write, and a record of the
 *   lane home refuses at every run.
 * - _Proof:_ `__tests__/week-audio.test.ts` (each answer), and
 *   `__tests__/week-audio-run.test.ts` (each lane's run, over the phone's own
 *   desks); `lib/takes-desk/__tests__/audio-leaves.test.ts` (a removal cut
 *   short, at the next start).
 * - _Tolerance:_ the owner's own delete for good is LA19's; one cut short
 *   is finished at the next start (SWP1), but one an older build cut short,
 *   which noted nothing, leaves its audio here, since its mark can't be told
 *   from #4229's, which stays too. A question's take whose week this
 *   phone doesn't hold stays. One whose removal was cut short, and which
 *   home has lost since, stays and plays, though its row can say it isn't on
 *   this phone. One home let go of stays here under any home paired with
 *   after. And home put back from a backup after a take left holds only what
 *   that backup held.
 */
import type { HomeCall, KeyedStorage } from "@some-ui/core-utils"
import { readAs } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import { z } from "zod"

import { weekPath } from "@/lib/interview-week/home"
import { cardOf, isClosed } from "@/lib/interview-week/spec"
import type { InterviewsHeld } from "@/lib/interview-week/store"
import { wentAtHome } from "@/lib/interview-week/store"
import type { Take } from "@/lib/takes-desk"

import { keptPath } from "./kept-read"

/** How many times one run asks home for its list, at most. */
const LISTS_PER_RUN = 4

const RecordSchema = z.object({ closed: z.boolean() })

/**
 * Of each recording home lists, whether it is still there. Both fields have
 * to be said: a home too old to say them lets nothing go here.
 */
const ListSchema = z.object({
  notes: z.array(
    z.object({
      id: z.string(),
      playsBack: z.boolean(),
      recordingLetGoAt: z.string().nullable(),
    })
  ),
})

/** This phone's shelf failed: its audio stays, tried again at the next run. */
function reported(error: unknown): void {
  reportFailure({
    port: "a week's takes (audio home has)",
    error: {
      ...toIntentError(error),
      summary:
        "A week's recordings home has couldn't be let go of on this phone, so they stay.",
    },
  })
}

/** The takes whose audio is here, when the shelf can't be read: none known. */
function unread(error: unknown): ReadonlyArray<string> {
  reported(error)
  return []
}

/** What home says of a take: its recording is there, or it let it go. */
type Said = "there" | "went" | "unnamed"

export type WeekAudio = {
  /** The kind of note home keeps these takes as. */
  readonly of: "interview" | "rust-round"
  /** The desk's takes sent, whose audio is here, and its let-go (LG1). */
  readonly desk: {
    readonly kept: () => ReadonlyArray<Take>
    readonly stored: () => Promise<ReadonlyArray<string>>
    readonly letGo: (homeHolds: ReadonlySet<string>) => Promise<void>
  }
  /** What home holds, under this pairing (HP1). */
  readonly holds: ReadonlySet<string>
  /**
   * The interview week whose close at home a take waits for: null for none,
   * and `"open"` while this phone's clock has it open.
   */
  readonly waitsFor: (take: Take) => string | null
  readonly storage: KeyedStorage | null
  /** Takes home didn't name, never asked about again in this launch. */
  readonly passed: Set<string>
}

/** `waitsFor` a week still open here: not asked about. */
const OPEN = "open"

/** The week an interview take waits for: a question's, once closed here. */
export const questionWaits =
  (held: InterviewsHeld, now: number) =>
  ({ line }: Pick<Take, "line">): string | null => {
    const at = line.indexOf(":")
    if (cardOf(line.slice(at + 1)) !== null) return null
    const id = line.slice(0, at)
    const week = held.weeks.find((each) => each.week.id === id)?.week
    return week !== undefined && isClosed(week, new Date(now).toISOString())
      ? id
      : OPEN
  }

/** Whether home says week `week` is closed; false for any answer that doesn't. */
async function closedAtHome(send: HomeCall, week: string): Promise<boolean> {
  const answer = await send("GET", `${weekPath(week)}/record`)
  return (
    answer.status === 200 && readAs(RecordSchema, answer.body)?.closed === true
  )
}

/** Home's word on each of `ids`, as far as its lists went in this run. */
async function askListed(
  send: HomeCall,
  of: WeekAudio["of"],
  ids: ReadonlyArray<string>
): Promise<ReadonlyMap<string, Said>> {
  const said = new Map<string, Said>()
  for (let lists = 0; lists < LISTS_PER_RUN; lists += 1) {
    const next = ids.find((id) => !said.has(id))
    if (next === undefined) break
    const answer = await send("GET", keptPath(of, next))
    const list = answer.status === 200 ? readAs(ListSchema, answer.body) : null
    if (list === null) break
    for (const note of list.notes) {
      if (note.recordingLetGoAt !== null) said.set(note.id, "went")
      else if (note.playsBack) said.set(note.id, "there")
    }
    // Nothing says its recording is there.
    if (!said.has(next)) said.set(next, "unnamed")
  }
  return said
}

/**
 * Lets go of the audio of each take home, asked now, says it keeps (IA1).
 * One home let go of is remembered, and never asked about again.
 */
export async function letGoWeek(
  week: WeekAudio,
  send: HomeCall
): Promise<void> {
  const { of, desk, holds, waitsFor, storage, passed } = week
  const went = wentAtHome(storage)
  const known = new Set(went.read())
  const open = desk
    .kept()
    .filter(
      ({ id, deletedAt }) =>
        deletedAt === undefined &&
        holds.has(id) &&
        !known.has(id) &&
        !passed.has(id)
    )
  if (open.length === 0) return
  // A shelf this phone can't read lets nothing go, and fails no run.
  const stored = new Set(await desk.stored().catch(unread))
  const leaving: Array<string> = []
  const closed = new Map<string, boolean>()
  for (const take of open) {
    if (!stored.has(take.id)) continue
    const waits = waitsFor(take)
    if (waits === OPEN) continue
    if (waits !== null) {
      if (!closed.has(waits)) {
        closed.set(waits, await closedAtHome(send, waits))
      }
      if (closed.get(waits) !== true) continue
    }
    leaving.push(take.id)
  }
  const said = await askListed(send, of, leaving)
  for (const id of leaving) if (said.get(id) === "unnamed") passed.add(id)
  went.add(leaving.filter((id) => said.get(id) === "went"))
  const there = new Set(leaving.filter((id) => said.get(id) === "there"))
  // One not removed is tried again at the next run.
  if (there.size > 0) await desk.letGo(there).catch(reported)
}
