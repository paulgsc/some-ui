import type { JSX } from "react"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { briefWait } from "@some-ui/intent-kit"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Button,
  Card,
  Notice,
  WaitingNotice,
} from "@some-ui/shared"
import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"

import { homeDesk } from "@/lib/auth/desk/home"
import type { DeskSeen } from "@/lib/auth/desk/runtime"
import { createDesk } from "@/lib/auth/desk/runtime"
import { DESK } from "@/lib/auth/desk/words"
import { hasAudience } from "@/lib/build-profile"
import type { FileHostTransport } from "@/lib/file-host-config/client"
import { createFileHostTransport } from "@/lib/file-host-config/client"
import { dayAndTime } from "@/lib/format"
import { queryOutcome } from "@/lib/query-outcome"
import type { Opening, Reading, Step } from "@/lib/readings"
import {
  AGAIN,
  byMark,
  listOf,
  openingOf,
  READINGS_WORDS,
} from "@/lib/readings"
import type { Asked } from "@/lib/readings/asked"
import type { Mark, MarksSeen } from "@/lib/readings/marks"
import { createMarks, homeMarks } from "@/lib/readings/marks"
import { askedQuery } from "@/lib/readings/queries"
import { CopyButton } from "@/components/copy-button"

/** Where this page has no home to ask, home didn't say (`homeDesk`). */
const noHome: FileHostTransport = () =>
  Promise.reject(new Error("no home to ask"))

/** Said while home is waited for, each answer apart, as long as it is (`lib/file-host-config/client`). */
const ASKING = briefWait(DESK.checking, 10_000)
const ASKED = briefWait(READINGS_WORDS.askingAsked, 10_000)
const MARKING = briefWait(READINGS_WORDS.marking, 10_000)

/** What there is to read, and how each opens (RR46, #4684; #4697). */
export const Readings = (): JSX.Element => {
  const [runtimes] = useState(() => {
    const transport = createFileHostTransport("account") ?? noHome
    return {
      desk: createDesk(homeDesk(transport)),
      marks: createMarks(homeMarks(transport)),
    }
  })
  useEffect(() => {
    runtimes.desk.open()
    runtimes.marks.open()
  }, [runtimes])
  const { desk, doing: deskDoing } = useSyncExternalStore(
    runtimes.desk.subscribe,
    runtimes.desk.getSnapshot
  )
  const { marks, doing, said } = useSyncExternalStore(
    runtimes.marks.subscribe,
    runtimes.marks.getSnapshot
  )
  const outcome = queryOutcome(useQuery(askedQuery))
  const asked = outcome.status === "ready" ? (outcome.value ?? []) : []
  const { listed, read } = byMark(listOf(asked), marks)
  const isAsking =
    deskDoing === "checking" ||
    marks.kind === "reading" ||
    doing.kind === "asking" ||
    doing.kind === "checking"
  const isMarked = said !== null && said !== "notMarked" && said !== "unsure"
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    // A button that did what it says is gone, so a keyboard keeps its place.
    if (said !== null && document.activeElement === document.body)
      heading.current?.focus({ preventScroll: true })
  }, [said])
  return (
    <section className="flex max-w-3xl flex-col gap-6">
      <div className="space-y-1">
        <h1
          ref={heading}
          tabIndex={-1}
          className="text-xl font-semibold outline-none"
        >
          {READINGS_WORDS.title}
        </h1>
        <p className="text-muted-foreground text-sm">{READINGS_WORDS.intro}</p>
      </div>
      {marks.kind === "unread" && (
        <Unanswered
          says={READINGS_WORDS.marksUnread}
          onAgain={runtimes.marks.askAgain}
        />
      )}
      {outcome.status === "failed" && (
        <Unanswered says={READINGS_WORDS.askedUnread} onAgain={outcome.retry} />
      )}
      {outcome.status === "ready" && outcome.refreshError !== undefined && (
        <Unanswered
          says={READINGS_WORDS.askedStale}
          onAgain={outcome.refreshError.retry}
        />
      )}
      <ul className="grid grid-cols-1 gap-3">
        {(marks.kind === "reading" || outcome.status === "pending"
          ? []
          : listed
        ).map((reading) => (
          <li key={"name" in reading ? reading.name : reading.kind}>
            <ReadingCard
              reading={reading}
              desk={desk}
              marks={marks}
              onAskDesk={runtimes.desk.check}
              onMark={runtimes.marks.mark}
            />
          </li>
        ))}
      </ul>
      {read.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium">
            {READINGS_WORDS.alreadyRead}
          </summary>
          <ul className="mt-3 grid grid-cols-1 gap-4">
            {read.map((reading) => (
              <li key={reading.name}>
                <ReadRow
                  reading={reading}
                  opening={openingOf(reading, desk, marks)}
                  onUnread={() =>
                    runtimes.marks.mark({
                      name: reading.name,
                      kind: "read",
                      isOn: false,
                    })
                  }
                />
              </li>
            ))}
          </ul>
        </details>
      )}
      <SaidInQuickfire asked={asked} />
      <p className="text-muted-foreground text-sm">{READINGS_WORDS.leftOut}</p>
      <WaitingNotice waiting={outcome.status === "pending" ? ASKED : null} />
      <WaitingNotice waiting={isAsking ? ASKING : null} />
      <WaitingNotice waiting={doing.kind === "marking" ? MARKING : null} />
      {said !== null && (
        <Notice
          key={said}
          tone={isMarked ? "neutral" : "warning"}
          passing={isMarked}
          onDismiss={runtimes.marks.dismiss}
        >
          {READINGS_WORDS.said[said]}
        </Notice>
      )}
    </section>
  )
}

