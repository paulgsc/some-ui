/**
 * An ask as four slides (JC4, #4552): what the employer asks, in its own
 * facts; the job as it was when I applied; the company and how I fit, looked
 * up since; and the suggestion with my answer. What a slide doesn't know it
 * says so, and what was looked up later never passes for what I knew then.
 *
 * Each is drawn from the record and the ask's deck (`BriefView`), whichever
 * version the deck is, or with no deck at all.
 */
import type { JSX, ReactNode } from "react"
import { useId } from "react"
import { assertNever, cn, mailtoAddress, mailtoOf } from "@some-ui/core-utils"
import type { JobBrief } from "@some-ui/job-desk"
import {
  BOARD_MESSAGES,
  contentCards,
  pacificDay,
  requestOf,
  stepOf,
} from "@some-ui/job-desk"
import { CardLink } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { ExternalLink, Mail } from "lucide-react"

import { hasAudience } from "@/lib/build-profile"
import type { Fact, Slide } from "@/lib/jobs/ask-words"
import {
  appliedFacts,
  appointmentLines,
  ASK_WORDS as W,
  factsOf,
  SLIDES,
  whenSaid,
} from "@/lib/jobs/ask-words"
import type { BoardMessage } from "@/lib/jobs/board-message"
import { BRIEF_WORDS } from "@/lib/jobs/brief-words"
import type { Beside, BriefView } from "@/lib/jobs/briefs"
import { CONCERN_WORDS } from "@/lib/jobs/concern-words"
import type { Ask } from "@/lib/jobs/concerns"
import { askSays } from "@/lib/jobs/words"
import { sectionHeading } from "@/components/job-reading"

import { BoardNotice } from "./board-notice"

type Point = JobBrief["cards"][2]["points"][number]

/** The slides by name, the one on screen marked, each a tap away. */
export const SlideTabs = ({
  at,
  onPick,
}: {
  at: number
  onPick: (to: number) => void
}): JSX.Element => (
  <nav aria-label={W.slides}>
    <ol className="grid grid-cols-4 gap-1.5">
      {SLIDES.map((slide, i) => (
        <li key={slide}>
          <button
            type="button"
            aria-current={i === at ? "step" : undefined}
            onClick={() => onPick(i)}
            className={cn(
              "flex min-h-11 w-full flex-col gap-1.5 rounded-sm text-center text-xs leading-tight",
              i === at ? "font-semibold" : "text-muted-foreground"
            )}
          >
            <span
              aria-hidden
              className={cn(
                "h-1 w-full rounded-full",
                i === at ? "bg-primary" : "bg-border"
              )}
            />
            {W.tab[slide]}
          </button>
        </li>
      ))}
    </ol>
  </nav>
)

/** The same line said twice is one. */
const unique = (lines: ReadonlyArray<string>): ReadonlyArray<string> => [
  ...new Set(lines),
]

const SlideCard = ({
  slide,
  children,
}: {
  slide: Slide
  children: ReactNode
}): JSX.Element => (
  <article className="bg-card flex min-h-64 grow flex-col gap-4 rounded-2xl border p-4 [overflow-wrap:anywhere]">
    <h2 className="text-lg font-semibold tracking-tight">{W.title[slide]}</h2>
    {children}
  </article>
)

/** Facts by name, two abreast, and the ones not known said under them. */
const Facts = ({
  facts,
  unsaid,
}: {
  facts: ReadonlyArray<Fact>
  unsaid: string | null
}): JSX.Element => (
  <>
    {facts.length > 0 && (
      <dl className="grid grid-cols-2 gap-2">
        {facts.map(({ name, says }) => (
          <div
            key={name}
            className={cn(
              "bg-muted flex min-w-0 flex-col gap-0.5 rounded-xl p-3",
              says.length > 1 && "col-span-2"
            )}
          >
            <dt className="text-muted-foreground text-xs">{name}</dt>
            {unique(says).map((line) => (
              <dd key={line} className="text-sm font-semibold break-words">
                {line}
              </dd>
            ))}
          </div>
        ))}
      </dl>
    )}
    {unsaid !== null && (
      <p className="text-muted-foreground text-sm">{unsaid}</p>
    )}
  </>
)

const OUT =
  "text-primary flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold underline underline-offset-2"

