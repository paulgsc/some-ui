/**
 * Switch activity (#3938): start something else, keeping the place. It
 * names what is under way, keeps its place unless the owner changes it, and
 * offers every task under that place, the one under way off. Nothing is
 * proposed but what the owner opened it with (a guess reviewed): an
 * unrelated forecast is never taken for them. Choosing a task hands its
 * start to the start sheet; Cancel writes nothing.
 */
import type { JSX } from "react"
import { useState } from "react"
import { cn } from "@some-ui/core-utils"
import {
  Button,
  CardLink,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@some-ui/shared"
import type { SessionThemeId } from "@some-ui/styles/theme"
import { sessionThemeProps } from "@some-ui/styles/theme"

import type { ModeTree, Place, Task } from "@/lib/clock/modes"
import { placeOf } from "@/lib/clock/modes"
import { placeAllowed } from "@/lib/clock/now-say"
import type { SensedPlace } from "@/lib/clock/sensors"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { ModeGlyph } from "./glyphs"

const W = CLOCK_WORDS.now
export const SwitchSheet = ({
  modes,
  night,
  open,
  current,
  currentTask,
  place: initialPlace,
  placeNow,
  onChoose,
  onCancel,
}: {
  modes: ModeTree
  /** The session theme it is drawn in: the person's theme's night, as Now is (C2139). */
  night: SessionThemeId
  open: boolean
  /** What is under way, by name. */
  current: string
  /** Its task, when it has one: not offered again. */
  currentTask: Task | null
  /** The place it keeps. Keyed by the screen on each opening, so read once. */
  place: Place
  placeNow: SensedPlace | null
  onChoose: (task: Task) => void
  onCancel: () => void
}): JSX.Element => {
  // oxlint-disable-next-line owner-guard/no-mount-snapshot -- keyed by each opening: the place chosen in this sheet
  const [place, setPlace] = useState<Place>(initialPlace)
  const [choosingPlace, setChoosingPlace] = useState(false)
  const tasks = modes.tasks.filter((t) => placeOf(t) === place)
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onCancel()
      }}
    >
      <SheetContent
        side="bottom"
        data-scroll-intent
        data-theme={sessionThemeProps(night)["data-theme"]}
        style={sessionThemeProps(night).style}
        className={cn(
          sessionThemeProps(night).className,
          // scroll-intent: every task at a place, read top to bottom
          "max-h-[85dvh] overflow-y-auto rounded-t-3xl px-5 pt-6 pb-8"
        )}
      >
        <SheetHeader className="px-0 text-left">
          <p className="text-muted-foreground text-xs tracking-wide uppercase">
            {W.startOther}
          </p>
          <SheetTitle>{W.switchActivity}</SheetTitle>
        </SheetHeader>
        <p className="text-sm">
          {W.current(current, W.layer(initialPlace, "place", modes))}
        </p>
        <div className="my-3 flex items-center justify-between gap-2">
          <span className="text-sm font-semibold">
            {W.placeIs(W.layer(place, "place", modes))}
          </span>
          <Button
            variant="link"
            className="h-11 px-0"
            onClick={() => setChoosingPlace(!choosingPlace)}
          >
            {choosingPlace ? W.keepPlace : W.changePlace}
          </Button>
        </div>
        {choosingPlace ? (
          <div className="grid grid-cols-2 gap-2">
            {modes.ringOf(null).map((p) => {
              const allowed = placeAllowed(p, placeNow)
              return (
                <button
                  key={p}
                  type="button"
                  disabled={!allowed}
                  aria-pressed={p === place}
                  onClick={() => {
                    // The ring of places holds only places.
                    setPlace(placeOf(p))
                    setChoosingPlace(false)
                  }}
                  className={cn(
                    "flex min-h-12 items-center gap-2 rounded-xl border px-3 text-left text-sm",
                    p === place && "border-foreground",
                    !allowed && "opacity-50"
                  )}
                >
                  <span aria-hidden className="contents">
                    <ModeGlyph
                      mode={p}
                      modes={modes}
                      className="size-5 shrink-0"
                    />
                  </span>
                  {W.layer(p, "place", modes)}
                </button>
              )
            })}
          </div>
        ) : (
          <>
            <p className="text-muted-foreground mb-2 text-xs tracking-wide uppercase">
              {W.doingNext}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {tasks.map((t) => (
                // Each opens its task's start sheet: a card that opens
                // something is a CardLink (#3234, CDL1).
                <CardLink
                  asChild
                  key={t}
                  className={cn(
                    "min-h-12 gap-2 px-3 py-2 text-sm",
                    t === currentTask && "opacity-50"
                  )}
                >
                  <button
                    type="button"
                    disabled={t === currentTask}
                    onClick={() => onChoose(t)}
                  >
                    <span aria-hidden className="contents">
                      <ModeGlyph
                        mode={t}
                        modes={modes}
                        className="size-5 shrink-0"
                      />
                    </span>
                    <span className="min-w-0">
                      {CLOCK_WORDS.dial.mode(t, modes)}
                    </span>
                  </button>
                </CardLink>
              ))}
            </div>
          </>
        )}
        <Button
          variant="outline"
          className="mt-4 h-11 w-full"
          onClick={onCancel}
        >
          {W.cancel}
        </Button>
      </SheetContent>
    </Sheet>
  )
}
