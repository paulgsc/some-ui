import type { CSSProperties, JSX } from "react"
import type { Units } from "@burn-ins/components/stage/units"
import type { TextFrame } from "@burn-ins/lib/journal"

/**
 * Each box's key: its corner, and how many before it in the frame share that
 * corner. Two panels can sit on one corner (a seat and the person in it), and
 * a key they shared would leave one behind when the other goes.
 */
const keysOf = (
  boxes: ReadonlyArray<{
    readonly box: { readonly x: number; readonly y: number }
  }>
): Array<string> => {
  const seen = new Map<string, number>()
  return boxes.map(({ box }) => {
    const at = `${box.x},${box.y}`
    const n = seen.get(at) ?? 0
    seen.set(at, n + 1)
    return n === 0 ? at : `${at}#${n}`
  })
}

/** A text burn-in's panels and blocks, each where the frame model set it. */
export const TextLayer = ({
  frame,
  units: { cq, placed },
}: {
  frame: TextFrame
  units: Units
}): JSX.Element => {
  const panelKeys = keysOf(frame.panels)
  const blockKeys = keysOf(frame.blocks)
  return (
    <>
      {frame.panels.map((p, i) => (
        <div
          key={panelKeys[i]}
          className="bi-panel"
          style={{
            ...placed(p.box),
            background: p.fill,
            border: `${cq(p.edgePx)} solid ${p.edge}`,
            borderRadius: cq(p.radiusPx),
          }}
        />
      ))}
      {frame.blocks.map((b, k) => {
        const style: CSSProperties = {
          ...placed(b.box),
          color: b.style.colour,
          fontFamily: b.style.family,
          fontWeight: b.style.weight,
          fontSize: cq(b.style.sizePx),
          lineHeight: cq(b.style.sizePx * b.style.lineHeight),
          textTransform: b.style.uppercase ? "uppercase" : "none",
        }
        return (
          <div key={blockKeys[k]} className="bi-text" style={style}>
            {b.rows.map((row, i) => (
              <div key={i}>{row}</div>
            ))}
          </div>
        )
      })}
    </>
  )
}
