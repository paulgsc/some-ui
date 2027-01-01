/**
 * Log a figure: mine for a checkpoint today (or a day I missed, up to two
 * weeks back), or theirs for an entry that is waiting on one. A checkpoint
 * holds one entry a day, so mine where one is logged replaces it, and the
 * Save button says so before the tap. A new figure is a draft until I submit
 * it in History, and none is logged while another day's drafts wait. Built for one thumb and a few seconds: the checkpoint is
 * picked from the clock, the keypad is always there, and before saving the
 * screen already says what the figure means (how far from the goal, or
 * whether it reconciles with mine).
 *
 * The form is `lib/draft.ts`; this only renders it and forwards taps.
 */
import type { JSX } from "react"
import { useReducer, useState } from "react"
import {
  CheckpointMark,
  Figures,
  STATUS,
  StatusBadge,
  whenOf,
} from "@aph/components/status"
import type { Draft, Side } from "@aph/lib/draft"
import {
  atTime,
  draftDay,
  draftValue,
  newDraft,
  rewriting,
  stepDraft,
} from "@aph/lib/draft"
import type { AphSettings, Entry } from "@aph/lib/model"
import {
  awaitingTheirs,
  checkpointById,
  draftWaiting,
  formatDelta,
  formatValue,
  isUsual,
  loggableDays,
  primary,
  reconcile,
} from "@aph/lib/model"
import { APH_OFFERS } from "@aph/lib/offers"
import type { AphStore } from "@aph/lib/store"
import { aphStore } from "@aph/lib/store"
import { useAph } from "@aph/lib/use-aph"
import { cn, dayOf, formatDay, formatWeekday } from "@some-ui/core-utils"
import type { Visit } from "@some-ui/engagement"
import { useShelf } from "@some-ui/react-hooks"
import { Button, Notice } from "@some-ui/shared"
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Delete,
  Minus,
  Plus,
  TriangleAlert,
} from "lucide-react"

export type AphLogProps = {
  /**
   * Which figure the form opens on, read once: mine unless a link asked for
   * theirs. The form can switch, so `onSaved` says which side was saved.
   */
  initialSide?: Side
  /**
   * Theirs: the entry to fill in, when the way here already chose one. Read
   * once; without it, the newest entry awaiting their figure, at the time.
   */
  initialTarget?: string | null
  /**
   * Mine: a day I missed, when the way here already chose one (History's
   * "not logged"). Read once; without it, today. One that has fallen out
   * of `loggableDays` since the link was made (a tap past midnight) still
   * opens, as out of reach with Save off, rather than as today, where the
   * figure would land on the wrong day.
   */
  initialDay?: string | null
  /** Called after a save, with the entry as it now stands and the side saved. */
  onSaved?: (entry: Entry, side: Side) => void
  /** The host's clock (`useMinuteClock` in www), which moves while the screen stays open. */
  now: Date
  store?: AphStore
  /**
   * The screen's visit (ENG9): the log of mine is offered on it while the
   * form is on mine, and taken when a figure of mine is saved.
   */
  visit?: Visit
}

/** The log of mine, as the visit offers it. */
const LOG = [APH_OFFERS.logMine]

const DAY = /^\d{4}-\d{2}-\d{2}$/

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0"] as const

/**
 * How many waiting entries the theirs side offers before "older": with two,
 * the keypad and Save are in one view here too.
 */
const RECENT_WAITING = 2

