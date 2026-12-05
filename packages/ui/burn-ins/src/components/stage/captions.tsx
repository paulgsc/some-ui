import type { CSSProperties, JSX } from "react"
import { TextLayer } from "@burn-ins/components/stage/text"
import { withAlpha, type Units } from "@burn-ins/components/stage/units"
import type { CaptionFrame } from "@burn-ins/lib/captions/frame"
import { popLook } from "@burn-ins/lib/captions/frame"
import type { CaptionTheme } from "@burn-ins/lib/captions/theme"

type FrameWord = Extract<
  CaptionFrame,
  { caption: number }
>["rows"][number][number]

/**
 * A word's colour: still to come, in the look's dim colour if it has one;
 * said, in its feeling's tint if it carries one; being said, in the
 * highlight when the look lights it; otherwise the look's text colour.
 */
function colourOf(word: FrameWord, theme: CaptionTheme): string {
  const { colours, effects } = theme
  if (word.state === "ahead" && colours.ahead !== undefined)
    return colours.ahead
  if (word.state !== "ahead" && word.tint !== undefined) return word.tint
  return effects.highlight && word.state === "now"
    ? colours.highlight
    : colours.text
}

/** A caption as the frame model puts it up, in its look sized for the frame. */
export const Caption = ({
  frame,
  theme,
  units: { cq, placed },
}: {
  frame: Extract<CaptionFrame, { caption: number }>
  theme: CaptionTheme
  units: Units
}): JSX.Element => {
  const { font, colours, plate } = theme
  const chip = frame.layout.chip
  const text: CSSProperties = {
    fontFamily: font.family,
    fontWeight: font.weight,
    fontSize: cq(frame.layout.fontPx),
    lineHeight: cq(frame.layout.lineHeightPx),
    letterSpacing: `${font.letterSpacingEm}em`,
    textTransform: font.uppercase ? "uppercase" : "none",
  }
  const plateStyle: CSSProperties =
    plate === null
      ? {}
      : {
          background: withAlpha(plate.colour, plate.opacity),
          borderRadius: cq(plate.radiusPx),
          padding: `${cq(plate.padYPx)} ${cq(plate.padXPx)}`,
        }
  return (
    <>
      {chip === undefined ? null : (
        <TextLayer
          frame={{
            panels: [
              {
                box: chip.box,
                fill: chip.ground,
                edge: "transparent",
                edgePx: 0,
                radiusPx: chip.radiusPx,
              },
            ],
            blocks: [chip.name],
          }}
          units={{ cq, placed }}
        />
      )}
      <div className="cap-block" style={placed(frame.layout.box)}>
        <div style={{ ...text, ...plateStyle }}>
          {frame.rows.map((row) => (
            <div key={row[0]?.startMs} className="cap-row">
              {row.map((word, w) => {
                const look = popLook(word.pop)
                const style: CSSProperties = {
                  color: colourOf(word, theme),
                  opacity: look.opacity,
                  transform: `scale(${look.scale.toFixed(4)})`,
                  ...(theme.strokePx > 0
                    ? {
                        WebkitTextStroke: `${cq(theme.strokePx)} ${colours.stroke}`,
                      }
                    : {}),
                }
                return (
                  <span key={word.startMs}>
                    {w > 0 ? " " : null}
                    <span
                      className="cap-word"
                      data-state={word.state}
                      style={style}
                    >
                      {word.text}
                    </span>
                  </span>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
