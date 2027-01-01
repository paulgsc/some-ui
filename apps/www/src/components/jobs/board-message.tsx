/**
 * What a message on a job board asks, and the answer to it (#4715): I paste
 * what they wrote, the morning run drafts an answer, and I copy it and send it
 * there myself. Or it asked for nothing, which one tap settles. It is drawn
 * from where the message stands (`lib/jobs/board-message`), and what I typed is
 * the ask's draft, so nothing here holds a copy of either.
 */
import type { JSX } from "react"
import { useId, useState } from "react"
import { assertNever, cn } from "@some-ui/core-utils"
import type { Board } from "@some-ui/job-desk"
import { MAX_ASKS } from "@some-ui/job-desk"
import { Button, Label, Textarea } from "@some-ui/shared"

import type { BoardMessage } from "@/lib/jobs/board-message"
import { MESSAGE_WORDS as W } from "@/lib/jobs/message-words"
import { CopyButton } from "@/components/copy-button"
import { sectionHeading } from "@/components/job-reading"

/** What I pasted, folded: it is theirs, and long. */
const Pasted = ({ asks }: { asks: string }): JSX.Element => (
  <details className="text-sm">
    <summary className="text-muted-foreground min-h-11 cursor-pointer py-3">
      {W.pasted}
    </summary>
    <p className="rounded-xl border p-3 leading-relaxed whitespace-pre-wrap">
      {asks}
    </p>
  </details>
)

/** The field I paste in, and the ways on from it. */
const Paste = ({
  board,
  typed,
  takes,
  isOver,
  isAgain,
  onType,
  onRead,
}: {
  board: Board
  typed: string
  takes: boolean
  /** Whether the request is answered: the field and its room stay, with nothing more to do there. */
  isOver: boolean
  /** Whether one was pasted before, which shutting the field goes back to. */
  isAgain: boolean
  onType: (asks: string | null) => void
  onRead: (asks: string | null) => void
}): JSX.Element => {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id} className={isAgain ? undefined : "sr-only"}>
        {W.field}
      </Label>
      {/* Typing here never turns the page. */}
      <div data-claims-pointer="x">
        <Textarea
          id={id}
          placeholder={W.paste}
          value={typed}
          readOnly={isOver}
          maxLength={MAX_ASKS}
          rows={4}
          className="max-h-60"
          onChange={({ target: { value } }) =>
            onType(value === "" && !isAgain ? null : value)
          }
        />
      </div>
      <p className="text-muted-foreground text-xs">{W.what(board)}</p>
      {takes ? (
        <div className={cn("flex flex-wrap gap-2", isOver && "invisible")}>
          {isAgain && (
            <Button
              type="button"
              variant="outline"
              onClick={() => onType(null)}
            >
              {W.shut}
            </Button>
          )}
          {/* One or the other, in one place, so nothing moves as I type. */}
          {typed.trim() === "" ? (
            !isAgain && (
              <Button
                type="button"
                variant="outline"
                onClick={() => onRead(null)}
              >
                {W.nothing}
              </Button>
            )
          ) : (
            <Button type="button" onClick={() => onRead(typed)}>
              {W.ask}
            </Button>
          )}
        </div>
      ) : (
        <p className="text-sm font-medium">{W.notYet}</p>
      )}
    </div>
  )
}

export const BoardMessageCard = ({
  board,
  message,
  typed: typedNow,
  takes,
  isOver,
  isFirst,
  onType,
  onRead,
}: {
  board: Board
  message: BoardMessage
  /** What I have typed and not kept, or null while the field is shut. */
  typed: string | null
  /** Whether home takes what I paste. */
  takes: boolean
  /** Whether its request waits on me no more. */
  isOver: boolean
  /** Whether it stands before the way to the board. */
  isFirst: boolean
  onType: (asks: string | null) => void
  /** Keeps what it asks, or null when it asks for nothing. */
  onRead: (asks: string | null) => void
}): JSX.Element | null => {
  // What I had typed as I answered stays in the field while I look, so the
  // answers under it don't move (HS1). The record has it.
  const [typedLast, setTypedLast] = useState<string | null>(null)
  if (!isOver && typedNow !== typedLast) setTypedLast(typedNow)
  const typed = isOver ? (typedNow ?? typedLast) : typedNow
  const isUnread = message.is === "unread"
  // Nothing is offered that home can't take, but what I began stays.
  if (isUnread && !takes && typed === null) return null
  const paste = (isUnread || typed !== null) && (
    <Paste
      board={board}
      typed={typed ?? ""}
      takes={takes}
      isOver={isOver}
      isAgain={!isUnread}
      onType={onType}
      onRead={onRead}
    />
  )
  const reopen = (words: string, asks: string): JSX.Element | null =>
    typed === null && takes ? (
      <Button
        type="button"
        size="sm"
        variant="ghost"
        // Its room stays when I answer, so nothing moves under the tap.
        className={cn("self-start", isOver && "invisible")}
        onClick={() => onType(asks)}
      >
        {words}
      </Button>
    ) : null
  const card = (heading: string, children: JSX.Element | null): JSX.Element => (
    <section
      className={cn(
        "flex flex-col gap-2 border-b pb-4",
        !isFirst && "border-t pt-4"
      )}
    >
      <h3 className={sectionHeading}>{heading}</h3>
      {children}
      {paste}
    </section>
  )
  switch (message.is) {
    case "unread": {
      return card(W.heading, null)
    }
    case "asked": {
      const { on, asks, isHome, isLate } = message
      return card(
        isHome ? W.asked : W.notHome,
        <>
          {isLate ? (
            <p className="text-sm">{W.late(on, board)}</p>
          ) : (
            // It goes home while I look: in the room of the longer of the two.
            <p className="grid text-sm">
              <span
                aria-hidden="true"
                data-fits={W.notHomeOn(on)}
                className="invisible col-start-1 row-start-1 after:content-[attr(data-fits)]"
              />
              <span className="col-start-1 row-start-1">
                {isHome ? W.askedOn(on) : W.notHomeOn(on)}
              </span>
            </p>
          )}
          <Pasted asks={asks} />
          {reopen(W.again, asks)}
        </>
      )
    }
    case "drafted": {
      const { on, asks, draft, lacks } = message
      return card(
        W.drafted,
        <>
          <p className="text-sm">
            {draft === null ? W.noDraft(on) : W.draftedOn(on, board)}
          </p>
          {draft !== null && (
            <>
              <p className="bg-muted rounded-xl p-3 text-sm leading-relaxed whitespace-pre-wrap">
                {draft}
              </p>
              <div className="flex">
                <CopyButton text={draft} what={W.copy} said={W.copied} />
              </div>
            </>
          )}
          {lacks.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-semibold">{W.lacks}</p>
              <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
                {lacks.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <p className="text-muted-foreground text-xs">{W.lacksWhy}</p>
            </div>
          )}
          <Pasted asks={asks} />
          {reopen(W.other, "")}
        </>
      )
    }
    default: {
      return assertNever(message)
    }
  }
}