const ReadingCard = ({
  reading,
  desk,
  marks,
  onAskDesk,
  onMark,
}: {
  reading: Reading
  desk: DeskSeen
  marks: MarksSeen
  onAskDesk: () => void
  onMark: (mark: Mark) => void
}): JSX.Element => {
  const { title, covers } = reading
  const opening = openingOf(reading, desk, marks)
  const name = "name" in reading ? reading.name : null
  const saved = marks.kind === "known" ? marks.saved : null
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="space-y-1">
        <h2 className="font-medium">{title}</h2>
        <p className="text-muted-foreground text-sm">{covers}</p>
      </div>
      {opening.kind === "steps" ? (
        <Steps
          steps={opening.steps}
          title={title}
          onSaved={
            name === null || saved === null
              ? null
              : (): void => onMark({ name, kind: "saved", isOn: true })
          }
        />
      ) : opening.kind === "here" ? (
        <ReadHere name={opening.name} title={title} />
      ) : desk.kind === "unread" ? (
        <Unanswered says={opening.says} onAgain={onAskDesk} />
      ) : (
        <p className="text-sm">{opening.says}</p>
      )}
      {name !== null && marks.kind === "known" && (
        <div className="flex flex-wrap gap-2">
          <MarkButton
            label={READINGS_WORDS.markRead}
            title={title}
            onPress={() => onMark({ name, kind: "read", isOn: true })}
          />
          {saved?.has(name) === true && (
            <MarkButton
              label={READINGS_WORDS.notSaved}
              title={title}
              isQuiet
              onPress={() => onMark({ name, kind: "saved", isOn: false })}
            />
          )}
        </div>
      )}
    </Card>
  )
}

const ReadHere = ({
  name,
  title,
}: {
  name: string
  title: string
}): JSX.Element | null =>
  hasAudience("lan") ? (
    <Button asChild size="sm" className="self-start">
      <Link
        to="/readings/$name"
        params={{ name }}
        aria-label={READINGS_WORDS.marks(READINGS_WORDS.read, title)}
      >
        {READINGS_WORDS.read}
      </Link>
    </Button>
  ) : null

/** What was said that has no reading: still waiting, not made and why, or none asked for. */
const SaidInQuickfire = ({
  asked,
}: {
  asked: ReadonlyArray<Asked>
}): JSX.Element | null => {
  const none = asked.filter(({ answer }) => answer?.outcome === "none")
  const told = asked.flatMap(({ note, saidAt, answer }) =>
    answer === null
      ? [{ note, saidAt, says: READINGS_WORDS.waits }]
      : answer.outcome === "unknown"
        ? [{ note, saidAt, says: READINGS_WORDS.unknown }]
        : answer.outcome === "refused"
          ? [
              {
                note,
                saidAt,
                says: READINGS_WORDS.notMade(answer.about, answer.why),
              },
            ]
          : []
  )
  if (told.length === 0 && none.length === 0) return null
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-medium">{READINGS_WORDS.asked}</h2>
      {told.map(({ note, saidAt, says }) => (
        <div key={note} className="space-y-1">
          <p className="text-muted-foreground text-xs">
            {READINGS_WORDS.saidOn(dayAndTime(Date.parse(saidAt)))}
          </p>
          <p className="text-sm">{says}</p>
        </div>
      ))}
      {none.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm">
            {READINGS_WORDS.noneAsked}
          </summary>
          <p className="text-muted-foreground mt-2 text-sm">
            {READINGS_WORDS.noneAskedHint}
          </p>
          {none.map(({ note, saidAt }) => (
            <p key={note} className="text-sm">
              {READINGS_WORDS.saidOn(dayAndTime(Date.parse(saidAt)))}
            </p>
          ))}
        </details>
      )}
    </section>
  )
}

