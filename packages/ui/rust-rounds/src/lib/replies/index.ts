/**
 * The routine's replies to what the owner said on the week's readings (RR40,
 * paulgsc/some-ui#4156; C2755, C2757, C2758): the ask that brings one, and
 * the replies this phone keeps, so one reads away from home.
 *
 * - **Every thought is asked about, once** (`replyAsk`). The ask is made of
 *   its take's line alone: its stamp is the moment it was said, so making it
 *   again makes the same ask. It is made once the take is let go to go home,
 *   and for any this phone kept before it asked for replies.
 * - **Due the next morning,** at the hour a focus folded in "tomorrow" is
 *   (`lib/focus`), so one run answers a day's.
 * - **Home's, read as the week opens** (`weekReplies`), as the app comes back
 *   in view and as a reading opens, while a thought asked about has no answer
 *   here. This phone keeps the open week's and the week before's, since
 *   Sunday's thoughts are answered on Monday: home holds every one.
 */
import { nextMorning } from "@rust-rounds/lib/focus"
import { REPLIES_KEY } from "@rust-rounds/lib/play/keys"
import { takeOf } from "@rust-rounds/lib/week-play/take-of"
import type { KeyedStorage, RustAskBody } from "@some-ui/core-utils"
import {
  askStamp,
  assertNever,
  createListeners,
  openKept,
  readJson,
  writeKept,
} from "@some-ui/core-utils"
import { z } from "zod"

/** The ask for a reply to the reflection said on `line`; null for a line that is none. */
export function replyAsk(line: string): RustAskBody | null {
  const of = takeOf(line)
  return of?.kind === "reading"
    ? {
        stamp: askStamp("rust", new Date(of.at)),
        ask: "reading",
        due: nextMorning(of.at),
        ref: line,
      }
    : null
}

/**
 * What came of one reflection, as home says it (`GET /rust-weeks/:id/replies`,
 * contract epoch 45): `refused` where home couldn't make it out, so no
 * reply comes.
 */
const ReplySchema = z.discriminatedUnion("outcome", [
  z.object({
    ref: z.string(),
    at: z.string(),
    outcome: z.literal("replied"),
    /** A paragraph each. */
    reply: z.array(z.string()).min(1),
  }),
  z.object({
    ref: z.string(),
    at: z.string(),
    outcome: z.literal("refused"),
  }),
])
export type Reply = z.infer<typeof ReplySchema>

const WeekRepliesSchema = z.object({
  week: z.string(),
  replies: z.array(ReplySchema),
})
type Kept = ReadonlyArray<z.infer<typeof WeekRepliesSchema>>

/** What asking home for a week's replies came to; asking never rejects. */
export type RepliesAnswer =
  | { readonly kind: "read"; readonly body: unknown }
  /** No home in reach, or an answer that isn't one. */
  | { readonly kind: "missed" }

export type AskReplies = (week: string) => Promise<RepliesAnswer>

const readKept = readJson((value) => {
  const parsed = z.array(WeekRepliesSchema).safeParse(value)
  return parsed.success ? parsed.data : null
})

type RepliesState = {
  /** What came of each reflection answered, by its line. */
  readonly replies: ReadonlyMap<string, Reply>
  readonly asking: boolean
}

type RepliesEvent =
  /** Asks home for each week with a line in `asked` that has no answer here. */
  | { readonly type: "ask"; readonly asked: ReadonlyArray<string> }
  /** Home's answer for one week. */
  | { readonly type: "read"; readonly replies: ReadonlyArray<Reply> }
  /** Every week asked about was. */
  | { readonly type: "done" }

/** The pure step, and the weeks to ask about: one ask at a time, and none while nothing waits. */
function stepReplies(
  state: RepliesState,
  event: RepliesEvent
): { readonly state: RepliesState; readonly ask: ReadonlyArray<string> } {
  switch (event.type) {
    case "ask": {
      const weeks = new Set(
        event.asked
          .filter((line) => !state.replies.has(line))
          .flatMap((line) => takeOf(line)?.week ?? [])
      )
      return state.asking || weeks.size === 0
        ? { state, ask: [] }
        : { state: { ...state, asking: true }, ask: [...weeks] }
    }
    case "read": {
      return event.replies.length === 0
        ? { state, ask: [] }
        : {
            state: {
              ...state,
              replies: new Map([
                ...state.replies,
                ...event.replies.map((reply) => [reply.ref, reply] as const),
              ]),
            },
            ask: [],
          }
    }
    case "done": {
      return { state: { ...state, asking: false }, ask: [] }
    }
    default: {
      return assertNever(event)
    }
  }
}

export type WeekReplies = {
  /** What came of each reflection answered, by its line; the same map while unchanged. */
  readonly getSnapshot: () => ReadonlyMap<string, Reply>
  readonly subscribe: (listener: () => void) => () => void
  /** Asks home for each week with a line in `asked` that has no answer here. */
  readonly ask: (asked: ReadonlyArray<string>) => void
}

/** The replies of `weeks`, over the phone's storage and `ask`; any other week's leave this phone. */
export function weekReplies(
  weeks: ReadonlyArray<string>,
  storage: KeyedStorage | null,
  ask: AskReplies
): WeekReplies {
  let kept = openKept<Kept>(storage, REPLIES_KEY, readKept, []).value.filter(
    ({ week }) => weeks.includes(week)
  )
  let state: RepliesState = {
    replies: new Map(
      kept.flatMap(({ replies }) => replies.map((each) => [each.ref, each]))
    ),
    asking: false,
  }
  const listeners = createListeners()

  const read = async (week: string): Promise<void> => {
    const answer = await ask(week)
    if (answer.kind === "missed") return
    const said = WeekRepliesSchema.safeParse(answer.body)
    if (!said.success || said.data.week !== week) return
    kept = [...kept.filter((each) => each.week !== week), said.data]
    writeKept(storage, REPLIES_KEY, kept, readKept)
    dispatch({ type: "read", replies: said.data.replies })
  }
  // One after another: the link runs one request at a time.
  const readEach = async (asked: ReadonlyArray<string>): Promise<void> => {
    for (const week of asked) await read(week)
    dispatch({ type: "done" })
  }
  function dispatch(event: RepliesEvent): void {
    const next = stepReplies(state, event)
    const moved = next.state.replies !== state.replies
    state = next.state
    if (moved) listeners.notify()
    if (next.ask.length > 0) void readEach(next.ask)
  }

  return {
    getSnapshot: () => state.replies,
    subscribe: (listener) => listeners.add(listener),
    ask: (asked) => dispatch({ type: "ask", asked }),
  }
}
