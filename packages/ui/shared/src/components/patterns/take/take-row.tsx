import type { JSX, ReactNode } from "react"
import { placeSaid, placeWhy } from "@some-ui/core-utils"
import type { TakeRowView } from "@some-ui/voice-capture"
import { isSoundless, placeOfTake, TAKE_WORDS } from "@some-ui/voice-capture"
import { Pause, Play } from "lucide-react"

import { cn } from "../../../lib/utils"
import { Button } from "../../ui/button"
import { Notice } from "../../ui/notice"
import { SameWidth } from "../../ui/same-width"

export type TakeRowProps = {
  /** One take as the pattern shows it: `takeItemView(...).current[i]`. */
  row: TakeRowView
  /** Plays the take, or stops it while it plays. */
  onPlay: () => void
  /** Records it again (D2); absent for a take that offers no Redo. */
  onRedo?: (() => void) | undefined
  /** Sets it aside (D3); absent for a take that offers no Let go. */
  onLetGo?: (() => void) | undefined
  /**
   * Opens My data on this record (MD4), offered while `row.canDelete`: the
   * screen never deletes a record in place.
   */
  onDelete?: (() => void) | undefined
  /** The screen's words about what the take answers, under its length. */
  children?: ReactNode
  /**
   * The screen's own action on this take, beside Redo and Let it go: the
   * pattern's named slot for an extra a screen keeps (Soundbites' "Replace
   * this one next", Studio's word fixing, ST24 #2322).
   */
  extra?: ReactNode
  className?: string
}

/**
 * One take: how long it is and where it is kept, since when once home
 * holds it (MIC3), Play and Stop, Redo, and Let it go. Let it go sets the
 * take aside (D3), which keeps it, so it asks nothing first. A take that
 * never left the phone under `send: "on-confirm"` (`row.unsent`) says so,
 * and offers Delete instead, which deletes it for good: the screen asks
 * first (`ConfirmSheet`), since that can't be undone. A take that is a
 * record home marks deletable offers Delete… instead (`row.canDelete`,
 * the pattern's `records: "delete-in-my-data"`), which opens My data on it
 * (MD4); one home deleted says when. One whose Play brought no audio says so
 * over the screen, and that it is on home when its audio left this phone, on
 * whichever page lists it.
 */
export const TakeRow = ({
  row,
  onPlay,
  onRedo,
  onLetGo,
  onDelete,
  children,
  extra,
  className,
}: TakeRowProps): JSX.Element => {
  const words = TAKE_WORDS
  const { take } = row
  const place = placeOfTake(take)
  const action = row.playing ? words.stop : words.play
  const letGo = row.unsent ? words.discard : words.letGo
  return (
    <li
      className={cn(
        "bg-card border-border/50 flex flex-col gap-2 rounded-2xl border p-3",
        className
      )}
    >
      {row.unplayable && (
        <Notice role="alert" tone="warning" dismissible>
          {isSoundless(take)
            ? words.unplayableSoundless
            : take.away === true
              ? words.unplayableAway
              : words.unplayable}
        </Notice>
      )}
      <div className="flex min-w-0 items-center gap-3">
        <Button
          type="button"
          size="icon"
          className="bg-brand text-brand-foreground hover:bg-brand/85 size-11 shrink-0 rounded-full"
          onClick={onPlay}
          disabled={!row.canPlay && !row.playing}
          aria-label={words.rowLabel(action, take.durationMs)}
        >
          {row.playing ? (
            <Pause className="size-4" aria-hidden="true" />
          ) : (
            <Play className="size-4" aria-hidden="true" />
          )}
        </Button>
        <div className="min-w-0 flex-1">
          {/* One line, cut short rather than wrapped: where it is kept
              changes as it goes home, and the row keeps its height (HS1). */}
          <p className="truncate text-sm font-medium">
            <span className="tabular-nums">
              {words.length(take.durationMs)}
            </span>
            {take.deleted !== undefined ? (
              <span className="text-muted-foreground">
                {" · "}
                {words.deleted(words.when(take.deleted))}
              </span>
            ) : (
              place !== null && (
                <span className="text-muted-foreground">
                  {" · "}
                  {placeSaid(place)}
                </span>
              )
            )}
          </p>
          {/* Two lines, the most a reason and its day take at 360px, in a font
              a tenth wider than usual too, kept while there is less to say, so
              the row keeps its height (HS1). */}
          {place !== null && (
            <p
              data-take-why
              className="text-muted-foreground line-clamp-2 min-h-8 text-xs"
            >
              {placeWhy(place, words.day)}
            </p>
          )}
          {children !== undefined && (
            <div className="text-muted-foreground truncate text-xs">
              {children}
            </div>
          )}
        </div>
      </div>
      {(onRedo !== undefined ||
        onLetGo !== undefined ||
        onDelete !== undefined ||
        extra !== undefined) && (
        <div className="flex flex-wrap items-center justify-end gap-1">
          {extra}
          {onRedo !== undefined && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onRedo}
              disabled={!row.canRedo}
              aria-label={words.rowLabel(words.redo, take.durationMs)}
            >
              {words.redo}
            </Button>
          )}
          {onLetGo !== undefined && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              onClick={onLetGo}
              disabled={!row.canLetGo}
              aria-label={words.rowLabel(letGo, take.durationMs)}
            >
              {/* "Let it go" or "Delete" as the take leaves the phone: one
                  width, so Redo beside it stays put (HS1). */}
              <SameWidth every={[words.letGo, words.discard]}>
                {letGo}
              </SameWidth>
            </Button>
          )}
          {onDelete !== undefined && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              onClick={onDelete}
              disabled={!row.canDelete}
              aria-label={words.rowLabel(words.deleteRecord, take.durationMs)}
            >
              {words.deleteRecord}
            </Button>
          )}
        </div>
      )}
    </li>
  )
}
