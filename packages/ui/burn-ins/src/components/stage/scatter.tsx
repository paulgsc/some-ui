import type { JSX } from "react"
import { Stamp } from "@burn-ins/components/stage/card"
import { TextLayer } from "@burn-ins/components/stage/text"
import { withAlpha, type Units } from "@burn-ins/components/stage/units"
import type { ScatterFrame } from "@burn-ins/lib/scatter"

/**
 * The scatter: its heading and axes, the points and then their names as
 * they appear, and the stamp. Each fades in by its own colours (C312).
 */
export const ScatterLayer = ({
  frame,
  units,
}: {
  frame: ScatterFrame
  units: Units
}): JSX.Element => (
  <>
    <TextLayer frame={frame.heading} units={units} />
    <TextLayer frame={frame.axes} units={units} />
    <Stamp stamp={frame.stamp} units={units} />
    <TextLayer
      frame={{
        panels: frame.dots.panels.map((p) => ({
          ...p,
          fill: withAlpha(p.fill, frame.dots.opacity),
          edge: withAlpha(p.edge, frame.dots.opacity),
        })),
        blocks: frame.names.blocks.map((b) => ({
          ...b,
          style: {
            ...b.style,
            colour: withAlpha(b.style.colour, frame.names.opacity),
          },
        })),
      }}
      units={units}
    />
  </>
)