/** One already read: how to open it again, and the way back to the list. */
const ReadRow = ({
  reading: { title },
  opening,
  onUnread,
}: {
  reading: Reading
  opening: Opening
  onUnread: () => void
}): JSX.Element => (
  <div className="flex flex-col gap-2">
    <span className="text-sm">{title}</span>
    {opening.kind === "steps" && (
      <Steps steps={opening.steps} title={title} onSaved={null} />
    )}
    {opening.kind === "here" && <ReadHere name={opening.name} title={title} />}
    <MarkButton
      label={READINGS_WORDS.markUnread}
      title={title}
      onPress={onUnread}
    />
  </div>
)

/**
 * The commands, one at a time: the first open, and the ones after it folded
 * under their names. The one that opens the page is shown once the owner says
 * the page is saved, or at once where home can't keep that. A single one is
 * shown as it is.
 */
const Steps = ({
  steps,
  title,
  onSaved,
}: {
  steps: readonly [Step, ...ReadonlyArray<Step>]
  title: string
  /** Null while home can't keep that a page is saved. */
  onSaved: (() => void) | null
}): JSX.Element => {
  const [first] = steps
  if (steps.length === 1) return <Command step={first} title={title} />
  return (
    <Accordion
      type="single"
      collapsible
      defaultValue={first.label}
      className="border-t"
    >
      {steps.map((step, at) => (
        <AccordionItem key={step.label} value={step.label}>
          <AccordionTrigger className="gap-3 py-3">
            <span className="flex flex-col">
              <span className="text-muted-foreground text-xs font-normal">
                {READINGS_WORDS.step(at + 1, steps.length)}
              </span>
              {step.label}
            </span>
          </AccordionTrigger>
          <AccordionContent className="flex flex-col gap-3">
            {onSaved !== null && step.writes === "blank-if-none" ? (
              // Run too early it makes a blank page, so there is no line to copy.
              <p className="text-muted-foreground">{READINGS_WORDS.notYet}</p>
            ) : (
              <>
                <p className="text-muted-foreground">
                  {step.does} {AGAIN[step.writes]}
                </p>
                <Command step={step} title={title} />
              </>
            )}
            {onSaved !== null && step.writes === "page" && (
              <MarkButton
                label={READINGS_WORDS.isSaved}
                title={title}
                onPress={onSaved}
              />
            )}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  )
}

const Command = ({
  step: { command, label },
  title,
}: {
  step: Step
  title: string
}): JSX.Element => (
  <div className="flex flex-wrap items-center gap-2">
    <code className="bg-muted min-w-0 flex-1 overflow-x-auto rounded-md px-3 py-2 font-mono text-sm whitespace-pre select-all">
      {command}
    </code>
    <CopyButton
      text={command}
      what={READINGS_WORDS.copy(label, title)}
      said={READINGS_WORDS.copied}
    />
  </div>
)

/** Something home didn't say, and a press that asks again. */
export const Unanswered = ({
  says,
  onAgain,
}: {
  says: string
  onAgain: () => void
}): JSX.Element => (
  <div className="flex flex-wrap items-center gap-2">
    <p className="text-sm">{says}</p>
    <Button type="button" variant="outline" size="sm" onClick={onAgain}>
      {DESK.tryAgain}
    </Button>
  </div>
)

const MarkButton = ({
  label,
  title,
  isQuiet = false,
  onPress,
}: {
  label: string
  title: string
  isQuiet?: boolean
  onPress: () => void
}): JSX.Element => (
  <Button
    type="button"
    variant={isQuiet ? "ghost" : "outline"}
    size="sm"
    className="self-start"
    aria-label={READINGS_WORDS.marks(label, title)}
    onClick={onPress}
  >
    {label}
  </Button>
)
