import type { FC } from "react"
import type { SessionFileFinding } from "@leetype/lib/leetype/session-file"

/** The content lint's findings on files kept, folded: none kept one from play. */
export const Findings: FC<{
  title: string
  findings: ReadonlyArray<SessionFileFinding>
}> = ({ title, findings }) =>
  findings.length === 0 ? null : (
    <details className="mt-1">
      <summary className="cursor-pointer text-muted-foreground">
        The content lint found something in {title}; it still plays
      </summary>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
        {findings.map((finding) => (
          <li key={`${finding.code} ${finding.screen} ${finding.message}`}>
            {finding.screen}: {finding.message}
          </li>
        ))}
      </ul>
    </details>
  )