/** A way out of the app: opening it says nothing of what I did there. */
const Out = ({
  href,
  mail = false,
  onOpen,
  describedBy,
  children,
}: {
  href: string
  mail?: boolean
  describedBy?: string
  /** Told as it is opened, where that is worth keeping. */
  onOpen?: () => void
  children: ReactNode
}): JSX.Element => (
  <a
    href={href}
    className={OUT}
    onClick={onOpen}
    aria-describedby={describedBy}
    {...(mail ? {} : { target: "_blank", rel: "noopener noreferrer" })}
  >
    {children}
    {mail ? (
      <Mail aria-hidden className="size-4" />
    ) : (
      <ExternalLink aria-hidden className="size-4" />
    )}
  </a>
)

function besideSays(beside: Beside): string {
  switch (beside.says) {
    case "called-off": {
      return BRIEF_WORDS.besideOff
    }
    case "done": {
      return BRIEF_WORDS.besideDone
    }
    case "moved": {
      return BRIEF_WORDS.besideMoved(whenSaid(beside.to))
    }
    default: {
      return assertNever(beside)
    }
  }
}

/**
 * What my mail says of an appointment: what it has otherwise than my answer,
 * then how we meet, where, and the way to join it.
 */
export const MailSays = ({
  beside,
  appointment,
  describedBy,
}: Pick<BriefView, "beside" | "appointment"> & {
  /** The id of whose it is, so two links to join are told apart. */
  describedBy?: string
}): JSX.Element | null => {
  // The time it has otherwise is said already.
  const lines =
    appointment === null
      ? []
      : appointmentLines(
          beside?.says === "moved" ? { ...appointment, at: null } : appointment
        )
  if (beside === null && appointment === null) return null
  return (
    <div className="flex flex-col [overflow-wrap:anywhere]">
      {beside !== null && (
        <p className="text-sm font-medium">{besideSays(beside)}</p>
      )}
      {lines.map((line) => (
        <p key={line} className="text-sm">
          {line}
        </p>
      ))}
      {appointment !== null && appointment.join !== null && (
        <Out href={appointment.join} describedBy={describedBy}>
          {BRIEF_WORDS.joinCall}
        </Out>
      )}
    </div>
  )
}

/** What they ask, as their email says it. */
export const AskSlide = ({
  view,
  said,
  others,
  today,
}: {
  view: BriefView
  /** What I did about it, in words. */
  said: string | null
  /** What else the same job waits on me for. */
  others: ReadonlyArray<Ask>
  today: string
}): JSX.Element => {
  const { brief, ask, board } = view
  const step = brief === null ? null : stepOf(brief)
  const request = brief === null ? null : requestOf(brief)
  const older = [
    ...(step === null || step.by === null ? [] : [BRIEF_WORDS.by(step.by)]),
    ...(step === null || step.minutes === null
      ? []
      : [BRIEF_WORDS.minutes(step.minutes)]),
  ]
  return (
    <SlideCard slide="ask">
      <div className="flex flex-col gap-1">
        {step === null ? (
          ask !== null &&
          said === null && (
            <p className="text-base">{askSays(ask.event, ask.on)}</p>
          )
        ) : (
          <>
            <p className="text-base font-semibold">
              {BRIEF_WORDS.step[step.kind].name}
            </p>
            <p className="text-base leading-snug">
              {BRIEF_WORDS.asks(step.kind, view.insteadOf)}
            </p>
          </>
        )}
        {view.insteadOf !== null && (
          <p className="text-sm font-medium">
            {W.insteadOf(view.insteadOf.at)}
          </p>
        )}
        <BoardNotice board={board} />
      </div>
      {said !== null && <p className="text-sm font-medium">{said}</p>}
      <MailSays beside={view.beside} appointment={view.appointment} />
      {request === null ? (
        <>
          {older.length > 0 && (
            <p className="text-muted-foreground text-sm">{older.join(" · ")}</p>
          )}
          {board === null && (
            <p className="text-muted-foreground text-sm">
              {view.wrote === null
                ? W.byHand
                : step?.act == null
                  ? W.noExact(view.wrote)
                  : W.noExactOnly}
            </p>
          )}
        </>
      ) : (
        <>
          <Facts {...factsOf(request, view.wrote)} />
          {request.excerpt !== null && (
            <figure className="flex flex-col gap-1.5 rounded-xl border p-3">
              <figcaption className={sectionHeading}>{W.theirWords}</figcaption>
              <blockquote className="text-sm leading-relaxed">
                {request.excerpt}
              </blockquote>
            </figure>
          )}
          {request.attachments.length > 0 && (
            <p className="text-muted-foreground text-xs">{W.attachmentsStay}</p>
          )}
        </>
      )}
      {hasAudience("apk") && others.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className={sectionHeading}>{W.others}</h3>
          <ul className="flex flex-col gap-2">
            {others.map((other) => (
              <li key={other.id}>
                <CardLink asChild>
                  <Link
                    to="/jobs/brief/$outcomeId"
                    params={{ outcomeId: other.id }}
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-sm font-semibold">
                        {CONCERN_WORDS.step[other.step]}
                      </span>
                      <span className="text-muted-foreground text-xs">
                        {CONCERN_WORDS.when(other, today)}
                      </span>
                    </span>
                  </Link>
                </CardLink>
              </li>
            ))}
          </ul>
        </section>
      )}
    </SlideCard>
  )
}

