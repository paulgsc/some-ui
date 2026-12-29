import type { JSX } from "react"
import { useEffect, useRef, useSyncExternalStore } from "react"
import { cardOf } from "@rust-rounds/components/rust-week/readings"
import {
  Thoughts,
  thoughtsOn,
} from "@rust-rounds/components/rust-week/thoughts"
import { Ticked } from "@rust-rounds/components/rust-week/ticked"
import type { Chapter, PassageBlock } from "@rust-rounds/lib/formats/chapter"
import { READING_SOURCES } from "@rust-rounds/lib/formats/reading"
import type { Ticket } from "@rust-rounds/lib/formats/week"
import type { WeekReadings } from "@rust-rounds/lib/readings"
import { chapterIn } from "@rust-rounds/lib/readings"
import type { RepliesRuntime } from "@rust-rounds/lib/week-play/runtime"
import type { SaidTakesRuntime } from "@rust-rounds/lib/week-play/said-takes"
import type { WeekState } from "@rust-rounds/lib/week-play/spec"
import {
  reflectionTakeWords,
  WEEK_WORDS,
} from "@rust-rounds/lib/week-play/words"
import type { Language } from "@some-ui/program-proof"
import { Button, CodeCard, TakeButton, TakeNotices } from "@some-ui/shared"
import type { BundleTakes, TakePatternSnapshot } from "@some-ui/voice-capture"
import { ChevronLeft } from "lucide-react"

const READING = WEEK_WORDS.flow.readings

/** How far in each step of depth is, in rem. */
const STEP_REM = 1.25

const Block = ({
  block,
  language,
}: {
  block: PassageBlock
  language: Language
}): JSX.Element => {
  const style = { marginInlineStart: `${block.depth * STEP_REM}rem` }
  if (block.kind === "code")
    return (
      <div style={style} className="min-w-0">
        <CodeCard
          code={block.code}
          language={language}
          label={READING.code}
          appearance="code"
        />
      </div>
    )
  return (
    <p style={style} className="flex gap-2 [overflow-wrap:anywhere]">
      {block.kind === "item" && (
        <span className="text-muted-foreground shrink-0">{block.mark}</span>
      )}
      <span className="min-w-0">
        <Ticked text={block.text} />
      </span>
    </p>
  )
}

const ChapterBody = ({
  chapter,
  language,
}: {
  chapter: Chapter
  /** What its source's code is written in. */
  language: Language
}): JSX.Element => (
  <>
    <section
      aria-label={READING.passage}
      className="border-brand flex min-w-0 flex-col gap-3 border-l-4 pl-3 leading-relaxed"
    >
      {chapter.passage.map((block, at) => (
        // A passage never changes under its page, so its place names a block.
        // oxlint-disable-next-line react/no-array-index-key
        <Block key={at} block={block} language={language} />
      ))}
    </section>
    <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
      {chapter.credit}
    </p>
    <section className="flex flex-col gap-3 leading-relaxed">
      <h3 className="text-sm font-semibold">{READING.plain}</h3>
      {chapter.plain.map((paragraph, at) => (
        // oxlint-disable-next-line react/no-array-index-key
        <p key={at} className="[overflow-wrap:anywhere]">
          <Ticked text={paragraph} />
        </p>
      ))}
    </section>
  </>
)

/**
 * One reading, open over its ticket's step (RR40, #4156): the passage, whose
 * it is, and what it says in plain words, from what this phone keeps. While
 * it has no copy, the page says so and offers to ask again; the source is a
 * link away either way.
 *
 * What the owner thinks of it is said here, as they read (`reflections`,
 * where home keeps it): the take button floats over the foot of the screen
 * wherever they are in the text, so nothing in it moves while it records,
 * and what was said is listed under the text, each with the routine's reply
 * to it (`replies`), once it has come.
 */
