import type { JSX } from "react"
import { assertNever } from "@some-ui/core-utils"
import { briefWait } from "@some-ui/intent-kit"
import type { ReadingBlock } from "@some-ui/interview-week/reading"
import { CodeCard, Ticked, WaitingNotice } from "@some-ui/shared"
import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"

import { hasAudience } from "@/lib/build-profile"
import type { QueryOutcome } from "@/lib/query-outcome"
import { matchQueryOutcome, queryOutcome } from "@/lib/query-outcome"
import { READINGS_WORDS } from "@/lib/readings"
import type { Written } from "@/lib/readings/asked"
import { askedReadingQuery } from "@/lib/readings/queries"

import { Unanswered } from "."

const ASKING = briefWait(READINGS_WORDS.askingAsked, 10_000)

const Block = ({ block }: { block: ReadingBlock }): JSX.Element => {
  switch (block.kind) {
    case "heading": {
      return (
        <h2 className="mt-3 text-lg font-semibold">
          <Ticked text={block.text} />
        </h2>
      )
    }
    case "text": {
      return (
        <p>
          <Ticked text={block.text} />
        </p>
      )
    }
    case "item": {
      return (
        <ul className="list-disc pl-8">
          <li>
            <Ticked text={block.text} />
          </li>
        </ul>
      )
    }
    case "definition": {
      return (
        <p>
          <dfn className="font-semibold not-italic">
            <Ticked text={block.term} />.
          </dfn>{" "}
          <Ticked text={block.text} />
        </p>
      )
    }
    case "law": {
      return (
        <p className="border-brand border-l-4 pl-3 font-medium">
          <Ticked text={block.text} />
        </p>
      )
    }
    case "code": {
      const isSilent = block.outcome === "prints" && block.output === ""
      return (
        <figure className="flex min-w-0 flex-col gap-2">
          <CodeCard
            code={block.text}
            language={block.language}
            label={READINGS_WORDS.program}
            appearance="code"
          />
          <figcaption className="text-muted-foreground text-sm">
            {isSilent
              ? READINGS_WORDS.silent
              : READINGS_WORDS.outcomes[block.outcome]}
          </figcaption>
          {!isSilent && (
            <pre className="bg-muted overflow-x-auto rounded-md px-3 py-2 font-mono text-sm">
              {block.output}
            </pre>
          )}
        </figure>
      )
    }
    case "source": {
      return (
        <figure className="flex flex-col gap-1 border-l-2 pl-3">
          <blockquote>{block.says}</blockquote>
          <figcaption className="text-sm">
            <a
              href={block.url}
              target="_blank"
              rel="noreferrer"
              className="text-muted-foreground underline underline-offset-4"
            >
              {READINGS_WORDS.from(block.version)}
            </a>
          </figcaption>
        </figure>
      )
    }
    default: {
      return assertNever(block)
    }
  }
}

const Page = ({
  page: { title, covers, blocks },
}: {
  page: Written["page"]
}): JSX.Element => (
  <>
    <header className="space-y-1">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-muted-foreground text-sm">{covers}</p>
    </header>
    {blocks.map((block, at) => (
      // A reading never changes, so its place names a block.
      // oxlint-disable-next-line react/no-array-index-key
      <Block key={at} block={block} />
    ))}
  </>
)

const Came = ({
  outcome,
}: {
  outcome: QueryOutcome<Written | "unreadable" | null>
}): JSX.Element | null =>
  matchQueryOutcome(outcome, {
    pending: () => null,
    failed: (_error, retry) => (
      <Unanswered says={READINGS_WORDS.away} onAgain={retry} />
    ),
    ready: (reading) =>
      reading === null ? (
        <p>{READINGS_WORDS.gone}</p>
      ) : reading === "unreadable" ? (
        <p>{READINGS_WORDS.unreadable}</p>
      ) : (
        <Page page={reading.page} />
      ),
  })

/** A reading asked for in Quickfire, whole (#4697). */
export const ReadingPage = ({ name }: { name: string }): JSX.Element => {
  const outcome = queryOutcome(useQuery(askedReadingQuery(name)))
  return (
    <article className="flex max-w-3xl flex-col gap-4 leading-relaxed [overflow-wrap:anywhere]">
      {hasAudience("lan") && (
        <Link
          to="/readings"
          className="text-muted-foreground self-start text-sm underline underline-offset-4"
        >
          {READINGS_WORDS.back}
        </Link>
      )}
      <Came outcome={outcome} />
      <WaitingNotice waiting={outcome.status === "pending" ? ASKING : null} />
    </article>
  )
}
