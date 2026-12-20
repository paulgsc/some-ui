/**
 * The focus screen over the brief (RR34, #4056; `lib/week-play/focus`): say
 * a goal, then pick when the routine folds it in. The take is said on its
 * own line and goes home as soon as it ends (`lib/week-play/said-takes`);
 * Fold it in asks the routine for a cadence sooner than Monday.
 */
import type { JSX } from "react"
import { useSyncExternalStore } from "react"
import { CADENCES } from "@rust-rounds/lib/focus"
import type { FocusRuntime } from "@rust-rounds/lib/week-play/focus"
import type { SaidTakesRuntime } from "@rust-rounds/lib/week-play/said-takes"
import { focusLine } from "@rust-rounds/lib/week-play/said-takes"
import { WEEK_WORDS } from "@rust-rounds/lib/week-play/words"
import { Button, TakeItem } from "@some-ui/shared"
import type {
  BundleTakes,
  PatternTake,
  TakePatternSnapshot,
} from "@some-ui/voice-capture"
import { takeItemView } from "@some-ui/voice-capture"

const WORDS = WEEK_WORDS.focus

export const FocusScreen = ({
  focus,
  said,
  takes,
  onDesk,
  snapshot,
}: {
  focus: FocusRuntime
  said: SaidTakesRuntime
  takes: BundleTakes
  /** The week's takes on this phone. */
  onDesk: ReadonlyArray<PatternTake>
  snapshot: TakePatternSnapshot
}): JSX.Element | null => {
  const { draft } = useSyncExternalStore(focus.subscribe, focus.getSnapshot)
  if (draft === null) return null
  const line = focusLine(draft.week, draft.at)
  const view = takeItemView(snapshot, onDesk, line, takes.pattern.options)
  const recording = snapshot.take.kind !== "idle"
  const saidIt = view.current.length > 0
  return (
    <div className="flex flex-col gap-4">
      <header className="space-y-1">
        <h2 className="text-2xl font-extrabold">{WORDS.heading}</h2>
        <p className="text-muted-foreground">{WORDS.line}</p>
      </header>
      <TakeItem
        fullPage="phoneStorage"
        label={WORDS.say}
        view={view}
        onTap={() => said.tap({ kind: "focus", at: draft.at })}
        onPlay={(take) => takes.pattern.play(take)}
        onRedo={() => said.tap({ kind: "focus", at: draft.at })}
      />
      <fieldset className="flex flex-col gap-2" disabled={recording}>
        <legend className="mb-2 text-sm font-semibold">{WORDS.when}</legend>
        {CADENCES.map((cadence) => (
          <Button
            key={cadence}
            variant={draft.cadence === cadence ? "default" : "outline"}
            aria-pressed={draft.cadence === cadence}
            onClick={() => focus.dispatch({ type: "cadence", cadence })}
          >
            {WORDS.cadence[cadence]}
          </Button>
        ))}
      </fieldset>
      {!saidIt && (
        <p className="text-muted-foreground text-sm">{WORDS.sayFirst}</p>
      )}
      <Button
        size="lg"
        disabled={!saidIt || draft.cadence === null || recording}
        onClick={() => focus.dispatch({ type: "fold" })}
      >
        {WORDS.fold}
      </Button>
      <Button
        variant="outline"
        disabled={recording}
        onClick={() => focus.dispatch({ type: "close" })}
      >
        {WORDS.back}
      </Button>
    </div>
  )
}
