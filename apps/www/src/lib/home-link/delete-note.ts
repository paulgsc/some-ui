/**
 * My data's delete of a record home keeps (MY-DATA MD3, #2477; paulgsc/server
 * `DELETE /voice-notes/:id`, `voice_repo::delete`): on "Delete for good" in
 * My data's sheet, one run of the link's `send`, the run a tap starts (LA8),
 * with one `DELETE` per note the sheet named, in order. It sends nothing of
 * the phone's but each note's id, and never retries: a note home didn't
 * answer for is left for the person's next tap. What home's answers mean is
 * `lib/my-data/deleting`'s, its one reader; this hands them back as they
 * came.
 *
 * A request that fails on the way ends the run there: the notes answered
 * before it keep their answers, and those after it were not sent. `settle`
 * hears the answers inside the run, before the link frees, so the phone
 * lets its own copies go before any drain run could send one again; and
 * `heard` hears each as it comes, so an app closed part way keeps what home
 * had answered.
 *
 * It also sends My data's let-go of an episode of a feed (`FEEDS`; ST38,
 * #2661; FEED4; paulgsc/server `DELETE /feeds/:feed/videos/:key/video` and
 * `/rest`): on "Delete for good" in My data's videos sheet, one run of the
 * link's `send` with one `DELETE` of that step. Home answers with the step's
 * receipt, kept for good; a step already done answers with the same receipt.
 *
 * LA19 (docs/learner-data-authority.md): the one sender of a `DELETE` to
 * home, imported by `lib/my-data` alone and called by its delete runtimes
 * alone (the egress test's "LA19 (MD5)" checks).
 */
import type { HomeAnswer } from "@some-ui/core-utils"

import type { Feed } from "@/lib/call-videos/model"

import { homeLink, pairing } from "./index"
import type { Run } from "./model"
import { answered } from "./while-busy"

/** The delete of note `id`, as home takes it. */
export function deletePath(id: string): string {
  return `/voice-notes/${encodeURIComponent(id)}`
}

/** One note's answer, or null when the run ended before it was sent. */
type NoteAnswer = {
  readonly id: string
  readonly answer: HomeAnswer | null
}

/** What came of the run, or why there was none. */
export type DeleteAsked =
  | {
      readonly kind: "answered"
      /** One per note asked, in order. */
      readonly answers: ReadonlyArray<NoteAnswer>
    }
  /** Not paired: nothing was sent. */
  | { readonly kind: "unpaired" }
  /** The link was busy with another run, or stopped: nothing was answered. */
  | { readonly kind: "busy" }
  /** No answer at all. */
  | { readonly kind: "unreachable" }

/**
 * Asks home once to delete each of `ids` for good, and hands what came of
 * it to `settle`, once; never rejects.
 */
export async function deleteNotes(
  ids: ReadonlyArray<string>,
  settle: (asked: DeleteAsked) => Promise<void>,
  /**
   * Told each note's answer as it comes, before the next is asked, and the
   * pairing it was asked under: the phone can be paired anew since (DHG1).
   */
  heard: (id: string, answer: HomeAnswer, under: string | null) => void
): Promise<DeleteAsked> {
  let said: DeleteAsked | null = null
  const say = async (asked: DeleteAsked): Promise<DeleteAsked> => {
    if (said !== null) return said
    said = asked
    await settle(asked)
    return asked
  }
  const run = (): Promise<Run<DeleteAsked>> =>
    homeLink().send(async (send) => {
      const answers: Array<NoteAnswer> = []
      for (const id of ids) {
        try {
          const now = pairing()
          const answer = await send("DELETE", deletePath(id))
          heard(id, answer, now.kind === "paired" ? now.id : null)
          answers.push({ id, answer })
        } catch (error) {
          if (answers.length === 0) throw error
          break
        }
      }
      const held = new Map(answers.map(({ id, answer }) => [id, answer]))
      return say({
        kind: "answered",
        answers: ids.map((id) => ({ id, answer: held.get(id) ?? null })),
      })
    })
  // Said once: a run that answered has said it already.
  return say(await answered(run, (value) => value))
}

/** A step of letting an episode go: its video, then the rest. */
export type CallStep = "video" | "rest"

/** The let-go of an episode's step, as home takes it. */
function callStepPath(feed: Feed, key: string, step: CallStep): string {
  return `/feeds/${feed}/videos/${encodeURIComponent(key)}/${step}`
}

/** Home's answer to an episode's step, or why there is none (as a note's). */
export type CallStepAsked =
  | { readonly kind: "answered"; readonly answer: HomeAnswer }
  | Exclude<DeleteAsked, { readonly kind: "answered" }>

/** Asks home once to let `step` of `feed`'s episode `key` go; never rejects. */
export async function deleteCallStep(
  feed: Feed,
  key: string,
  step: CallStep
): Promise<CallStepAsked> {
  return answered(
    () =>
      homeLink().send((send) => send("DELETE", callStepPath(feed, key, step))),
    (answer): CallStepAsked => ({ kind: "answered", answer })
  )
}
