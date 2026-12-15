/**
 * The gap deck's two faces (#3845, C2183): a ring of modes, turned by the
 * finger a place each nth of a turn (`lib/dial-turn`, C2207), a tap on a
 * glyph turning to it; and a task's time face, turned by the finger (`lib/dial-turn`,
 * C2134), the twelve hours its hand is in, with what is kept there drawn in each task's hue. The hub and the
 * bubble sit beside the face, not in it, so a tap on them is never a tap on
 * the face. Both read the dial's state and say what happened; neither keeps
 * a time of its own.
 */
import type { JSX } from "react"
import { useEffect, useEffectEvent, useRef } from "react"
import { assertNever, cn } from "@some-ui/core-utils"
import { Clock } from "lucide-react"

import type { Window } from "@/lib/clock/dial"
import { handOf } from "@/lib/clock/dial"
import type { Kept } from "@/lib/clock/dial-kept"
import type { Mode, ModeTree, Task } from "@/lib/clock/modes"
import { around } from "@/lib/clock/modes"
import type { SensedPlace } from "@/lib/clock/sensors"
import { elsewhere } from "@/lib/clock/sensors"
import type { Minute } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"
import {
  angleAt,
  attachDialTurn,
  bandStart,
  FACE_MINUTES,
  minuteAt,
  ringSteps,
} from "@/lib/dial-turn"

import { HUE_TEXT, ModeGlyph } from "./glyphs"

const W = CLOCK_WORDS.dial

/**
 * The face's box, and where its glyphs sit from the centre as a share of its
 * side. Full is the Now face's own ring, as wide as the column allows (C2209);
 * small sits on a gap deck card.
 */
const SIZE = {
  full: { box: "aspect-square w-full max-w-[22rem]", ring: 0.375 },
  small: { box: "size-56", ring: 0.366 },
} as const

type Size = keyof typeof SIZE

/** How long after a turn ends a click is the turn's own, not a pick. */
const TURN_CLICK_MS = 300

const HUB =
  "bg-card absolute top-1/2 left-1/2 flex size-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border shadow-sm"

export const RingFace = ({
  modes,
  under,
  marked,
  placeNow,
  onTurn,
  onHub,
  size = "full",
}: {
  /** The owner's tree, whose rings it turns. */
  modes: ModeTree
  size?: Size
  under: Mode | null
  marked: Mode
  /** The place sensed now: modes at another are dimmed, and the hub refuses them. */
  placeNow: SensedPlace | null
  /** The ring turned to a mode: by the finger, or by a tap on its glyph. */
  onTurn: (mode: Mode) => void
  onHub: () => void
}): JSX.Element => {
  const { box, ring: RING_R } = SIZE[size]
  const ring = modes.ringOf(under)
  const at = Math.max(0, ring.indexOf(marked))
  const n = ring.length
  // A finger turns the ring (C2207): each nth of a turn moves the marked
  // mode one place, clockwise bringing the one before it to the top.
  const face = useRef<HTMLDivElement>(null)
  const left = useRef(0)
  /** When a turn last ended: a click that lands with it picks nothing. */
  const turnedAt = useRef(-Infinity)
  /** The mode this turn last sent: React may not have drawn it yet when the next place comes. */
  const sent = useRef<Mode | null>(null)
  const turned = useEffectEvent((m: number): void => {
    const { steps, rest } = ringSteps(left.current + m, n)
    left.current = rest
    if (steps === 0) return
    sent.current = around(ring, sent.current ?? marked, -steps)
    onTurn(sent.current)
  })
  const settled = useEffectEvent((): void => {
    left.current = 0
    sent.current = null
    turnedAt.current = performance.now()
  })
  useEffect(() => {
    const node = face.current
    if (node === null) return undefined
    return attachDialTurn(node, {
      onTurn: turned,
      onSettle: settled,
      // A tap lands on a mode's own button.
      onTap: () => undefined,
    })
  }, [])
  const picked = (mode: Mode): void => {
    if (performance.now() - turnedAt.current < TURN_CLICK_MS) return
    onTurn(mode)
  }
  return (
    <div className={cn("relative mx-auto", box)}>
      <div
        ref={face}
        data-claims-pointer="both"
        aria-label={W.ring}
        className="border-border absolute inset-0 touch-none rounded-full border select-none"
      >
        <span
          aria-hidden
          className="bg-primary absolute top-1 left-1/2 h-3 w-1 -translate-x-1/2 rounded-full"
        />
        {ring.map((mode, i) => {
          const a = (((i - at + n) % n) / n) * 2 * Math.PI
          const x = 50 + 100 * RING_R * Math.sin(a)
          const y = 50 - 100 * RING_R * Math.cos(a)
          return (
            <button
              key={mode}
              type="button"
              aria-pressed={mode === marked}
              onClick={() => picked(mode)}
              className={cn(
                "absolute flex size-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full transition-transform",
                mode === marked && "bg-accent scale-110",
                elsewhere(mode, placeNow) && "opacity-30"
              )}
              style={{ left: `${String(x)}%`, top: `${String(y)}%` }}
            >
              <ModeGlyph mode={mode} modes={modes} className="size-7" />
            </button>
          )
        })}
      </div>
      <button
        type="button"
        aria-label={W.hubIn(marked, modes)}
        onClick={onHub}
        className={HUB}
      >
        {under === null ? (
          <Clock aria-hidden className="text-muted-foreground size-8" />
        ) : (
          <ModeGlyph mode={under} modes={modes} className="size-9" />
        )}
        {!modes.isTask(marked) && (
          <span
            aria-hidden
            className="text-muted-foreground absolute bottom-2 text-xs"
          >
            ›
          </span>
        )}
      </button>
    </div>
  )
}