/** The job as it was when I applied, and nothing looked up since. */
export const AppliedSlide = ({
  applied,
}: Pick<BriefView, "applied">): JSX.Element => (
  <SlideCard slide="applied">
    {applied === null ? (
      <p className="text-muted-foreground text-sm">{W.noApplied}</p>
    ) : (
      <>
        <Facts {...appliedFacts(applied)} />
        {applied.saved.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className={sectionHeading}>{W.saved}</h3>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm">
              {unique(applied.saved).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        )}
      </>
    )}
  </SlideCard>
)

/** A card's points, under its name. */
const Points = ({
  title,
  points,
}: {
  title: string
  points: ReadonlyArray<Point>
}): JSX.Element => {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1.5">
      <h3 id={id} className={sectionHeading}>
        {title}
      </h3>
      <ul className="flex flex-col gap-1.5">
        {points.map((point) => (
          <li key={point.text} className="text-sm leading-snug">
            {point.text}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Where a slide's points came from, one tap down. */
const Sources = ({
  points,
  sources,
}: {
  points: ReadonlyArray<Point>
  sources: JobBrief["sources"]
}): JSX.Element => {
  const cites = points.flatMap((p) => p.cites)
  const cited = new Set(cites.flatMap((c) => ("source" in c ? [c.source] : [])))
  return (
    <details>
      <summary className="text-muted-foreground min-h-11 cursor-pointer content-center text-sm">
        {W.sources}
      </summary>
      <ul className="flex flex-col">
        {sources
          .filter((s) => cited.has(s.id))
          .map((s) => (
            <li key={s.id}>
              <Out href={s.url}>{s.title}</Out>
            </li>
          ))}
        {cites.some((c) => "evidence" in c) && (
          <li className="text-sm first-letter:uppercase">
            {BRIEF_WORDS.yourWork}
          </li>
        )}
      </ul>
    </details>
  )
}

/** The company and how I fit, both ways, as looked up for this ask. */
export const CompanySlide = ({
  brief,
  applied,
}: Pick<BriefView, "brief" | "applied">): JSX.Element => {
  if (brief === null) {
    return (
      <SlideCard slide="company">
        <p className="text-muted-foreground text-sm">{W.noCompany}</p>
      </SlideCard>
    )
  }
  const cards = contentCards(brief).filter((c) => c.card !== "suggestion")
  return (
    <SlideCard slide="company">
      <p className="text-muted-foreground text-xs">
        {W.lookedUp(pacificDay(new Date(brief.written)), applied?.on ?? null)}
      </p>
      {cards.map((c) => (
        <Points
          key={c.card}
          title={BRIEF_WORDS.card[c.card]}
          points={c.points}
        />
      ))}
      <Sources
        points={cards.flatMap((c) => c.points)}
        sources={brief.sources}
      />
    </SlideCard>
  )
}

/** The way to do it: their page, my reply, or whatever leads to them. */
const DoIt = ({
  view: { brief, board, wrote, step, replacedBy },
  opened,
  toBoard,
  onOpen,
}: {
  view: BriefView
  opened: string | null
  toBoard: string | null
  onOpen: () => void
}): JSX.Element => {
  // Opening it changes this line where it stands, in the room of the longer
  // one it replaces: drawn by CSS, so neither read aloud nor found as text.
  const next = (says: string): JSX.Element => (
    <p className="text-muted-foreground grid text-sm">
      <span
        aria-hidden="true"
        data-fits={says}
        className="invisible col-start-1 row-start-1 after:content-[attr(data-fits)]"
      />
      <span
        className={cn(
          "col-start-1 row-start-1",
          opened !== null && "text-foreground"
        )}
      >
        {opened ?? says}
      </span>
    </p>
  )
  const act = brief === null ? null : stepOf(brief).act
  // A board's message opens on the board, whatever its deck says or with none.
  const there = board === null ? undefined : BOARD_MESSAGES[board]
  if (board !== null && there !== undefined) {
    return (
      <div className="flex flex-col">
        <Out href={there} onOpen={onOpen}>
          {W.openOnBoard(board)}
        </Out>
        {next(toBoard ?? W.onBoard(board))}
      </div>
    )
  }
  if (act !== null) {
    return (
      <div className="flex flex-col">
        <Out
          href={act.via === "link" ? act.url : mailtoOf(act)}
          mail={act.via === "reply"}
          onOpen={onOpen}
        >
          {BRIEF_WORDS.doIt[act.via]}
        </Out>
        {next(BRIEF_WORDS.through(act))}
      </div>
    )
  }
  const request = brief === null ? null : requestOf(brief)
  const to = request?.reply?.to
  return (
    <div className="flex flex-col">
      {to !== undefined && (
        <Out href={mailtoAddress(to)} mail onOpen={onOpen}>
          {W.writeTo(to)}
        </Out>
      )}
      {next(
        // Never where there is another way: the email may also turn me down
        // for another job (C1896, C3114).
        to === undefined && brief !== null && request !== null && wrote !== null
          ? [
              W.inEmail(brief.company, wrote),
              ...(step.state !== "owed" || replacedBy !== null
                ? []
                : [
                    W.findIt(request.excerpt === null ? brief.company : null),
                    W.thenSay,
                  ]),
            ].join(" ")
          : W.thenSay
      )}
    </div>
  )
}

/** What the deck suggests, the way to do it, and my answer last, which moves nothing above it. */
export const ActionSlide = ({
  view,
  opened,
  toBoard = null,
  onOpen,
  message = null,
  messageAtOpen = "unread",
  children,
}: {
  view: BriefView
  /** That I opened their page or my reply, once I did and until I answer. */
  opened: string | null
  /** What to do on the board its message is on, when that is more than read it. */
  toBoard?: string | null
  onOpen: () => void
  /** What a message on a job board asks, and the draft of an answer (#4715). */
  message?: ReactNode
  /** Where that stood as I opened it, so nothing trades places while I look: a draft comes before the way to send it. */
  messageAtOpen?: BoardMessage["is"]
  /** Where I say what I did. */
  children: ReactNode
}): JSX.Element => {
  const { brief } = view
  const suggestion =
    brief === null
      ? undefined
      : contentCards(brief).find((c) => c.card === "suggestion")
  return (
    <SlideCard slide="action">
      {/* Once I pasted what they ask, whether to go on is settled. */}
      {brief !== null &&
        suggestion !== undefined &&
        messageAtOpen === "unread" && (
          <section className="flex flex-col gap-1.5 border-b pb-1">
            <h3 className={sectionHeading}>{W.suggestion}</h3>
            <p className="text-sm font-semibold">
              {BRIEF_WORDS.suggests[suggestion.call]}
            </p>
            <ul className="flex flex-col gap-1.5">
              {suggestion.points.map((point) => (
                <li key={point.text} className="text-sm leading-snug">
                  {point.text}
                </li>
              ))}
            </ul>
            <Sources points={suggestion.points} sources={brief.sources} />
          </section>
        )}
      {messageAtOpen === "drafted" && message}
      <DoIt view={view} opened={opened} toBoard={toBoard} onOpen={onOpen} />
      {messageAtOpen !== "drafted" && message}
      {children}
    </SlideCard>
  )
}
