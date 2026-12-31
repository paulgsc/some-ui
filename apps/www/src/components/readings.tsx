import type { JSX } from "react"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { briefWait } from "@some-ui/intent-kit"
import { Button, Card, Notice, WaitingNotice } from "@some-ui/shared"

import { homeDesk } from "@/lib/auth/desk/home"
import type { DeskSeen } from "@/lib/auth/desk/runtime"
import { createDesk } from "@/lib/auth/desk/runtime"
import { DESK } from "@/lib/auth/desk/words"
import type { FileHostTransport } from "@/lib/file-host-config/client"
import { createFileHostTransport } from "@/lib/file-host-config/client"
import type { Reading } from "@/lib/readings"
import { byMark, openingOf, READINGS_WORDS } from "@/lib/readings"
import type { MarksSeen } from "@/lib/readings/marks"
import { createMarks, homeMarks } from "@/lib/readings/marks"
import { CopyButton } from "@/components/copy-button"

/** Where this page has no home to ask, home didn't say (`homeDesk`). */
const noHome: FileHostTransport = () =>
  Promise.reject(new Error("no home to ask"))

/** Said while home is waited for, each answer apart, as long as it is (`lib/file-host-config/client`). */
const ASKING = briefWait(DESK.checking, 10_000)
const MARKING = briefWait(READINGS_WORDS.marking, 10_000)

/** What there is to read at the computer, each with its command (RR46, #4684). */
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
  const { listed, read } = byMark(marks)
  const isAsking =
    deskDoing === "checking" ||
    marks.kind === "reading" ||
    doing.kind === "asking" ||
    doing.kind === "checking"
  const isMarked = said === "read" || said === "unread"
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    // The button pressed goes with its row, so a keyboard keeps its place.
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
      <ul className="grid grid-cols-1 gap-3">
        {(marks.kind === "reading" ? [] : listed).map((reading) => (
          <li key={reading.title}>
            <ReadingCard
              reading={reading}
              desk={desk}
              marks={marks}
              onAskDesk={runtimes.desk.check}
              onRead={(name) => runtimes.marks.mark(name, true)}
            />
          </li>
        ))}
      </ul>
      {read.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium">
            {READINGS_WORDS.alreadyRead}
          </summary>
          <ul className="mt-3 grid grid-cols-1 gap-2">
            {read.map(({ name, title }) => (
              <li
                key={name}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span className="text-sm">{title}</span>
                <MarkButton
                  label={READINGS_WORDS.markUnread}
                  title={title}
                  onPress={() => runtimes.marks.mark(name, false)}
                />
              </li>
            ))}
          </ul>
        </details>
      )}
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
  onRead,
}: {
  reading: Reading
  desk: DeskSeen
  marks: MarksSeen
  onAskDesk: () => void
  onRead: (name: string) => void
}): JSX.Element => {
  const { title, covers } = reading
  const opening = openingOf(reading, desk)
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="space-y-1">
        <h2 className="font-medium">{title}</h2>
        <p className="text-muted-foreground text-sm">{covers}</p>
      </div>
      {opening.kind === "command" ? (
        <div className="flex flex-wrap items-center gap-2">
          <code className="bg-muted min-w-0 flex-1 overflow-x-auto rounded-md px-3 py-2 font-mono text-sm whitespace-pre select-all">
            {opening.command}
          </code>
          <CopyButton
            text={opening.command}
            what={READINGS_WORDS.copy(title)}
            said={READINGS_WORDS.copied}
          />
        </div>
      ) : desk.kind === "unread" ? (
        <Unanswered says={opening.says} onAgain={onAskDesk} />
      ) : (
        <p className="text-sm">{opening.says}</p>
      )}
      {reading.kind === "page" && marks.kind === "known" && (
        <MarkButton
          label={READINGS_WORDS.markRead}
          title={title}
          onPress={() => onRead(reading.name)}
        />
      )}
    </Card>
  )
}

/** Something home didn't say, and a press that asks again. */
const Unanswered = ({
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
  onPress,
}: {
  label: string
  title: string
  onPress: () => void
}): JSX.Element => (
  <Button
    type="button"
    variant="outline"
    size="sm"
    className="self-start"
    aria-label={READINGS_WORDS.marks(label, title)}
    onClick={onPress}
  >
    {label}
  </Button>
)
