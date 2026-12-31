import type { JSX } from "react"

/** A message in stretches, each `ticked` one a backticked name kept with its ticks. */
type TickedRun = { readonly text: string; readonly ticked: boolean }

/**
 * `text` split at its backticked names (`Vec<Ride>`), so they can be drawn as
 * code; joining the runs gives `text` back.
 * Not video-render's `codeSpans`: that lives with the essay's frame model,
 * which the phone's build leaves out (`check:bundle-paths`, mobile).
 */
export function tickedRuns(text: string): ReadonlyArray<TickedRun> {
  return text
    .split(/(`[^`]+`)/)
    .filter((piece) => piece !== "")
    .map((piece) => ({
      text: piece,
      ticked: piece.length > 2 && piece.startsWith("`") && piece.endsWith("`"),
    }))
}

/** Words, each backticked name drawn as code, without its ticks. */
export const Ticked = ({ text }: { text: string }): JSX.Element => (
  <>
    {tickedRuns(text).map((run, at) =>
      run.ticked ? (
        // oxlint-disable-next-line react/no-array-index-key
        <code key={at} className="font-mono text-[0.9em]">
          {run.text.slice(1, -1)}
        </code>
      ) : (
        run.text
      )
    )}
  </>
)
