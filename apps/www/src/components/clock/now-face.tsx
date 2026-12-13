/**
 * The Now face's drawing (#3845): one ring, the stretch `nowFace` gives it
 * clockwise from the top. The task under way is its hue from when it began
 * to now, past its usual length a paler run of the same hue (calm: nothing
 * waits on it, C2176); what is left of the usual, or of a fact's own run,
 * is a dashed run ahead with a mark where the usual ends. What Clock
 * predicts comes next is dashed in its own hue on the track inside the
 * ring, so it never hides what is under way, its glyph where it starts and
 * its name and time under the ring.
 * The hand is now. It reads the face and draws it: no gesture, no time of
 * its own.
 */
import type { JSX } from "react"
import { cn } from "@some-ui/core-utils"
import { Button } from "@some-ui/shared"
import { BellRing, Check, CircleDashed, X } from "lucide-react"

import type { Task } from "@/lib/clock/modes"
import { hueOf } from "@/lib/clock/modes"
import type { Next, NowFace } from "@/lib/clock/now-face"
import { timeOf } from "@/lib/clock/time"
import type { Minute } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { HUE_TEXT, ModeGlyph } from "./glyphs"

const W = CLOCK_WORDS.now

/** The drawing's centre, the ring's radius and width, and the margin outside it for labels. */
const C = 100
const R = 84
const WIDTH = 14
/** The track inside the ring that what comes next is drawn on. */
const R_NEXT = R - WIDTH / 2 - 6
const PAD = 14
const BOX = 200 + 2 * PAD

/** A point at `angle` (radians clockwise from the top), `r` from the centre. */
function point(angle: number, r: number): readonly [number, number] {
  return [C + r * Math.sin(angle), C - r * Math.cos(angle)]
}

const pair = ([x, y]: readonly [number, number]): string =>
  `${String(x)} ${String(y)}`

/** An arc between two angles (`a` ≤ `b`), `r` from the centre. */
function arc(a: number, b: number, r: number): string {
  const sweep = Math.min(b - a, 2 * Math.PI - 0.001)
  const large = sweep > Math.PI ? 1 : 0
  return `M ${pair(point(a, r))} A ${String(r)} ${String(r)} 0 ${String(large)} 1 ${pair(point(a + sweep, r))}`
}

/** The least angle between two step marks: a mark's width at the ring's radius, and a little more. */
const MARK_GAP = 0.42

/**
 * Angles moved apart so no two are closer than `gap`, each kept where it was
 * when it can be: in order round the ring, a mark too close to the one before
 * moves on to `gap` past it, and those that would pass the top are pulled
 * back before it. Pure, for the step marks.
 */
export function spreadMarks(
  angles: ReadonlyArray<number>,
  gap: number
): ReadonlyArray<number> {
  const order = angles.map((a, i) => ({ a, i })).sort((x, y) => x.a - y.a)
  const out = [...angles]
  let last = -Infinity
  for (const { a, i } of order) {
    const at = Math.max(a, last + gap)
    out[i] = at
    last = at
  }
  // Never round past the top onto the first marks: what overflows is pulled
  // back, each a gap before the one after it.
  let limit = 2 * Math.PI - gap
  for (const { i } of [...order].reverse()) {
    const was = out[i] ?? 0
    // Only what truly overflows moves: a mark already spaced stays put.
    const at = was > limit + 1e-9 ? limit : was
    out[i] = at
    limit = Math.min(limit, at) - gap
  }
  return out
}

/** Where a point of the drawing sits over it, as percentages, for what is laid over the svg. */
function over(angle: number, r: number): { left: string; top: string } {
  const [x, y] = point(angle, r)
  return {
    left: `${String(((x + PAD) / BOX) * 100)}%`,
    top: `${String(((y + PAD) / BOX) * 100)}%`,
  }
}

const hueClass = (task: Next["task"]): string =>
  task === null ? "text-muted-foreground" : HUE_TEXT[hueOf(task)]

/** When what comes next starts, or null when it is already due. */
const nextAt = (next: Next, now: Minute): string | null =>
  next.at <= now ? null : timeOf(next.at)