export const ReadingPage = ({
  week,
  ticket,
  n,
  readings,
  reflections,
  replies,
  state,
  takes,
  snapshot,
  onBack,
}: {
  week: string
  ticket: Ticket
  /** The reading's place in the ticket, from 1. */
  n: number
  readings: WeekReadings
  reflections: SaidTakesRuntime | null
  replies: RepliesRuntime | null
  state: WeekState
  takes: BundleTakes
  snapshot: TakePatternSnapshot
  onBack: () => void
}): JSX.Element | null => {
  const { file, asked } = useSyncExternalStore(
    readings.subscribe,
    readings.getSnapshot
  )
  const top = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  // It opens at its top, asking again for what the phone lacked, and leaves
  // the step where its card is. What has the focus moves with it.
  useEffect(() => {
    readings.ask()
    replies?.look()
    top.current?.scrollIntoView({ block: "start" })
    title.current?.focus({ preventScroll: true })
    return (): void => {
      const card = document.getElementById(cardOf(ticket.id, n))
      card?.scrollIntoView({ block: "center" })
      card?.querySelector("button")?.focus({ preventScroll: true })
    }
  }, [readings, replies, ticket.id, n])
  const reading = ticket.readings?.[n - 1]
  if (reading === undefined) return null
  const chapter = chapterIn(file, reading.chapter)
  const said = thoughtsOn(
    { week, ticket: ticket.id, n },
    snapshot,
    state,
    takes
  )
  return (
    <div ref={top} className="flex min-w-0 scroll-mt-4 flex-col gap-4">
      {/* Held while a take is under way (HS1): leaving would hide its Stop. */}
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        disabled={state.busy}
        onClick={onBack}
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        {READING.back(ticket.id)}
      </Button>
      <header className="flex flex-col gap-1">
        <h2
          ref={title}
          tabIndex={-1}
          className="text-2xl font-extrabold text-balance [overflow-wrap:anywhere] outline-none"
        >
          <Ticked text={reading.what} />
        </h2>
        <p className="text-muted-foreground text-sm [overflow-wrap:anywhere]">
          <Ticked text={reading.why} />
        </p>
        {reflections !== null && (
          <p className="text-muted-foreground text-sm">
            {replies === null ? READING.reflect : READING.reflectReplied}
          </p>
        )}
      </header>
      {chapter !== null ? (
        <ChapterBody
          chapter={chapter}
          language={READING_SOURCES[reading.source].language}
        />
      ) : asked === "asking" ? (
        <p>{READING.asking}</p>
      ) : (
        <>
          <p>{READING.missed}</p>
          <Button variant="outline" onClick={() => readings.ask()}>
            {READING.askAgain}
          </Button>
        </>
      )}
      <a
        href={reading.url}
        target="_blank"
        rel="noreferrer"
        className="text-muted-foreground inline-flex min-h-11 items-center self-start text-sm underline underline-offset-4"
      >
        {READING.source}
      </a>
      {said.current.length > 0 && (
        <section
          aria-label={READING.reflections}
          className="flex flex-col gap-2 border-t pt-3"
        >
          <h3 className="text-sm font-semibold">{READING.reflections}</h3>
          <Thoughts view={said} takes={takes} replies={replies} open />
        </section>
      )}
      {reflections !== null && (
        <>
          {/* Room to read the last of it above the button. */}
          <div aria-hidden="true" className="h-16" />
          {/* That it was kept is said once, as it goes home (`said.kept`). */}
          {!(
            said.said?.kind === "ended" && said.said.ended.ending === "kept"
          ) && <TakeNotices view={said} fullPage="phoneStorage" />}
          {/*
            Fixed, not sticky: the document scrolls, not the shell's body. Above
            the wing's tab bar, as Game Bites' bubble is.
          */}
          <div className="bg-background fixed right-4 above-wing-bar transition-[bottom] motion-reduce:transition-none z-20 rounded-full shadow-lg">
            <TakeButton
              view={said.button}
              // Under way, the pattern's own words, which are shorter.
              words={
                said.button.kind === "ready"
                  ? reflectionTakeWords(said.current.length > 0)
                  : undefined
              }
              className="w-auto min-w-44"
              onTap={() =>
                reflections.tap({ kind: "reading", ticket: ticket.id, n })
              }
            />
          </div>
        </>
      )}
    </div>
  )
}
