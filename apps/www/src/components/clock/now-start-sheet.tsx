/**
 * When did it start? (#3938): one sheet for a start said at another time
 * than now and for an edit of a start (CLE1). The time is an exact minute
 * the phone's own picker gives, never rounded; the quick picks fill it.
 * What saving does is said before Save, in the person's terms
 * (`checkStart`): what ends there, what starts, or what it would write over,
 * in which case Save stays off. Cancel writes nothing.
 */
import type { JSX } from "react"
import { useState } from "react"
import { assertNever, cn } from "@some-ui/core-utils"
import {
  Button,
  Input,
  Label,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@some-ui/shared"
import type { SessionThemeId } from "@some-ui/styles/theme"
import { sessionThemeProps } from "@some-ui/styles/theme"

import type { ModeTree } from "@/lib/clock/modes"
import type { Intent, Reported, StartCheck } from "@/lib/clock/now-say"
import { checkStart } from "@/lib/clock/now-say"
import type { World } from "@/lib/clock/observed"
import { timeOf } from "@/lib/clock/time"
import type { Day, Minute } from "@/lib/clock/types"
import { DAY, dayOf } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { whatOf } from "./dial-face"

const W = CLOCK_WORDS.now

/** `m` as the time input holds it: `HH:MM`. */
const inputOf = (m: Minute): string => {
  const within = m - dayOf(m) * DAY
  return `${String(Math.floor(within / 60)).padStart(2, "0")}:${String(within % 60).padStart(2, "0")}`
}

/** The input's `HH:MM` on `day`, or null when it holds no time. */
function minuteOfInput(value: string, day: Day): Minute | null {
  const hit = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  if (hit === null) return null
  return day * DAY + Number(hit[1]) * 60 + Number(hit[2])
}

/** A time as the sheet says it, with "yesterday" when it is. */
const saidTime = (m: Minute, now: Minute): string =>
  dayOf(m) < dayOf(now) ? W.yesterday(timeOf(m)) : timeOf(m)

/** What saving would do, in words: the preview, and whether Save is on. */
export function previewOf(
  check: StartCheck,
  intent: Intent,
  what: string,
  from: Minute | null,
  now: Minute,
  modes: ModeTree
): string {
  const P = W.preview
  switch (check.k) {
    case "ok": {
      const t = saidTime(check.at, now)
      if (intent.k === "edit")
        return check.before === null
          ? P.same(saidTime(from ?? check.at, now), t)
          : `${
              check.before.k === "ends"
                ? P.ends(W.what(check.before.checkIn, modes), t)
                : P.endsUnknown(W.what(check.before.checkIn, modes))
            } / ${P.starts(what, t)}. ${P.noNew}`
      if (check.ends === null) return P.save(what, t)
      const ended = W.what(check.ends.checkIn, modes)
      return `${
        check.ends.k === "at" ? P.ends(ended, t) : P.endsUnknown(ended)
      } / ${P.starts(what, t)}`
    }
    case "early": {
      return P.early(saidTime(check.after, now))
    }
    case "outside": {
      return P.outside
    }
    case "pastEnd": {
      return P.pastEnd(saidTime(check.until, now))
    }
    case "same": {
      return P.already
    }
    case "overlaps": {
      return P.overlaps(
        check.with.map(
          (k) =>
            `${whatOf(k, modes)} ${saidTime(k.from, now)}–${saidTime(k.until, now)}`
        )
      )
    }
    default: {
      return assertNever(check)
    }
  }
}

export const StartSheet = ({
  night,
  intent,
  what,
  world,
  reported,
  quick,
  initial,
  onSave,
  onCancel,
}: {
  /** The session theme it is drawn in: the person's theme's night, as Now is (C2139). */
  night: SessionThemeId
  /** What the start is for, or null: shut. Keyed by the screen on each opening, so read once. */
  intent: Intent | null
  /** What starts, by name. */
  what: string
  world: World
  reported: Reported | null
  /** The quick picks, in minutes back from now. */
  quick: ReadonlyArray<number>
  /** The time it opens on, when not the entry's start or now: a quick tap Clock couldn't save. */
  initial?: Minute
  /** Saves the start, and for an edit whether the report before keeps its end; a refusal's words, or null once kept. */
  onSave: (at: Minute, keepEnd: boolean) => string | null
  onCancel: () => void
}): JSX.Element => {
  const { now } = world
  const from = intent?.k === "edit" ? intent.checkIn.from : null
  // The time being chosen, and its day, from where the entry starts or from
  // now: a start said yesterday opens on yesterday, never on today's clock.
  // oxlint-disable-next-line owner-guard/no-mount-snapshot -- keyed by each opening: an edit buffer for the start it opened on
  const [value, setValue] = useState(() => inputOf(initial ?? from ?? now))
  // oxlint-disable-next-line owner-guard/no-mount-snapshot -- keyed by each opening: the day of the start it opened on
  const [day, setDay] = useState<Day>(() => dayOf(initial ?? from ?? now))
  const [refused, setRefused] = useState<string | null>(null)
  const [keepEnd, setKeepEnd] = useState(false)
  const at = minuteOfInput(value, day)
  const check: StartCheck | null =
    intent === null || at === null
      ? null
      : checkStart(intent, at, world, reported)
  // An edit to the start it already has changes nothing, and saves nothing.
  const unchanged = from !== null && at === from
  const ok = check?.k === "ok" && !unchanged
  // Moving an edit's start later, past an open report that ran up to it:
  // that report may keep its end, leaving the time between unsaid (#3937, B).
  const gapOf =
    check?.k === "ok" &&
    check.before !== null &&
    from !== null &&
    at !== null &&
    at > from
      ? check.before.checkIn
      : null
  const keeping = gapOf !== null && keepEnd
  const today = dayOf(now)
  return (
    <Sheet
      open={intent !== null}
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
    >
      <SheetContent
        side="bottom"
        data-scroll-intent
        data-theme={sessionThemeProps(night)["data-theme"]}
        style={sessionThemeProps(night).style}
        className={cn(
          sessionThemeProps(night).className,
          // scroll-intent: the time, its day, its quick picks and what saving does, read top to bottom; on a phone held sideways (780×390) they pass the screen's height (#3944)
          "max-h-[90dvh] overflow-y-auto rounded-t-3xl px-5 pt-6 pb-8"
        )}
      >
        <SheetHeader className="px-0 text-left">
          <p className="text-muted-foreground text-xs tracking-wide uppercase">
            {what}
          </p>
          <SheetTitle>
            {intent?.k === "edit" ? W.changeStart : W.whenStarted}
          </SheetTitle>
        </SheetHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (at === null || !ok) return
            setRefused(onSave(at, keeping))
          }}
        >
          <Label htmlFor="now-start">{W.started}</Label>
          <div className="flex gap-2" role="group" aria-label={W.whichDay}>
            {[today, today - 1].map((d) => (
              <Button
                key={d}
                type="button"
                variant={d === day ? "default" : "outline"}
                aria-pressed={d === day}
                className="h-11 min-w-0 flex-1"
                onClick={() => {
                  setRefused(null)
                  setDay(d)
                }}
              >
                {d === today ? W.today : W.yesterdayDay}
              </Button>
            ))}
          </div>
          <Input
            id="now-start"
            type="time"
            step={60}
            required
            value={value}
            onChange={(e) => {
              setRefused(null)
              setValue(e.target.value)
            }}
            className="h-12 text-lg"
          />
          <div className="flex flex-wrap gap-2">
            {quick.map((back) => (
              <Button
                key={back}
                type="button"
                variant="outline"
                className="h-11 min-w-0 flex-1"
                onClick={() => {
                  setRefused(null)
                  setValue(inputOf(now - back))
                  setDay(dayOf(now - back))
                }}
              >
                {back === 0 ? W.startNow : W.ago(back)}
              </Button>
            ))}
          </div>
          {gapOf !== null && from !== null && (
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                className="size-5"
                checked={keepEnd}
                onChange={(e) => setKeepEnd(e.target.checked)}
              />
              {W.keepEnd(
                W.what(gapOf, world.policy.modes),
                saidTime(from, now)
              )}
            </label>
          )}
          <p
            role="status"
            className={cn(
              "min-h-10 text-sm",
              ok ? "text-muted-foreground" : "text-destructive"
            )}
          >
            {refused ??
              (check === null || intent === null
                ? W.preview.outside
                : unchanged
                  ? W.preview.unchanged
                  : keeping && from !== null && at !== null
                    ? W.preview.gap(
                        saidTime(from, now),
                        saidTime(at, now),
                        what,
                        saidTime(at, now)
                      )
                    : previewOf(
                        check,
                        intent,
                        what,
                        from,
                        now,
                        world.policy.modes
                      ))}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11 min-w-0 flex-1"
              onClick={onCancel}
            >
              {W.cancel}
            </Button>
            <Button
              type="submit"
              className="h-11 min-w-0 flex-1"
              disabled={!ok}
            >
              {intent?.k === "edit" ? W.saveCorrection : W.saveFrom}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
