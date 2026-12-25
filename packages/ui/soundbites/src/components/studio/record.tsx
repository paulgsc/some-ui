/**
 * Record (STUDIO ST4): one scene at a time, its point in large type, and one
 * button to say it, turned by Previous and Keep and next or by a swipe (the
 * shared pager, GES5).
 */
import type { JSX } from "react"
import { useSyncExternalStore } from "react"
import { cn } from "@some-ui/core-utils"
import {
  Button,
  Notice,
  RefusalNotice,
  TakeButton,
  TakeRow,
  toPage,
  usePager,
} from "@some-ui/shared"
import type { Dispatch } from "@soundbites/components/studio/parts"
import { WORDS } from "@soundbites/components/studio/parts"
import { homeHeld, homeLacks } from "@soundbites/lib/home-held"
import { lengthFor } from "@soundbites/lib/project/script"
import { isSettled } from "@soundbites/lib/studio/selectors"
import type { StudioState } from "@soundbites/lib/studio/state"
import type { RecordView } from "@soundbites/lib/studio/view"
import { recordTake } from "@soundbites/lib/studio/view"

/**
 * The scene's length as it stands, and a take's: the count while recording,
 * the take and a breath once there is one, how long a take may run before.
 */
function lengthLine(view: RecordView, state: StudioState): string {
  const { activity } = state
  if (activity.kind === "recording")
    return WORDS.record.elapsed(activity.elapsed, activity.capMs)
  if (view.take !== null)
    return WORDS.record.runsWith(lengthFor(view.shot, view.take.durationMs))
  return WORDS.record.runs(view.shot.durationMs, view.capMs)
}

export const Record = ({
  state,
  view,
  dispatch,
}: {
  state: StudioState
  view: RecordView
  dispatch: Dispatch
}): JSX.Element => {
  const { activity } = state
  const recording = activity.kind === "recording"
  const settled = isSettled(activity)
  const taken = view.take !== null && settled
  const keep = view.cut?.keep ?? []
  // The take pattern's parts: the button (a tap records the scene, or
  // records it again: "Again" adds a take, which becomes the chosen one),
  // and the chosen take as a row.
  // Read so home's word on a take's sound, said again, draws its row again.
  useSyncExternalStore(homeHeld.subscribe, homeHeld.getSnapshot)
  const take = recordTake(state, view, homeLacks)
  const { attach, offset, dragging } = usePager({
    canPrev: view.n > 1,
    canNext: taken && !view.last,
    held: !settled,
    onPage: (to) => dispatch({ type: "sceneSwiped", to }),
  })
  return (
    <section
      ref={attach}
      aria-label={WORDS.record.sceneOf(view.n, view.of)}
      className={cn(
        "flex flex-col gap-3",
        !dragging && "transition-transform duration-200 ease-out"
      )}
      style={
        offset === 0 ? undefined : { transform: `translateX(${offset}px)` }
      }
    >
      <div className="text-muted-foreground flex items-center justify-between gap-2 text-[11px] font-bold tracking-wider uppercase">
        <span>{WORDS.record.sceneOf(view.n, view.of)}</span>
        {view.n > 1 && (
          <Button
            variant="link"
            size="sm"
            className="h-auto px-0 text-xs normal-case"
            disabled={!settled}
            onClick={() => dispatch({ type: "previousPressed" })}
          >
            {WORDS.record.previous}
          </Button>
        )}
      </div>
      {view.cut !== null && (
        <p className="text-muted-foreground text-sm">
          {WORDS.record.onScreen(view.cut.artifact)}
        </p>
      )}
      {view.cut !== null && (
        <p className="text-brand text-xs font-bold tracking-wide uppercase">
          {view.cut.voice === "read" ? WORDS.record.read : WORDS.record.adLib}
        </p>
      )}
      <p className="text-2xl leading-snug font-extrabold text-balance">
        {view.cut?.prompt ?? view.shot.id}
      </p>
      {view.note !== null && (
        <p className="border-brand bg-brand/10 rounded-xl border-l-4 px-3 py-2 text-sm">
          <span className="font-bold">{WORDS.record.claudeNote}: </span>
          {view.note.text}
        </p>
      )}
      {keep.length > 0 && (
        <details className="border-border/60 rounded-xl border px-3 py-2 text-sm">
          <summary className="cursor-pointer font-semibold">
            {WORDS.record.mustStayTrue(keep.length)}
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {keep.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </details>
      )}
      <div className="flex justify-center">
        <TakeButton
          view={take.button}
          onTap={() => dispatch({ type: "recordPressed" })}
        />
      </div>
      {take.row !== null && (
        <ul>
          <TakeRow
            row={take.row}
            onPlay={() => dispatch({ type: "playPressed" })}
            // The row's `extra` slot is where ST24's word fixing goes
            // (#2322): hear the take with its words lit, and fix them.
          />
        </ul>
      )}
      {view.take !== null && (
        // Wraps: on the narrowest phone the last scene's label is long.
        // `whitespace-normal`, not `text-wrap`: the button's own
        // `whitespace-nowrap` is a shorthand that resets text-wrap, and
        // wins in the cascade. Held while a take is under way (HS1).
        <Button
          className="h-auto min-h-10 whitespace-normal"
          disabled={!taken}
          onClick={() => dispatch({ type: "keepNextPressed" })}
        >
          {view.last ? WORDS.record.keepLast : WORDS.record.keepNext}
        </Button>
      )}
      {/* The figure, one line on every phone: each thing it says is short
          enough, and it never wraps, so a take started or kept moves
          nothing below it (HS1). */}
      <p className="truncate text-center font-mono text-sm tabular-nums">
        {lengthLine(view, state)}
      </p>
      <Button
        variant="link"
        size="sm"
        className="self-center"
        disabled={!recording}
        onClick={() => dispatch({ type: "discardPressed" })}
      >
        {WORDS.record.throwAway}
      </Button>
      <Button
        variant="ghost"
        className="self-center"
        onClick={() => dispatch({ type: "doneForNowPressed" })}
      >
        {WORDS.record.doneForNow}
      </Button>
      {state.notice !== "" && (
        <Notice
          key={state.notice}
          onDismiss={() =>
            dispatch({ type: "noticeDismissed", what: "notice" })
          }
        >
          {state.notice}
        </Notice>
      )}
      {state.blocked === "full" && activity.kind === "idle" && (
        <RefusalNotice
          refusal={toPage(WORDS.record.blocked("full"), "phoneStorage")}
          onDismiss={() =>
            dispatch({ type: "noticeDismissed", what: "blocked" })
          }
        />
      )}
      {state.blocked !== null &&
        state.blocked !== "full" &&
        activity.kind === "idle" && (
          <Notice
            key={state.blocked}
            tone="danger"
            onDismiss={() =>
              dispatch({ type: "noticeDismissed", what: "blocked" })
            }
          >
            {WORDS.record.blocked(state.blocked)}
          </Notice>
        )}
    </section>
  )
}
