import type { JSX } from "react"
import { RunView } from "@rust-rounds/components/program-run"
import type { Ticket } from "@rust-rounds/lib/formats/week"
import { languageOf } from "@rust-rounds/lib/formats/week"
import { tscSpan } from "@rust-rounds/lib/tsc-view"
import { WEEK_WORDS as WORDS } from "@rust-rounds/lib/week-play/words"
import type { HeldWeek } from "@rust-rounds/lib/weeks"
import { runOf } from "@rust-rounds/lib/weeks"
import type { ProgramRun } from "@some-ui/program-proof"
import { LANGUAGE_FACTS } from "@some-ui/program-proof"
import type { CodeSpan } from "@some-ui/shared"
import { CodeCard } from "@some-ui/shared"

/** Where the program's card is underlined: at its first error. */
function markedIn(run: ProgramRun | null): Array<CodeSpan> | undefined {
  if (run?.outcome !== "compile-error") return undefined
  const span = "language" in run ? tscSpan(run.diagnostics) : run.span
  return span === null ? undefined : [span]
}

/** A ticket's program and what its compiler, and its run, did with it. */
export const TicketProgram = ({
  held,
  ticket,
  region = null,
}: {
  held: HeldWeek
  ticket: Ticket
  /** Names the parts for an essay's capture (RR31), as `RunView` does. */
  region?: string | null
}): JSX.Element => {
  const run = runOf(held, ticket)
  const language = languageOf(ticket)
  return (
    <>
      <div
        data-region={region === null ? undefined : `${region}:program`}
        className="min-w-0"
      >
        <CodeCard
          code={ticket.program}
          language={language}
          label={ticket.id}
          spans={markedIn(run)}
          appearance="code"
        />
      </div>
      <RunView
        run={run}
        program={ticket.program}
        appearance="code"
        none={held.ended.includes(ticket.id) ? WORDS.noRun : WORDS.noRunYet}
        silent={WORDS.silent(LANGUAGE_FACTS[language].compiler)}
        region={region}
      />
    </>
  )
}
