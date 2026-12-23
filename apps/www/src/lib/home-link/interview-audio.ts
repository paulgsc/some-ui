/**
 * When the interview week's takes may leave this phone (#3997, C2812).
 *
 * Home once holding a take is not enough here. As a week becomes final home
 * lets go of the recordings between each question's first take and its
 * latest (C560; paulgsc/server `voice_repo::interview::let_go_retakes`), once
 * and never again, so a copy let go here on home's first word could be the
 * last one.
 *
 * **IA1 (promise): a take of the interview week leaves this phone only while
 * home keeps its recording for good.**
 * - _Claim:_ a read's audio leaves once home holds it (`mayLeave`, LG1),
 *   since home lets no read go; a question's take's leaves only once
 *   `letGoQuestions` marked it, after home's record says its week is closed
 *   and home's list of recordings, asked after that, names the take with its
 *   recording still there. A removal cut short after that mark is finished by
 *   `mayLeave`. Any other stays on this phone, and plays from it (C565), home
 *   refusing it later included (IA2, `./went-at-close`).
 * - _Family:_ a take (a read's; a question's first, middle, latest) × the
 *   week (open, closed on this phone's clock alone, closed at home) × home's
 *   answer (holds the recording, let it go, doesn't name the take, unreadable,
 *   refused, none) × a take home doesn't hold yet under this pairing, named
 *   by home or not, one still waiting for its Send × the list naming only its
 *   newest and the one asked for × a week settled before × a mark this phone
 *   couldn't keep, a removal cut short after it, and a mark of deletion an
 *   older build left (#4229).
 * - _Proof:_ `__tests__/interview-audio.test.ts`.
 * - _Tolerance:_ the owner's own delete for good is LA19's; and home put back
 *   from a backup older than the take, or than its week's close, holds what
 *   that backup held and may let a take go anew. A
 *   delete of the owner's cut short before the audio went leaves that audio
 *   here, since its mark can't be told from #4229's. And a week with a take
 *   home refused for good is asked about at each run.
 */
import type { HomeCall, KeyedStorage } from "@some-ui/core-utils"
import { readAs } from "@some-ui/core-utils"
import { z } from "zod"

import { weekPath } from "@/lib/interview-week/home"
import { cardOf, isClosed } from "@/lib/interview-week/spec"
import type { InterviewsHeld } from "@/lib/interview-week/store"
import { settledWeeks } from "@/lib/interview-week/store"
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

/** A take's week and item, as its line names them: `<week>:<item>`. */
const placeOf = (line: string): { week: string; item: string } => {
  const at = line.indexOf(":")
  return { week: line.slice(0, at), item: line.slice(at + 1) }
}

const isRead = ({ line }: Pick<Take, "line">): boolean =>
  cardOf(placeOf(line).item) !== null

/**
 * Whether a removal `letGoQuestions` started was cut short: the take is
 * marked as gone, and its audio may still be here. Never one marked deleted,
 * a mark home's own let-go could once leave on the last copy (#4229).
 */
const cutShort = ({ onHome, deletedAt }: Take): boolean =>
  onHome === true && deletedAt === undefined

/**
 * Of the takes home `holds`, those whose audio may leave at once: the reads,
 * since home never lets one go by itself, and those `cutShort`.
 */
export const mayLeave = (
  takes: ReadonlyArray<Take>,
  holds: ReadonlySet<string>
): ReadonlySet<string> =>
  new Set(
    takes
      .filter((take) => holds.has(take.id) && (isRead(take) || cutShort(take)))
      .map(({ id }) => id)
  )

export type QuestionAudio = {
  /** The desk's takes sent, and its let-go (LG1). */
  readonly desk: {
    readonly kept: () => ReadonlyArray<Take>
    readonly letGo: (homeHolds: ReadonlySet<string>) => Promise<void>
  }
  /** What home holds, under this pairing (HP1). */
  readonly holds: ReadonlySet<string>
  readonly weeks: InterviewsHeld
  readonly storage: KeyedStorage | null
  /** Milliseconds since the epoch. */
  readonly now: number
}

/** Whether home says week `week` is closed; false for any answer that doesn't. */
async function closedAtHome(send: HomeCall, week: string): Promise<boolean> {
  const answer = await send("GET", `${weekPath(week)}/record`)
  return (
    answer.status === 200 && readAs(RecordSchema, answer.body)?.closed === true
  )
}

/**
 * Lets go of the audio of question takes in weeks home has closed, each once
 * home names its recording as still there (IA1). A week whose takes here home
 * has all answered for is never asked about again, whatever stayed.
 */
export async function letGoQuestions(
  { desk, holds, weeks, storage, now }: QuestionAudio,
  send: HomeCall
): Promise<void> {
  const settled = settledWeeks(storage)
  const done = new Set(settled.read())
  const at = new Date(now).toISOString()
  const closed = new Set(
    weeks.weeks
      .filter(({ week }) => !done.has(week.id) && isClosed(week, at))
      .map(({ week }) => week.id)
  )
  const here = desk
    .kept()
    .filter((take) => take.onHome !== true && !isRead(take))
    .map((take) => ({ id: take.id, week: placeOf(take.line).week }))
    .filter(({ week }) => closed.has(week))
  const asking: Array<string> = []
  for (const week of new Set(here.map((take) => take.week))) {
    if (await closedAtHome(send, week)) asking.push(week)
  }
  const mine = here.filter(({ week }) => asking.includes(week))
  // Home's word on each take: whether its recording is still there.
  const said = new Map<string, boolean>()
  const unsaid = (): string | undefined =>
    mine.find(({ id }) => holds.has(id) && !said.has(id))?.id
  for (let lists = 0; lists < LISTS_PER_RUN; lists += 1) {
    const next = unsaid()
    if (next === undefined) break
    const answer = await send("GET", keptPath("interview", next))
    const list = answer.status === 200 ? readAs(ListSchema, answer.body) : null
    if (list === null) break
    for (const note of list.notes) {
      said.set(note.id, note.recordingLetGoAt === null && note.playsBack)
    }
    // Home doesn't name it, so nothing says its recording is there.
    if (!said.has(next)) said.set(next, false)
  }
  const there = new Set(
    mine
      .filter(({ id }) => holds.has(id) && said.get(id) === true)
      .map(({ id }) => id)
  )
  if (there.size > 0) await desk.letGo(there)
  // Still listed as here after its let-go: the mark wasn't kept.
  const left = new Set(
    desk
      .kept()
      .filter((take) => take.onHome !== true && there.has(take.id))
      .map(({ id }) => id)
  )
  for (const week of asking) {
    const all = mine.filter((take) => take.week === week)
    if (all.every(({ id }) => holds.has(id) && said.has(id) && !left.has(id)))
      settled.add(week)
  }
}
