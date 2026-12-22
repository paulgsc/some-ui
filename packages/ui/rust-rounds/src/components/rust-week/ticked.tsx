import type { JSX } from "react"
import { tickedRuns } from "@rust-rounds/lib/rustc-view"

/** The week's words, each backticked name drawn as code, without its ticks. */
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
