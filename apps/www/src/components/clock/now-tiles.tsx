/**
 * Now's path as tiles (#3938): one per layer of the task's path in the
 * modes tree, each with its glyph, its name and where it came from (sensed,
 * Clock's guess, the owner's change, or said). A tile tapped opens the layer
 * sheet, which offers only the ring under the layers before it
 * (`lib/clock/now-say`); a place away from the one sensed is offered but off
 * (C2133). It draws; the screen keeps the proposal.
 */
import type { JSX } from "react"
import { cn } from "@some-ui/core-utils"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@some-ui/shared"
import type { SessionThemeId } from "@some-ui/styles/theme"
import { sessionThemeProps } from "@some-ui/styles/theme"

import type { Mode, ModeTree, Task } from "@/lib/clock/modes"
import type { Layer } from "@/lib/clock/now-say"
import { choicesAt, placeAllowed } from "@/lib/clock/now-say"
import type { SensedPlace } from "@/lib/clock/sensors"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { ModeGlyph } from "./glyphs"

const W = CLOCK_WORDS.now

export const Tiles = ({
  modes,
  layers,
  held,
  onLayer,
}: {
  modes: ModeTree
  layers: ReadonlyArray<Layer>
  /**
   * Where what is under way came from, in words ("You said", "Recorded by
   * the app", a shift): the tiles are then words, not buttons, each saying
   * it. Null: Clock's proposal, each tile with its own source.
   */
  held: string | null
  onLayer: (i: number) => void
}): JSX.Element => (
  <div
    className={cn(
      "grid gap-2",
      layers.length === 1
        ? "grid-cols-1"
        : layers.length === 2
          ? "grid-cols-2"
          : layers.length === 3
            ? "grid-cols-3"
            : "grid-cols-2"
    )}
  >
    {layers.map((layer, i) => {
      const role = W.role[layer.role]
      const name = W.layer(layer.mode, layer.role, modes)
      const said = held !== null
      const source = held ?? W.source[layer.source]
      const body = (
        <>
          <span className="text-muted-foreground text-xs">{role}</span>
          <span aria-hidden className="contents">
            <ModeGlyph mode={layer.mode} modes={modes} className="size-7" />
          </span>
          <strong className="text-sm leading-tight font-semibold">
            {name}
          </strong>
          <small
            className={cn(
              "text-xs",
              layer.source === "guessed" && !said
                ? "text-muted-foreground italic"
                : "text-muted-foreground"
            )}
          >
            {source}
          </small>
        </>
      )
      const shape =
        "flex min-h-28 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border px-2 py-3 text-center"
      return said ? (
        <div
          // A place that is its own task (the car) is two layers of one mode.
          key={`${layer.role} ${layer.mode}`}
          className={cn(shape, "border-border")}
          aria-label={W.tile(role, name, source)}
          role="group"
        >
          {body}
        </div>
      ) : (
        <button
          key={`${layer.role} ${layer.mode}`}
          type="button"
          aria-label={W.tile(role, name, source)}
          onClick={() => onLayer(i)}
          className={cn(
            shape,
            layer.source === "guessed"
              ? "border-dashed"
              : "border-solid border-foreground/40"
          )}
        >
          {body}
        </button>
      )
    })}
  </div>
)

/** The sheet that changes one layer: the ring under the layers kept before it. */
export const LayerSheet = ({
  modes,
  night,
  task,
  layer,
  index,
  placeNow,
  onPick,
  onCancel,
}: {
  modes: ModeTree
  /** The session theme it is drawn in: the person's theme's night, as Now is (C2139). */
  night: SessionThemeId
  task: Task
  /** The layer being changed, or null: the sheet is shut. */
  layer: Layer | null
  index: number
  placeNow: SensedPlace | null
  onPick: (mode: Mode) => void
  onCancel: () => void
}): JSX.Element => (
  <Sheet
    open={layer !== null}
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
        // scroll-intent: a ring of up to twelve choices, read top to bottom
        "max-h-[85dvh] overflow-y-auto rounded-t-3xl px-5 pt-6 pb-8"
      )}
    >
      <SheetHeader className="px-0 text-left">
        <p className="text-muted-foreground text-xs tracking-wide uppercase">
          {W.changeOnly}
        </p>
        <SheetTitle>
          {layer === null ? "" : W.change(W.role[layer.role])}
        </SheetTitle>
      </SheetHeader>
      {layer !== null && (
        <>
          <p className="text-muted-foreground mb-3 text-sm">
            {W.keepsBefore(index === 0)}
          </p>
          {index === 0 && placeNow !== null && (
            <p className="text-muted-foreground mb-3 text-sm">
              {W.sensedNow(placeNow)}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            {choicesAt(task, index, modes).map((mode) => {
              const allowed = index > 0 || placeAllowed(mode, placeNow)
              return (
                <button
                  key={mode}
                  type="button"
                  disabled={!allowed}
                  aria-pressed={mode === layer.mode}
                  onClick={() => onPick(mode)}
                  className={cn(
                    "flex min-h-12 items-center gap-2 rounded-xl border px-3 text-left text-sm",
                    mode === layer.mode && "border-foreground",
                    !allowed && "opacity-50"
                  )}
                >
                  <span aria-hidden className="contents">
                    <ModeGlyph
                      mode={mode}
                      modes={modes}
                      className="size-5 shrink-0"
                    />
                  </span>
                  <span className="min-w-0">
                    {W.layer(mode, layer.role, modes)}
                  </span>
                </button>
              )
            })}
          </div>
          {index === 0 && placeNow !== null && (
            <p className="text-muted-foreground mt-3 text-xs">
              {W.elsewhere(placeNow)}
            </p>
          )}
        </>
      )}
    </SheetContent>
  </Sheet>
)
