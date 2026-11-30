/** Time spent (ST4's quiet link, from ST9's log): per screen, most first. */
import type { JSX } from "react"
import { Button } from "@some-ui/shared"
import type { Dispatch } from "@soundbites/components/studio/parts"
import { WORDS } from "@soundbites/components/studio/parts"
import type { Project } from "@soundbites/lib/project/model"
import type { StudioState } from "@soundbites/lib/studio/state"
import { timeView } from "@soundbites/lib/studio/time-log"

export const TimeSpent = ({
  log,
  project,
  dispatch,
}: {
  log: Extract<StudioState["screen"], { kind: "time" }>["log"]
  project: Project
  dispatch: Dispatch
}): JSX.Element => {
  const rows = log === null ? [] : timeView(project, log)
  const total = rows.reduce((sum, row) => sum + row.ms, 0)
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-2xl font-extrabold">{WORDS.time.heading}</h2>
      {log !== null && rows.length === 0 && (
        <p className="text-muted-foreground text-sm">{WORDS.time.none}</p>
      )}
      {rows.length > 0 && (
        <>
          <p className="text-sm font-semibold">{WORDS.time.total(total)}</p>
          <ul className="flex flex-col gap-1 text-sm">
            {rows.map((row) => (
              <li key={row.name} className="flex justify-between gap-3">
                <span className="min-w-0">{row.name}</span>
                <span className="text-muted-foreground shrink-0">
                  {WORDS.time.spent(row.ms)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <Button variant="ghost" onClick={() => dispatch({ type: "quietBack" })}>
        {WORDS.time.back}
      </Button>
    </div>
  )
}
