import type { JSX } from "react"
import { CommandsBubble } from "@rust-rounds/components/commands-bubble"
import { CodePiece } from "@rust-rounds/components/rust-week/real-code"
import type { CommandsRuntime } from "@rust-rounds/lib/box-commands/runtime"
import type { Tour, WhatIf } from "@rust-rounds/lib/formats/week"
import { WEEK_WORDS } from "@rust-rounds/lib/week-play/words"

const ITEM = WEEK_WORDS.flow.exercise

/**
 * A tour's own part of its page (RR38, #4060): the decision it reads, then
 * each stop, what to see there over its code, with the code's commands for
 * the box.
 */
export const TourBody = ({
  tour,
  commands,
}: {
  tour: Tour
  commands: CommandsRuntime | null
}): JSX.Element => (
  <>
    <section className="bg-card flex flex-col gap-0.5 rounded-2xl p-3 text-sm">
      <p className="text-muted-foreground text-xs font-semibold">
        {ITEM.tour.decision}
      </p>
      <p className="font-semibold">{ITEM.tour.decisionName(tour.decision)}</p>
    </section>
    <ol className="flex flex-col gap-4">
      {tour.stops.map((stop, i) => (
        <li
          key={`${stop.code.repo}@${stop.code.commit}:${stop.code.path}:${stop.code.lines.join("-")}`}
          className="flex min-w-0 flex-col gap-2"
        >
          <p className="text-muted-foreground text-xs font-semibold">
            {ITEM.tour.stop(i + 1, tour.stops.length)}
          </p>
          <p>{stop.says}</p>
          <CodePiece excerpt={stop.code} commands={commands} />
        </li>
      ))}
    </ol>
  </>
)

/**
 * A what-if's own part of its page (RR38): its question, the patch at its
 * base, what shows the answer with its commands for the box, and, folded,
 * what happened when the routine ran it, for the owner to open once they
 * have guessed.
 */
export const WhatIfBody = ({
  whatIf,
  week,
  commands,
}: {
  whatIf: WhatIf
  /** The week's id, which names the what-if's checkout and branch on the box. */
  week: string
  commands: CommandsRuntime | null
}): JSX.Element => (
  <>
    <section className="bg-card flex flex-col gap-0.5 rounded-2xl p-3">
      <p className="text-muted-foreground text-xs font-semibold">
        {ITEM.whatIf.question}
      </p>
      <p className="font-semibold">{whatIf.question}</p>
    </section>
    <section className="flex min-w-0 flex-col gap-1">
      <h4 className="text-sm font-semibold">{ITEM.whatIf.patch}</h4>
      <p className="text-muted-foreground font-mono text-xs [overflow-wrap:anywhere]">
        {ITEM.whatIf.where(whatIf.repo, whatIf.base)}
      </p>
      <pre
        aria-label={ITEM.whatIf.patch}
        className="bg-muted rounded-md p-2 font-mono text-xs break-all whitespace-pre-wrap"
      >
        {whatIf.patch.replace(/\n+$/, "")}
      </pre>
    </section>
    <section className="flex min-w-0 flex-col gap-1">
      <h4 className="text-sm font-semibold">{ITEM.whatIf.run}</h4>
      <p className="font-mono text-xs [overflow-wrap:anywhere]">{whatIf.run}</p>
      {commands !== null && (
        <CommandsBubble
          commands={commands}
          target={{
            kind: "whatIf",
            week,
            repo: whatIf.repo,
            base: whatIf.base,
            name: whatIf.name,
            patch: whatIf.patch,
            run: whatIf.run,
          }}
        />
      )}
    </section>
    <details className="min-w-0 text-sm">
      <summary className="min-h-11 font-semibold">{ITEM.whatIf.ran}</summary>
      <p>{ITEM.whatIf.status(whatIf.ran.status)}</p>
      {whatIf.ran.tail !== "" && (
        <pre className="bg-muted rounded-md p-2 font-mono text-xs break-all whitespace-pre-wrap">
          {whatIf.ran.tail}
        </pre>
      )}
    </details>
  </>
)
