import type { JSX } from "react"
import { Stamp } from "@burn-ins/components/stage/card"
import { TextLayer } from "@burn-ins/components/stage/text"
import { withAlpha, type Units } from "@burn-ins/components/stage/units"
import type { StatPairFrame } from "@burn-ins/lib/stat-pair"

/** The stat pair: its heading, each number and the line as they appear, and the stamp. */
export const StatPairLayer = ({
  frame,
  units,
}: {
  frame: StatPairFrame
  units: Units
}): JSX.Element => (
  <>
    <TextLayer frame={frame.heading} units={units} />
    <Stamp stamp={frame.stamp} units={units} />
    {frame.items.map((it) => (
      <TextLayer
        key={it.item}
        frame={{
          panels: [],
          blocks: it.blocks.map((b) => ({
            ...b,
            style: {
              ...b.style,
              colour: withAlpha(b.style.colour, it.opacity),
            },
          })),
        }}
        units={units}
      />
    ))}
  </>
)
