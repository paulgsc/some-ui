import type { JSX } from "react"
import { CommandsBubble } from "@rust-rounds/components/commands-bubble"
import type { CommandsRuntime } from "@rust-rounds/lib/box-commands/runtime"
import type { CodeExcerpt, Ticket } from "@rust-rounds/lib/formats/week"
import { codeLanguageOf } from "@rust-rounds/lib/week-play/code"
import { WEEK_WORDS } from "@rust-rounds/lib/week-play/words"
import { CodeCard } from "@some-ui/shared"

const CODE = WEEK_WORDS.flow.code

/**
 * A ticket's real code (RR32, #4054), each piece on the code card at its own
 * line numbers, under where it is: the repository, the file, the lines and
 * the commit it was read at, with its commands for the owner's box (RR37). Nothing when the ticket reads none.
 */
export const RealCode = ({
  ticket,
  commands,
}: {
  ticket: Ticket
  /** Copies each piece's commands for the owner's box (RR37), where the phone can copy. */
  commands: CommandsRuntime | null
}): JSX.Element | null => {
  const code = ticket.code ?? []
  if (code.length === 0) return null
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h3 className="text-sm font-semibold">{CODE.head}</h3>
      <p className="text-muted-foreground text-xs">{CODE.line}</p>
      {code.map((excerpt) => (
        <CodePiece
          key={`${excerpt.commit}:${excerpt.path}:${excerpt.lines.join("-")}`}
          excerpt={excerpt}
          commands={commands}
        />
      ))}
    </section>
  )
}

/**
 * One piece of real code on the code card, at its own line numbers, under
 * where it is, with its commands for the owner's box (RR37): a ticket's
 * code, or a tour's stop (RR38).
 */
export const CodePiece = ({
  excerpt,
  commands,
}: {
  excerpt: CodeExcerpt
  commands: CommandsRuntime | null
}): JSX.Element => {
  const where = CODE.where(
    excerpt.repo,
    excerpt.path,
    excerpt.lines,
    excerpt.commit
  )
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p className="text-muted-foreground font-mono text-xs [overflow-wrap:anywhere]">
        {where}
      </p>
      <CodeCard
        code={excerpt.text}
        language={codeLanguageOf(excerpt.path)}
        firstLine={excerpt.lines[0]}
        label={where}
        appearance="code"
      />
      {commands !== null && (
        <CommandsBubble
          commands={commands}
          target={{ kind: "code", ref: excerpt }}
        />
      )}
    </div>
  )
}