const C = 100

/** A point on the face at minute `m`, `r` from its centre (the face is 200 across). */
function at(m: number, r: number): string {
  const a = angleAt(m)
  return `${String(C + r * Math.sin(a))} ${String(C - r * Math.cos(a))}`
}

/** An arc from `from` to `until` (minutes, `from` ≤ `until`), `r` from the centre. */
function arc(from: number, until: number, r: number): string {
  if (until - from >= FACE_MINUTES - 0.5)
    return `M ${String(C)} ${String(C - r)} a ${String(r)} ${String(r)} 0 1 1 0 ${String(2 * r)} a ${String(r)} ${String(r)} 0 1 1 0 ${String(-2 * r)}`
  const large = until - from > FACE_MINUTES / 2 ? 1 : 0
  return `M ${at(from, r)} A ${String(r)} ${String(r)} 0 ${String(large)} 1 ${at(until, r)}`
}

/** The window's span on the face. */
function windowSpan(w: Window, now: Minute): readonly [Minute, Minute] {
  switch (w.case) {
    case "open": {
      return [w.hand, now]
    }
    case "pinned": {
      return [Math.min(w.start, w.hand), Math.max(w.start, w.hand)]
    }
    case "closed": {
      return [w.start, w.end]
    }
    default: {
      return assertNever(w)
    }
  }
}

/** The task a kept stretch was dialled as, if it was. */
const dialledAs = (k: Kept): Task | null =>
  k.held.src === "said" ? (k.held.checkIn.mode ?? null) : null

/** What a kept stretch was, in words. */
export function whatOf(k: Kept, modes: ModeTree): string {
  if (k.held.src === "practice")
    return CLOCK_WORDS.practice(k.held.recorded.practice)
  const as = dialledAs(k)
  return as === null ? CLOCK_WORDS.kind(k.held.checkIn.kind) : W.mode(as, modes)
}

export const TimeFace = ({
  modes,
  task,
  window: w,
  size = "full",
  kept,
  now,
  onTurn,
  onSettle,
  onTapAt,
  onHub,
}: {
  /** The owner's tree, which colours and draws what was kept. */
  modes: ModeTree
  /** The task whose time it is; null for a check-in said before the dial, by its kind only. */
  task: Task | null
  window: Window
  size?: Size
  kept: ReadonlyArray<Kept>
  now: Minute
  onTurn: (minutes: number) => void
  onSettle: () => void
  /** A tap on the face, at the minute it points to in the twelve hours shown. */
  onTapAt: (m: Minute) => void
  onHub: () => void
}): JSX.Element => {
  const { box } = SIZE[size]
  const face = useRef<HTMLDivElement>(null)
  const start = bandStart(handOf(w), now)
  const end = start + FACE_MINUTES
  const turned = useEffectEvent((m: number): void => onTurn(m))
  const settled = useEffectEvent((): void => onSettle())
  const tapped = useEffectEvent((angle: number): void =>
    onTapAt(minuteAt(angle, start))
  )
  useEffect(() => {
    const node = face.current
    if (node === null) return undefined
    return attachDialTurn(node, {
      onTurn: turned,
      onSettle: settled,
      onTap: tapped,
    })
  }, [])
  const [wFrom, wUntil] = windowSpan(w, now)
  const shown = (from: Minute, until: Minute): [Minute, Minute] | null => {
    const a = Math.max(from, start)
    const b = Math.min(until, end)
    return b > a ? [a, b] : null
  }
  const windowArc = shown(wFrom, wUntil)
  return (
    <div className={cn("relative mx-auto", box)}>
      <div
        ref={face}
        data-claims-pointer="both"
        aria-label={W.face}
        className="absolute inset-0 touch-none rounded-full select-none"
      >
        <svg viewBox="0 0 200 200" className="size-full" aria-hidden>
          <circle
            cx={C}
            cy={C}
            r={96}
            className="fill-card stroke-border"
            strokeWidth={1}
          />
          {Array.from({ length: 12 }, (_, i) => (
            <path
              key={i}
              d={`M ${at(i * 60, 90)} L ${at(i * 60, 84)}`}
              className="stroke-muted-foreground"
              strokeWidth={i % 3 === 0 ? 2 : 1}
            />
          ))}
          {kept.map((k) => {
            const s = shown(k.from, k.until)
            if (s === null) return null
            const as = dialledAs(k)
            return (
              <path
                key={k.from}
                d={arc(s[0], s[1], 78)}
                fill="none"
                strokeWidth={8}
                strokeLinecap="butt"
                className={cn(
                  "stroke-current opacity-75",
                  as === null
                    ? "text-muted-foreground"
                    : HUE_TEXT[modes.hueOf(as)]
                )}
              />
            )
          })}
          {windowArc !== null && (
            <path
              d={arc(windowArc[0], windowArc[1], 66)}
              fill="none"
              strokeWidth={10}
              strokeLinecap="round"
              className={cn(
                "stroke-current",
                task === null
                  ? "text-muted-foreground"
                  : HUE_TEXT[modes.hueOf(task)]
              )}
            />
          )}
          <path
            d={`M ${String(C)} ${String(C)} L ${at(handOf(w), 88)}`}
            className="stroke-foreground"
            strokeWidth={3}
            strokeLinecap="round"
          />
        </svg>
      </div>
      <button
        type="button"
        aria-label={W.hubUp}
        onClick={onHub}
        className={HUB}
      >
        {task === null ? (
          <Clock aria-hidden className="text-muted-foreground size-8" />
        ) : (
          <ModeGlyph mode={task} modes={modes} className="size-9" />
        )}
      </button>
    </div>
  )
}
