/** History (ST4's quiet link): every version of the video, newest first. */
import type { JSX } from "react"
import { Button } from "@some-ui/shared"
import type { Dispatch } from "@soundbites/components/studio/parts"
import { WORDS } from "@soundbites/components/studio/parts"
import type { Project } from "@soundbites/lib/project/model"
import { historyView } from "@soundbites/lib/studio/view"

export const History = ({
  project,
  dispatch,
}: {
  project: Project
  dispatch: Dispatch
}): JSX.Element => (
  <div className="flex flex-col gap-3">
    <h2 className="text-2xl font-extrabold">{WORDS.history.heading}</h2>
    <ol className="flex flex-col gap-2">
      {historyView(project).map((row) => (
        <li
          key={row.rev}
          className="border-border/60 rounded-2xl border px-4 py-2.5"
        >
          <span className="text-muted-foreground block text-xs">
            {WORDS.history.line(row.rev, row.who)}
          </span>
          <span className="block text-sm">{row.message}</span>
        </li>
      ))}
    </ol>
    <Button variant="ghost" onClick={() => dispatch({ type: "quietBack" })}>
      {WORDS.history.back}
    </Button>
  </div>
)