/** What comes next, under the ring: one line, held whether or not there is one (HS1). */
const NextLine = ({
  next,
  now,
}: {
  next: Next | null
  now: Minute
}): JSX.Element => (
  <p className="text-muted-foreground h-5 truncate text-center text-sm">
    {next === null ? "" : W.nextLine(next.label, nextAt(next, now))}
  </p>
)

/**
 * A question the hub puts to the owner, and its two answers: Clock's guess
 * for now (C2206), or a saying run into a fact of another kind (#3900).
 * Yes is left out where there is no task to keep.
 */
const Ask = ({
  title,
  line,
  yes,
  onAnswer,
}: {
  title: string
  line: string
  yes: string | null
  onAnswer: (yes: boolean) => void
}): JSX.Element => (
  <>
    {/* No glyph: the buttons need its room inside the ring. */}
    <span className="line-clamp-1 text-lg leading-tight font-semibold">
      {title}
    </span>
    <span className="text-muted-foreground text-xs">{line}</span>
    <span className="mt-1 flex flex-wrap justify-center gap-1.5">
      {yes !== null && (
        <Button
          size="sm"
          className="h-11 rounded-full px-3"
          onClick={() => onAnswer(true)}
        >
          {yes}
        </Button>
      )}
      <Button
        size="sm"
        variant="outline"
        className="h-11 rounded-full px-3"
        onClick={() => onAnswer(false)}
      >
        {W.changeGuess}
      </Button>
    </span>
  </>
)

/** The hub: what is under way, how long so far, and against what. */
const Hub = ({
  face,
  onAnswer,
}: {
  face: NowFace
  onAnswer: (yes: boolean) => void
}): JSX.Element => {
  const { live, now, guess, doubt } = face
  if (live === null && guess !== null)
    return (
      <Ask
        title={guess.label}
        line={W.guessed(timeOf(guess.from))}
        yes={W.yesThat}
        onAnswer={onAnswer}
      />
    )
  if (live !== null && doubt !== null)
    return (
      <Ask
        title={W.still(live.label)}
        line={W.ranInto(doubt.fact, timeOf(doubt.since))}
        yes={live.task === null ? null : W.yes}
        onAnswer={onAnswer}
      />
    )
  if (live === null)
    return (
      <>
        <span className="text-lg font-semibold">{W.nothing}</span>
        <span className="text-muted-foreground text-xs">{W.nothingHint}</span>
      </>
    )
  const against =
    live.until !== null
      ? W.until(timeOf(live.until))
      : live.target !== null
        ? W.target(live.target)
        : live.usual === null
          ? W.noUsual
          : W.usually(live.usual)
  const pill =
    live.pill.case === "left"
      ? W.left(live.pill.minutes, live.pill.of)
      : live.pill.case === "calm"
        ? W.calm(live.pill.of)
        : live.pill.case === "costly"
          ? W.costly(live.pill.of, live.pill.cost)
          : null
  return (
    <>
      {live.task === null ? (
        <CircleDashed aria-hidden className="text-muted-foreground size-7" />
      ) : (
        // The label beside it names the task: the glyph is not read twice.
        <span aria-hidden>
          <ModeGlyph mode={live.task} className="size-7" />
        </span>
      )}
      <span className="line-clamp-2 text-lg leading-tight font-semibold">
        {live.label}
      </span>
      <span className="text-3xl font-semibold tracking-tight tabular-nums">
        {CLOCK_WORDS.length(Math.max(0, now - live.from))}
      </span>
      <span className="text-muted-foreground text-xs tabular-nums">
        {against}
      </span>
      <span className="text-muted-foreground text-xs tabular-nums">
        {W.since(timeOf(live.from))}
      </span>
      {live.source !== "said" && (
        <span className="text-muted-foreground text-xs">
          {CLOCK_WORDS.source(live.source)}
        </span>
      )}
      {pill !== null && (
        <span className="bg-muted mt-1 rounded-full px-2.5 py-0.5 text-xs">
          {pill}
        </span>
      )}
    </>
  )
}