function clockOf(date: Date): string {
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`
}

export const AphLog = ({
  initialSide = "mine",
  initialTarget = null,
  initialDay = null,
  onSaved,
  now,
  store = aphStore,
  visit,
}: AphLogProps): JSX.Element => {
  const { settings, entries } = useAph(store)
  const today = dayOf(now)
  const waiting = awaitingTheirs(settings, entries)
  const [showOlder, setShowOlder] = useState(false)
  const [refused, setRefused] = useState(false)
  const days = loggableDays(settings, today)

  const [raw, dispatch] = useReducer(stepDraft, undefined, (): Draft =>
    newDraft(
      initialSide,
      null,
      initialTarget,
      initialDay !== null && DAY.test(initialDay) && initialDay < today
        ? initialDay
        : null
    )
  )
  // The checkpoint follows the clock, and the target the waiting list,
  // until I pick one (`atTime`).
  const draft = atTime(raw, settings, entries, now)
  useShelf(visit, "log", draft.side === "mine" ? LOG : null)
  const day = draftDay(draft, today)
  const dayIndex = days.indexOf(day)

  const value = draftValue(draft)
  const checkpoint = checkpointById(settings, draft.checkpoint)
  const there = rewriting(entries, draft, day)
  const replaced = there?.mine ?? null
  // A new entry of mine waits while another day holds drafts.
  const waits =
    draft.side === "mine" && there === undefined
      ? draftWaiting(entries, day)
      : null
  // Only a waiting entry can be the target: one filled since the link was
  // made (Back after saving) shows as unselected, and Save stays off.
  const targetEntry = waiting.find((e) => e.id === draft.target) ?? null
  const base =
    draft.side === "mine"
      ? (checkpoint?.goal ?? settings.usualLow)
      : (targetEntry?.mine?.value ?? targetEntry?.goal ?? settings.usualLow)

  const save = (): void => {
    const id = crypto.randomUUID()
    // The host's clock as it stands at the tap, not at the mount: the screen
    // may have sat open across midnight.
    // The entry it landed on: a new one, or the one it filled in or corrected.
    const landed = store.save(draft, {
      today,
      time: clockOf(now),
      id,
    })
    setRefused(landed === null)
    if (landed !== null && raw.side === "mine") visit?.take(APH_OFFERS.logMine)
    if (landed !== null) onSaved?.(landed, raw.side)
  }

  const canSave =
    value !== null &&
    (draft.side === "mine"
      ? dayIndex !== -1 && waits === null
      : targetEntry !== null)
  const pickDay = (index: number): void => {
    const next = days[index]
    if (next !== undefined) {
      dispatch({ type: "pickDay", day: next === today ? null : next })
    }
  }

  const waitingRow = (e: Entry): JSX.Element => {
    const picked = draft.target === e.id
    return (
      <button
        key={e.id}
        type="button"
        role="radio"
        aria-checked={picked}
        onClick={() => dispatch({ type: "pickTarget", target: e.id })}
        className={cn(
          "flex h-11 items-center gap-2 rounded-lg border px-3 text-left text-sm",
          picked ? "border-foreground border-2 bg-card" : "border-border"
        )}
      >
        <CheckpointMark settings={settings} checkpoint={e.checkpoint} />
        <span className="font-medium">{formatDay(e.day)}</span>
        <span className="text-muted-foreground">{whenOf(settings, e)}</span>
        <span className="ml-auto">
          <Figures entry={e} className="text-sm" />
        </span>
      </button>
    )
  }

  return (
    // Save is never under the phone's menu, whatever the height: the keypad
    // gives up what room there isn't (its keys from 44px down to 32), and on
    // a screen too short even for that Save stays at its foot, over what
    // scrolls (wing-bar-fit.spec.ts).
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-2">
      <div
        role="radiogroup"
        aria-label="Whose figure"
        className="bg-muted grid grid-cols-2 gap-1 rounded-lg p-1"
      >
        {(["mine", "theirs"] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={draft.side === s}
            onClick={() => dispatch({ type: "side", side: s })}
            className={cn(
              "h-10 rounded-md text-sm font-medium",
              draft.side === s
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground"
            )}
          >
            {s === "mine"
              ? "Mine"
              : `Theirs${waiting.length > 0 ? ` · ${waiting.length}` : ""}`}
          </button>
        ))}
      </div>

      {draft.side === "mine" && (
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Earlier day"
            disabled={dayIndex === -1 || dayIndex >= days.length - 1}
            onClick={() => pickDay(dayIndex + 1)}
            className="rounded-full"
          >
            <ChevronLeft aria-hidden className="size-4" />
          </Button>
          <div aria-live="polite" className="flex flex-col items-center">
            <span className="text-sm font-semibold">
              {day === today
                ? "Today"
                : dayIndex === 1
                  ? "Yesterday"
                  : `${formatWeekday(day)} ${formatDay(day)}`}
            </span>
            {day !== today && (
              <span className="text-warning text-xs">
                {dayIndex === -1
                  ? "Too far back to log"
                  : `Logging a missed day · back to ${formatDay(days.at(-1) ?? day)}`}
              </span>
            )}
          </div>
          <Button
            variant="outline"
            size="icon"
            aria-label="Later day"
            disabled={day === today}
            onClick={() => pickDay(Math.max(0, dayIndex - 1))}
            className="rounded-full"
          >
            <ChevronRight aria-hidden className="size-4" />
          </Button>
        </div>
      )}

      {draft.side === "mine" ? (
        <div
          role="radiogroup"
          aria-label="Checkpoint"
          className="grid grid-cols-3 gap-2"
        >
          {[...settings.checkpoints, null].map((c) => {
            const id = c?.id ?? null
            const logged = c === null ? undefined : primary(entries, day, c.id)
            const picked = draft.checkpoint === id
            return (
              <button
                key={id ?? "other"}
                type="button"
                role="radio"
                aria-checked={picked}
                onClick={() =>
                  dispatch({ type: "pickCheckpoint", checkpoint: id })
                }
                className={cn(
                  "flex h-12 flex-col items-start justify-center gap-0.5 rounded-lg border px-3 text-left",
                  picked
                    ? "border-foreground border-2 bg-card"
                    : "border-border"
                )}
              >
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  <CheckpointMark settings={settings} checkpoint={id} />
                  {c?.label ?? "Other"}
                </span>
                <span className="text-muted-foreground text-xs">
                  {c === null
                    ? day === today
                      ? "any time"
                      : "time unknown"
                    : logged?.mine != null
                      ? `${formatValue(logged.mine.value, logged.mine.approx)} logged`
                      : `goal ${formatValue(c.goal, true)}`}
                </span>
              </button>
            )
          })}
        </div>
      ) : waiting.length === 0 ? (
        <p className="text-muted-foreground bg-muted/40 rounded-2xl p-4 text-center text-sm">
          Nothing is waiting on their figure.
        </p>
      ) : (
        <div
          role="radiogroup"
          aria-label="Which entry"
          className="flex flex-col gap-1.5"
        >
          {waiting.slice(0, RECENT_WAITING).map(waitingRow)}
          {waiting.length > RECENT_WAITING && (
            <button
              type="button"
              onClick={() => setShowOlder(!showOlder)}
              className="text-muted-foreground h-9 text-sm underline-offset-4 hover:underline"
            >
              {showOlder ? "Fewer" : `${waiting.length - RECENT_WAITING} older`}
            </button>
          )}
          {/* Below their toggle, so it stays under the thumb that opened
              them (HS1). */}
          {showOlder && waiting.slice(RECENT_WAITING).map(waitingRow)}
        </div>
      )}

      <Readout
        settings={settings}
        draft={draft}
        value={value}
        base={base}
        targetEntry={targetEntry}
        onNudge={(by) => dispatch({ type: "nudge", by, base })}
      />

      {draft.side === "mine" && (
        <div className="flex flex-wrap gap-1.5" aria-label="Labels">
          <button
            type="button"
            aria-pressed={draft.approx}
            onClick={() => dispatch({ type: "toggleApprox" })}
            className={cn(
              "h-9 rounded-full border px-2.5 text-sm",
              draft.approx
                ? "bg-foreground text-background border-foreground"
                : "border-border"
            )}
          >
            ~ approx
          </button>
          {settings.labels.map((label) => {
            const on = draft.labels.includes(label)
            return (
              <button
                key={label}
                type="button"
                aria-pressed={on}
                onClick={() => dispatch({ type: "toggleLabel", label })}
                className={cn(
                  "h-9 rounded-full border px-2.5 text-sm",
                  on
                    ? "bg-foreground text-background border-foreground"
                    : "border-border"
                )}
              >
                {label}
              </button>
            )
          })}
        </div>
      )}

      {/* oxlint-disable-next-line fits-the-box/no-unshrinkable-flex-child -- its least height is four rows a thumb can hit; below that the page scrolls */}
      <div className="grid max-h-[12.125rem] min-h-[9.125rem] flex-1 auto-rows-fr grid-cols-3 gap-1.5">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              for (const digit of k) dispatch({ type: "digit", digit })
            }}
            className="bg-muted hover:bg-accent rounded-lg font-mono text-xl"
          >
            {k}
          </button>
        ))}
        <button
          type="button"
          aria-label="Delete digit"
          onClick={() => dispatch({ type: "backspace" })}
          className="bg-muted hover:bg-accent flex items-center justify-center rounded-lg"
        >
          <Delete aria-hidden className="size-5" />
        </button>
      </div>

      <div className="above-wing-bar bg-background sticky rounded-lg">
        <Button
          size="lg"
          disabled={!canSave}
          onClick={save}
          className="h-12 w-full text-base"
        >
          <Check aria-hidden className="mr-2 size-5" />
          {draft.side === "mine"
            ? `${there === undefined ? "Save draft" : replaced === null ? "Save mine" : `Replace ${formatValue(replaced.value, replaced.approx)}`} · ${day === today ? "" : `${formatDay(day)} `}${checkpoint?.label ?? (day === today ? "now" : "other")}`
            : targetEntry === null
              ? "Save theirs"
              : `Save theirs · ${formatDay(targetEntry.day)} ${whenOf(settings, targetEntry)}`}
        </Button>
      </div>

      {waits !== null && (
        <Notice tone="warning">
          Drafts from {formatWeekday(waits)} {formatDay(waits)} are waiting:
          submit or delete them in History before logging another day.
        </Notice>
      )}
      {refused && (
        <Notice tone="danger" onDismiss={() => setRefused(false)}>
          Not saved: the phone did not keep it.
        </Notice>
      )}
    </div>
  )
}

/** One step down or up, either side of the figure. */
const Nudge = ({
  by,
  onNudge,
}: {
  by: number
  onNudge: (by: number) => void
}): JSX.Element => {
  const Sign = by < 0 ? Minus : Plus
  return (
    <Button
      variant="outline"
      aria-label={`${by < 0 ? "Minus" : "Plus"} ${Math.abs(by)}`}
      onClick={() => onNudge(by)}
      className="h-11 shrink-0 gap-0.5 rounded-full px-2.5 font-mono text-xs"
    >
      <Sign aria-hidden className="size-3" />
      {Math.abs(by)}
    </Button>
  )
}

/**
 * The figure being typed, big, and what it means before it is saved: for
 * mine, the distance from the goal; for theirs, whether it reconciles with
 * mine, in the status's own colour.
 */
const Readout = ({
  settings,
  draft,
  value,
  base,
  targetEntry,
  onNudge,
}: {
  settings: AphSettings
  draft: Draft
  value: number | null
  base: number
  targetEntry: Entry | null
  /** Moves the figure by this much. */
  onNudge: (by: number) => void
}): JSX.Element => {
  const checkpoint = checkpointById(settings, draft.checkpoint)
  const approx = draft.side === "mine" && draft.approx
  const unusual = value !== null && !isUsual(settings, value)
  const preview =
    draft.side === "theirs" && targetEntry !== null && value !== null
      ? reconcile(settings, { ...targetEntry, theirs: { value }, review: null })
      : null

  return (
    <div
      className={cn(
        "bg-card flex flex-col items-center gap-1 rounded-xl border px-3 py-2 transition-colors",
        preview !== null && STATUS[preview.status].surface
      )}
    >
      {/* Wraps only where larger text leaves the figure no room between them. */}
      <div className="flex w-full flex-wrap items-center justify-center gap-1">
        <Nudge by={-settings.step} onNudge={onNudge} />
        {/* oxlint-disable-next-line fits-the-box/no-unshrinkable-flex-child -- its row wraps, so it keeps all its digits rather than shrink under a button */}
        <div
          aria-live="polite"
          className={cn(
            "grow text-center font-mono text-[min(3rem,12vw)] leading-none font-semibold tabular-nums tracking-tight",
            value === null && "text-muted-foreground/50"
          )}
        >
          {/* Beside the figure and out of its room, so "~ approx" does not
            slide it sideways. */}
          <span className="relative">
            <span
              aria-hidden={!approx}
              className={cn(
                "text-muted-foreground absolute right-full mr-1 text-3xl",
                !approx && "invisible"
              )}
            >
              ~
            </span>
            {formatValue(value ?? base)}
          </span>
        </div>
        <Nudge by={settings.step} onNudge={onNudge} />
      </div>
      {/* One height whether it holds words or a status badge. */}
      <div className="text-muted-foreground flex min-h-6 items-center justify-center text-center text-sm">
        {draft.side === "mine" ? (
          checkpoint === null ? (
            "No goal off the checkpoints"
          ) : value === null ? (
            `Goal ${formatValue(checkpoint.goal, true)} at ${checkpoint.label}`
          ) : (
            <>
              <span className="text-foreground font-mono font-medium">
                {formatDelta(value - checkpoint.goal)}
              </span>{" "}
              against the goal of {formatValue(checkpoint.goal, true)}
            </>
          )
        ) : preview === null ? (
          targetEntry?.mine == null ? (
            "Their figure"
          ) : (
            `Mine was ${formatValue(targetEntry.mine.value, targetEntry.mine.approx)}`
          )
        ) : (
          <span className="flex items-center gap-2">
            <StatusBadge status={preview.status} />
            {preview.gap !== null && (
              <span className="font-mono">
                {formatDelta(preview.gap)} vs mine
              </span>
            )}
          </span>
        )}
      </div>
      {unusual && (
        <Notice tone="warning">
          <span className="flex items-center gap-1.5">
            <TriangleAlert aria-hidden className="size-4 shrink-0" />
            Outside your usual {formatValue(settings.usualLow)}–
            {formatValue(settings.usualHigh)}. Typo?
          </span>
        </Notice>
      )}
    </div>
  )
}
