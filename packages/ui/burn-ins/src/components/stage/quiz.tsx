import type { JSX } from "react"
import { MonoCommand, Stamp } from "@burn-ins/components/stage/card"
import { TextLayer } from "@burn-ins/components/stage/text"
import {
  fadedBlock,
  withAlpha,
  type Units,
} from "@burn-ins/components/stage/units"
import type { QuizFrame } from "@burn-ins/lib/quiz"

/** The quiz card: its question, its code, each choice with its mark and note, the proof and the stamp. */
export const QuizLayer = ({
  frame,
  units,
}: {
  frame: QuizFrame
  units: Units
}): JSX.Element => {
  const { code, proof } = frame
  return (
    <>
      <TextLayer frame={frame.heading} units={units} />
      <Stamp stamp={frame.stamp} units={units} />
      {code === null ? null : (
        <>
          <TextLayer
            frame={{ panels: [code.window], blocks: [] }}
            units={units}
          />
          {code.lines.map((line) => (
            <MonoCommand
              key={line.y}
              at={line}
              type={code.type}
              opacity={1}
              units={units}
            />
          ))}
        </>
      )}
      {frame.choices.map((c) => (
        <TextLayer
          key={c.choice}
          frame={{
            panels: [
              {
                ...c.panel,
                fill: withAlpha(c.panel.fill, c.opacity),
                edge: withAlpha(c.panel.edge, c.opacity),
              },
            ],
            blocks: [
              ...c.blocks.map((b) => fadedBlock(b, c.opacity)),
              ...c.said.blocks.map((b) => fadedBlock(b, c.said.opacity)),
            ],
          }}
          units={units}
        />
      ))}
      {proof === null ? null : (
        <TextLayer
          frame={{
            panels: [],
            blocks: [fadedBlock(proof.block, proof.opacity)],
          }}
          units={units}
        />
      )}
    </>
  )
}