export const NowDial = ({
  face,
  onStep,
  onAnswer,
}: {
  face: NowFace
  /** A routine step's mark was tapped: tick it, on the dial's time face. */
  onStep: (task: Task) => void
  /** The hub's question was answered: Clock's guess (C2206), or a saying run into a fact (#3900); yes, or change. */
  onAnswer: (yes: boolean) => void
}): JSX.Element => {
  const { live, next, now, routine } = face
  const end = face.face.from + face.face.minutes
  const angle = (m: Minute): number =>
    ((Math.min(end, Math.max(face.face.from, m)) - face.face.from) /
      face.face.minutes) *
    2 *
    Math.PI
  const liveHue = live === null ? "text-muted-foreground" : hueClass(live.task)
  const measure = live?.target ?? live?.usual ?? null
  const usualEnd =
    live === null || measure === null ? null : live.from + measure
  const doneUntil = usualEnd === null ? now : Math.min(now, usualEnd)
  const ahead = live?.until ?? usualEnd
  const nextUntil =
    next === null ? null : Math.min(next.until, next.at + 60, end)
  // In a routine, its steps are drawn instead: what comes next is the next of them.
  const showNext =
    routine === null && next !== null && nextUntil !== null && next.at < end
  const others =
    routine?.steps.filter(
      (st) => st.state === "done" || st.state === "ahead"
    ) ?? []
  // Each mark near its step's start, so the one under way stays clear of
  // the hand, and never closer to the next than a mark's width.
  const markAngles = spreadMarks(
    (routine?.steps ?? []).map((st) =>
      angle(st.from + Math.min((st.until - st.from) / 2, 4))
    ),
    MARK_GAP
  )
  return (
    // A region, not an image: the drawing is hidden from a screen reader,
    // and the hub and the line under the ring are read as the words they are.
    <section aria-label={W.face} className="flex flex-col gap-1">
      <div className="relative mx-auto aspect-square w-full max-w-[22rem]">
        <svg
          viewBox={`${String(-PAD)} ${String(-PAD)} ${String(BOX)} ${String(BOX)}`}
          className="size-full overflow-visible"
          aria-hidden
        >
          <circle
            cx={C}
            cy={C}
            r={R}
            fill="none"
            strokeWidth={WIDTH}
            className="stroke-muted"
          />
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * 2 * Math.PI
            return (
              <path
                key={i}
                d={`M ${pair(point(a, R + WIDTH / 2 + 2))} L ${pair(point(a, R + WIDTH / 2 + (i % 3 === 0 ? 7 : 4)))}`}
                className="stroke-muted-foreground"
                strokeWidth={i % 3 === 0 ? 1.5 : 0.75}
              />
            )
          })}
          {[0, 0.5].map((part) => {
            const [x, y] = point(part * 2 * Math.PI, R + WIDTH / 2 + 15)
            return (
              <text
                key={part}
                x={x}
                y={y}
                textAnchor="middle"
                dominantBaseline="central"
                className="fill-muted-foreground text-[9px]"
              >
                {timeOf(Math.round(face.face.from + part * face.face.minutes))}
              </text>
            )
          })}
          {showNext && (
            <path
              d={arc(angle(next.at), angle(nextUntil), R_NEXT)}
              fill="none"
              strokeWidth={4}
              strokeDasharray="3 2"
              className={cn("stroke-current opacity-70", hueClass(next.task))}
            />
          )}
          {others.map((st) => (
            <path
              key={st.task}
              d={arc(angle(st.from), angle(st.until), R)}
              fill="none"
              strokeWidth={st.state === "done" ? WIDTH : WIDTH - 6}
              strokeDasharray={st.state === "done" ? undefined : "2 3"}
              className={cn(
                "stroke-current",
                st.state === "done" ? "opacity-80" : "opacity-60",
                HUE_TEXT[hueOf(st.task)]
              )}
            />
          ))}
          {live !== null && (
            <g className={liveHue}>
              <path
                d={arc(angle(live.from), angle(doneUntil), R)}
                fill="none"
                strokeWidth={WIDTH + 4}
                className="stroke-current"
              />
              {usualEnd !== null && now > usualEnd && (
                <path
                  d={arc(angle(usualEnd), angle(now), R)}
                  fill="none"
                  strokeWidth={WIDTH + 4}
                  className="stroke-current opacity-50"
                />
              )}
              {ahead !== null && ahead > now && (
                <path
                  d={arc(angle(now), angle(ahead), R)}
                  fill="none"
                  strokeWidth={WIDTH - 6}
                  strokeDasharray="2 3"
                  className="stroke-current opacity-60"
                />
              )}
              {usualEnd !== null && (
                <path
                  d={`M ${pair(point(angle(usualEnd), R - WIDTH / 2 - 4))} L ${pair(point(angle(usualEnd), R + WIDTH / 2 + 4))}`}
                  strokeWidth={1.5}
                  strokeDasharray="2 1.5"
                  className="stroke-foreground"
                />
              )}
            </g>
          )}
          <path
            d={`M ${pair(point(angle(now), R - WIDTH / 2 - 2))} L ${pair(point(angle(now), R + WIDTH / 2 + 3))}`}
            strokeWidth={2.5}
            strokeLinecap="round"
            className="stroke-foreground"
          />
          <circle
            cx={point(angle(now), R + WIDTH / 2 + 3)[0]}
            cy={point(angle(now), R + WIDTH / 2 + 3)[1]}
            r={3}
            className="fill-foreground"
          />
        </svg>
        {showNext && (
          <span
            aria-hidden
            className="bg-background absolute flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-dashed"
            style={over(angle(next.at), R)}
          >
            {next.task === null ? (
              <CircleDashed className="text-muted-foreground size-5" />
            ) : (
              <ModeGlyph mode={next.task} className="size-5" />
            )}
          </span>
        )}
        {routine?.steps.map((st, i) => {
          const mark = cn(
            "bg-background absolute flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border",
            st.state === "ahead" && "border-dashed",
            st.state === "live" && "border-2",
            // Pointed out (C2205): a solid, heavier ring in the routine's own yellow.
            st.pointed === true && "border-mode-yellow border-2 border-solid"
          )
          const style = over(markAngles[i] ?? 0, R)
          const glyph = (
            <span aria-hidden>
              <ModeGlyph mode={st.task} className="size-5" />
            </span>
          )
          // Only a step still to do is ticked here; the one under way and
          // those done are said by the hub and their marks.
          return st.state === "ahead" ? (
            <button
              key={st.task}
              type="button"
              aria-label={(st.pointed === true ? W.tickPointed : W.tick)(
                CLOCK_WORDS.dial.mode(st.task)
              )}
              onClick={() => onStep(st.task)}
              className={mark}
              style={style}
            >
              {glyph}
              {st.pointed === true && (
                <BellRing
                  aria-hidden
                  className="bg-mode-yellow text-background absolute top-0 right-0 size-4 rounded-full p-0.5"
                />
              )}
            </button>
          ) : (
            <span
              key={st.task}
              // The one under way is named by the hub; a done one says so.
              {...(st.state === "live"
                ? { "aria-hidden": true }
                : {
                    role: "img",
                    "aria-label":
                      st.state === "skipped"
                        ? W.skippedStep(CLOCK_WORDS.dial.mode(st.task))
                        : W.ticked(CLOCK_WORDS.dial.mode(st.task)),
                  })}
              className={mark}
              style={style}
            >
              {glyph}
              {st.state === "skipped" && (
                <X
                  aria-hidden
                  className="bg-mode-red text-background absolute top-0 right-0 size-4 rounded-full p-0.5"
                />
              )}
              {(st.state === "done" || st.state === "ticked") && (
                <Check
                  aria-hidden
                  className="bg-mode-green text-background absolute top-0 right-0 size-4 rounded-full p-0.5"
                />
              )}
            </span>
          )
        })}
        <div className="absolute top-1/2 left-1/2 flex w-[50%] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5 text-center">
          <Hub face={face} onAnswer={onAnswer} />
        </div>
      </div>
      <NextLine next={next} now={now} />
    </section>
  )
}
