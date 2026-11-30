/**
 * Shape (STUDIO ST6): a Look, then a Voice plan, each plan a card saying
 * what it sets.
 */
import type { JSX } from "react"
import { cn } from "@some-ui/core-utils"
import { Button } from "@some-ui/shared"
import { LOOKS, VOICES } from "@some-ui/video-render"
import type { Dispatch } from "@soundbites/components/studio/parts"
import { WORDS } from "@soundbites/components/studio/parts"
import type { Project } from "@soundbites/lib/project/model"
import { latest } from "@soundbites/lib/project/model"
import type { StudioState } from "@soundbites/lib/studio/state"

type ShapeScreen = Extract<StudioState["screen"], { kind: "shape" }>

/**
 * One plan as a card: its name, and what it sets. Every card says what it
 * sets, chosen or not, and draws the same border, so a pick changes only
 * colours and no card moves under the thumb (HS1).
 */
const PlanCard = ({
  name,
  sets,
  chosen,
  now,
  onPick,
}: {
  name: string
  sets: string
  chosen: boolean
  now: boolean
  onPick: () => void
}): JSX.Element => (
  <button
    type="button"
    aria-pressed={chosen}
    onClick={onPick}
    className={cn(
      "focus-visible:ring-ring flex w-full flex-col gap-1 rounded-2xl border-2 px-4 py-3 text-left focus-visible:ring-2 focus-visible:outline-none",
      chosen ? "bg-card border-brand" : "border-border/60"
    )}
  >
    <span className="flex items-center gap-2">
      <span className="text-base font-extrabold">{name}</span>
      {now && (
        <span className="text-muted-foreground text-xs font-bold">
          {WORDS.shape.now}
        </span>
      )}
    </span>
    <span className="text-muted-foreground text-sm">{sets}</span>
  </button>
)

/**
 * Shape (STUDIO ST6): two steps, one question each, a few plans per
 * question, each saying what it sets.
 */
export const Shape = ({
  screen,
  project,
  dispatch,
}: {
  screen: ShapeScreen
  project: Project
  dispatch: Dispatch
}): JSX.Element => {
  const kept = latest(project).cutList
  const lookStep = screen.step === "look"
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-2xl font-extrabold text-balance">
        {lookStep ? WORDS.shape.lookQuestion : WORDS.shape.voiceQuestion}
      </h2>
      <div className="flex flex-col gap-2">
        {lookStep
          ? LOOKS.map((look) => (
              <PlanCard
                key={look}
                {...WORDS.shape.looks[look]}
                chosen={screen.look === look}
                now={kept.look === look}
                onPick={() => dispatch({ type: "lookPicked", look })}
              />
            ))
          : VOICES.map((voice) => (
              <PlanCard
                key={voice}
                {...WORDS.shape.voices[voice]}
                chosen={screen.voice === voice}
                now={kept.voice === voice}
                onPick={() => dispatch({ type: "voicePicked", voice })}
              />
            ))}
      </div>
      <p className="text-muted-foreground text-sm">{WORDS.judges}</p>
      <Button
        size="lg"
        onClick={() => dispatch({ type: lookStep ? "shapeNext" : "shapeKept" })}
      >
        {lookStep ? WORDS.shape.next : WORDS.shape.keep}
      </Button>
      <Button variant="ghost" onClick={() => dispatch({ type: "shapeBack" })}>
        {WORDS.shape.back}
      </Button>
    </div>
  )
}
