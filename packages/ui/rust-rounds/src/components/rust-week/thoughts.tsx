import type { JSX } from "react"
import { useSyncExternalStore } from "react"
import { Ticked } from "@rust-rounds/components/rust-week/ticked"
import type { Week } from "@rust-rounds/lib/formats/week"
import type { Reply } from "@rust-rounds/lib/replies"
import type {
  RepliesRuntime,
  RepliesView,
} from "@rust-rounds/lib/week-play/runtime"
import { isOnReading } from "@rust-rounds/lib/week-play/said-takes"
import type { WeekState } from "@rust-rounds/lib/week-play/spec"
import { WEEK_WORDS } from "@rust-rounds/lib/week-play/words"
import { TakeRows } from "@some-ui/shared"
import type {
  BundleTakes,
  TakeItemView,
  TakePatternSnapshot,
} from "@some-ui/voice-capture"
import { takeItemView } from "@some-ui/voice-capture"

const READING = WEEK_WORDS.flow.readings

const NONE: RepliesView = { answered: new Map(), asked: new Set() }
const never = (): (() => void) => () => undefined

/** What was asked about and what came of each; nothing where no reply is offered. */
export const useReplies = (replies: RepliesRuntime | null): RepliesView =>
  useSyncExternalStore(
    replies?.subscribe ?? never,
    replies?.getSnapshot ?? ((): RepliesView => NONE)
  )

/** What was said on reading `n` of `week`'s `ticket`: every thought its own, so a second never stands for the first. */
export const thoughtsOn = (
  { week, ticket, n }: { week: string; ticket: string; n: number },
  snapshot: TakePatternSnapshot,
  state: WeekState,
  takes: BundleTakes
): TakeItemView =>
  takeItemView(snapshot, state.takes, isOnReading(week, ticket, n), {
    ...takes.pattern.options,
    takes: { per: "many", max: Number.POSITIVE_INFINITY, full: "make-room" },
  })

/**
 * What a reading's card says of the thoughts here on it: a reply is here, one
 * is to come, or none comes; null while none was asked for. It keeps one line
 * from the asking on, so nothing under the card moves as a reply lands (HS1).
 */
export const cardSays = (
  { week, ticket, n }: { week: string; ticket: string; n: number },
  state: WeekState,
  { answered, asked }: RepliesView
): string | null => {
  const here = isOnReading(week, ticket, n)
  const lines = state.takes
    .filter(({ answers, deleted }) => deleted === undefined && here(answers))
    .map(({ answers }) => answers)
    .filter((line) => asked.has(line) || answered.has(line))
  if (lines.length === 0) return null
  if (lines.some((line) => answered.get(line)?.outcome === "replied"))
    return READING.card.replied
  return lines.some((line) => !answered.has(line))
    ? READING.card.comes
    : READING.card.none
}

/** The reply to one thought, that none comes, or that one is to come. */
const ReplyTo = ({
  reply,
  awaited,
  open,
}: {
  reply: Reply | undefined
  awaited: boolean
  open: boolean
}): JSX.Element | null => {
  if (reply?.outcome === "replied")
    return (
      <div className="border-brand flex min-w-0 flex-col gap-2 border-l-4 pl-3 text-sm leading-relaxed">
        <h4 className="font-semibold">{READING.reply}</h4>
        {reply.reply.map((paragraph, at) => (
          // A reply never changes, so its place names a paragraph.
          // oxlint-disable-next-line react/no-array-index-key
          <p key={at} className="[overflow-wrap:anywhere]">
            <Ticked text={paragraph} />
          </p>
        ))}
      </div>
    )
  if (reply?.outcome === "refused")
    return (
      <p className="text-muted-foreground text-sm">
        {open ? READING.noReply : READING.noReplyClosed}
      </p>
    )
  return awaited ? (
    <p className="text-muted-foreground text-sm">{READING.replyComes}</p>
  ) : null
}

/** Each thought in `view`, with what came of it under it (RR40). */
export const Thoughts = ({
  view,
  takes,
  replies,
  open,
}: {
  view: TakeItemView
  takes: BundleTakes
  replies: RepliesRuntime | null
  /** Whether another thought can be said on the reading. */
  open: boolean
}): JSX.Element => {
  const { answered, asked } = useReplies(replies)
  return (
    <div className="flex flex-col gap-5">
      {view.current.map((row) => (
        <div key={row.take.id} className="flex flex-col gap-2">
          <TakeRows
            view={{ ...view, current: [row], earlier: [] }}
            onPlay={(take) => takes.pattern.play(take)}
          />
          {/* One deleted takes its reply with it. */}
          {row.take.deleted === undefined && (
            <ReplyTo
              reply={answered.get(row.take.answers)}
              awaited={asked.has(row.take.answers)}
              open={open}
            />
          )}
        </div>
      ))}
    </div>
  )
}

/**
 * Everything said on `week`'s readings, by reading, with its replies: the
 * last week's on the open week's front page, since Sunday's are answered on
 * Monday, and a closed week's own until the next one is open. Folded, and
 * nothing where nothing was said.
 */
export const WeekThoughts = ({
  week,
  title,
  snapshot,
  state,
  takes,
  replies,
}: {
  week: Week
  title: string
  snapshot: TakePatternSnapshot
  state: WeekState
  takes: BundleTakes
  replies: RepliesRuntime | null
}): JSX.Element | null => {
  const { answered } = useReplies(replies)
  if (replies === null) return null
  const said = week.tickets.flatMap((ticket) =>
    (ticket.readings ?? []).flatMap((reading, i) => {
      const at = { week: week.id, ticket: ticket.id, n: i + 1 }
      const view = thoughtsOn(at, snapshot, state, takes)
      return view.current.length === 0
        ? []
        : [{ key: `${ticket.id}:${i}`, reading, view }]
    })
  )
  if (said.length === 0) return null
  const came = said
    .flatMap(({ view }) => view.current)
    .filter(
      ({ take }) =>
        take.deleted === undefined &&
        answered.get(take.answers)?.outcome === "replied"
    ).length
  return (
    <details className="bg-card rounded-2xl p-3">
      <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">
        {title}
        {came > 0 && (
          <span className="text-muted-foreground font-normal">
            {` · ${READING.repliesHere(came)}`}
          </span>
        )}
      </summary>
      <div className="flex flex-col gap-4 pt-2">
        {said.map(({ key, reading, view }) => (
          <section key={key} className="flex min-w-0 flex-col gap-2">
            <h3 className="text-sm font-semibold [overflow-wrap:anywhere]">
              <Ticked text={reading.what} />
            </h3>
            <Thoughts
              view={view}
              takes={takes}
              replies={replies}
              open={false}
            />
          </section>
        ))}
      </div>
    </details>
  )
}
