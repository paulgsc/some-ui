/**
 * An ask's own screen, on the phone (JOBMAIL-STEP, JOBMAIL-ACT, #3789; JC4,
 * #4552): four slides, turned by the one pager (`PagedDeck`, GES5) or picked
 * by name (`./ask-slides`), under the levels of Today it sits in. On the last
 * I say what I did: scheduled (on a day when there is one), done, or not this
 * one and why (the owner, 2026-12-09: "all the APK does is record that I did
 * that"). Each is one tap, and may carry a line of my own.
 *
 * The slide on screen is the route's (`card`), so nothing here holds a copy
 * of it. What it shows comes from the record (`briefView`); what I answer is
 * an `answered` event, kept like every other.
 */
import type { JSX, ReactNode } from "react"
import { useState } from "react"
import { assertNever } from "@some-ui/core-utils"
import type { Board, StepState } from "@some-ui/job-desk"
import { MAX_ANSWER_NOTE, pacificDay } from "@some-ui/job-desk"
import {
  Button,
  Input,
  Label,
  Notice,
  SameWidth,
  PagedDeck,
  Textarea,
} from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { ChevronLeft } from "lucide-react"

import { hasAudience } from "@/lib/build-profile"
import { useMinuteClock, useOpenedDay } from "@/lib/clock"
import { useHomeMayTake } from "@/lib/home-link/use-home-may-take"
import { phoneJobs } from "@/lib/jobs"
import { ASK_WORDS, SLIDES } from "@/lib/jobs/ask-words"
import type { BoardMessage } from "@/lib/jobs/board-message"
import { boardMessage, MESSAGE_EPOCH } from "@/lib/jobs/board-message"
import { BRIEF_WORDS as W } from "@/lib/jobs/brief-words"
import type { BriefView } from "@/lib/jobs/briefs"
import { briefView } from "@/lib/jobs/briefs"
import type { Ask } from "@/lib/jobs/concerns"
import { asksOf } from "@/lib/jobs/concerns"
import type { Answered } from "@/lib/jobs/course"
import {
  openAskIds,
  savedForLater,
  stepsTaken,
  withoutSlippedPlans,
} from "@/lib/jobs/course"
import type { AskDraft } from "@/lib/jobs/drafts"
import { askDraftOrNone, draftOf } from "@/lib/jobs/drafts"
import { MESSAGE_WORDS } from "@/lib/jobs/message-words"
import type { Answer } from "@/lib/jobs/model"
import { askOwner, draftVoice } from "@/lib/jobs/voice-forms"
import { inboxWaitsThere, inboxWaitsWhy } from "@/lib/jobs/words"
import { Chips } from "@/components/chips"

import {
  ActionSlide,
  AppliedSlide,
  AskSlide,
  MailSays,
  CompanySlide,
  SlideTabs,
} from "./ask-slides"
import { BoardMessageCard } from "./board-message"
import { levelsOf, Trail } from "./concerns"
import { Problem, useJobs, useVoiceBusy, VoiceNotes } from "./parts"
import { Reasons } from "./reasons"

/**
 * An ask as it stood when I opened it: its next step among Today's, what else
 * its job waits on me for, and its deck. Held while its screen is open, so no
 * news, a deck come late or a rejection, moves it under me (HS1); only where
 * the step stands, my answer first, is read as it is now.
 *
 * One I had answered already, or whose day has gone by, stands alone, with no
 * place on Today and no others of its job: either would leave with its job,
 * and tell that it was turned down (C1896, JT6).
 */
function useOpenedAt(initialOutcomeId: string): {
  /** Where Today had it; none for one that no longer waits. */
  readonly own: Ask | undefined
  readonly others: ReadonlyArray<Ask>
  readonly view: BriefView
} {
  const { state, drafts } = useJobs()
  const day = useOpenedDay()
  const [openedView] = useState(() => briefView(state, initialOutcomeId, day))
  const placed = (): {
    readonly day: string
    readonly own: Ask | undefined
    readonly others: ReadonlyArray<Ask>
  } => {
    const { answer } = briefView(state, initialOutcomeId, day)
    const asks = answer === null ? asksOf(state, drafts, day) : []
    const own = asks.find((a) => a.id === initialOutcomeId)
    return {
      day,
      own,
      others: asks.filter(
        (a) =>
          own !== undefined &&
          openedView.job !== null &&
          a.job === openedView.job &&
          a.id !== initialOutcomeId &&
          // One I booked asks nothing more of me.
          a.at !== "awaiting"
      ),
    }
  }
  // Come back to on another day, what has passed since is off it.
  const [opened, setOpened] = useState(placed)
  if (opened.day !== day) setOpened(placed())
  const { step, answer, aheadOn, beside, appointment } = briefView(
    state,
    initialOutcomeId,
    day
  )
  return {
    own: opened.own,
    others: opened.others,
    view: { ...openedView, step, answer, aheadOn, beside, appointment },
  }
}

/**
 * Where its message on a job board stood when I opened it, and what I did with
 * it since: a draft come meanwhile waits for the next visit, so it never moves
 * the answers under my thumb (HS1). Only whether home has my paste is read as
 * it is now.
 */
function useBoardMessage(outcomeId: string): {
  readonly atOpen: BoardMessage
  readonly now: BoardMessage
  /** Takes in what I just kept of it. */
  readonly follow: () => void
} {
  const { state } = useJobs()
  const day = useOpenedDay()
  const live = boardMessage(state, outcomeId, day)
  const [seen, setSeen] = useState({ day, atOpen: live, now: live })
  if (seen.day !== day) setSeen({ day, atOpen: live, now: live })
  const { atOpen, now } = seen
  return {
    atOpen,
    now:
      now.is === "asked" && live.is === "asked" && now.asks === live.asks
        ? { ...now, isHome: live.isHome }
        : now,
    follow: (): void => {
      const { state: kept } = phoneJobs().getSnapshot()
      setSeen({ day, atOpen, now: boardMessage(kept, outcomeId, day) })
    },
  }
}

/** Back to the wing: the phone's alone, as the deck is (`apk`). */
const BackLink = (): JSX.Element | null =>
  hasAudience("apk") ? (
    <Link
      to="/jobs"
      className="text-muted-foreground flex items-center gap-1 text-sm"
    >
      <ChevronLeft aria-hidden className="size-4" />
      {W.back}
    </Link>
  ) : null

/**
 * Where the step stands, in words, or null while it is owed: what I said, or
 * what my mail showed when I said nothing. A kept `go` reads as it was said,
 * and so does a done from before its day (JT9), with the day beside it.
 */
function saidOf(step: StepState, answer: Answered | null): string | null {
  switch (step.state) {
    case "owed": {
      return null
    }
    case "scheduled": {
      if (step.by === "signal") return W.said.mailScheduled(step.on)
      if (answer?.answer === "done" && step.on !== null)
        return W.said.doneEarly(step.on)
      return answer?.answer === "go"
        ? W.said.go
        : W.said.scheduled(step.on ?? undefined)
    }
    case "done": {
      return step.by === "signal" ? W.said.mailDone : W.said.done
    }
    case "declined": {
      return W.said["no-go"](step.reason)
    }
    case "lapsed": {
      return W.said.lapsed
    }
    case "cancelled": {
      return W.said.cancelled
    }
    default: {
      return assertNever(step)
    }
  }
}

type Kept = keyof typeof KEPT | null

/** What is said over the screen once I answer, or put it aside. */
const KEPT = {
  kept: W.kept,
  later: W.keptForLater,
  begun: W.begun,
  partly: W.keptPartly,
  asked: MESSAGE_WORDS.kept,
  ended: W.waitsNoMore,
  "not-kept": W.notKept,
} as const

/** The contract epoch from which home takes why I said no, said aloud (C3095, paulgsc/server#1856). */
const SAID_WHY_EPOCH = 59

const BLANK: AskDraft = {
  form: "ask",
  open: null,
  day: "",
  note: "",
  wholeJob: false,
  openedOn: null,
  asks: null,
}

/** Keeps `draft` of the ask as I leave it, or lets go of one that says nothing. */
const keepDraft = (outcomeId: string, draft: AskDraft): void =>
  phoneJobs().draft(askOwner(outcomeId), askDraftOrNone(draft))

/**
 * Under the way to the board, what to do there by where its message stands:
 * the line, and the one in its place once I opened it on `openedOn`. The line
 * is null where the plain one does.
 */
function toBoard(
  board: Board,
  message: BoardMessage,
  openedOn: string | null,
  /** Whether the field to paste in shows. */
  isOpen: boolean
): { line: string | null; opened: string | null } {
  const plain = {
    line: null,
    opened: openedOn === null ? null : ASK_WORDS.opened(openedOn),
  }
  switch (message.is) {
    case "unread": {
      if (!isOpen) return plain
      return {
        line: MESSAGE_WORDS.toPaste(board),
        opened:
          openedOn === null ? null : MESSAGE_WORDS.openedToPaste(openedOn),
      }
    }
    case "asked": {
      return message.isLate
        ? plain
        : { line: MESSAGE_WORDS.toWait(board), opened: null }
    }
    case "drafted": {
      return message.draft === null
        ? plain
        : { line: MESSAGE_WORDS.toSend(board), opened: null }
    }
    default: {
      return assertNever(message)
    }
  }
}

/** The last card's answer: one tap records it, with my words if I wrote some. */
const Decide = ({
  outcomeId,
  said,
  aheadOn,
  onBoard,
  hasDraft,
  mayGo,
  others,
  draft,
  onKept,
  children,
}: {
  outcomeId: string
  said: string | null
  /** The day it is set for, while that is to come: it can't be done yet (JT9). */
  aheadOn: string | null
  /** Whether what they wrote is on a job board, so done is done there. */
  onBoard: boolean
  /** Whether there is a draft to send there, so sending it is what I most likely did. */
  hasDraft: boolean
  /** Whether it was read from my mail and waits on me no more, so its email may be gone from the inbox. */
  mayGo: boolean
  /** What else its job asked when I opened it. */
  others: ReadonlyArray<Ask>
  draft: AskDraft
  onKept: (kept: Kept) => void
  /** What my mail says of its appointment. */
  children: ReactNode
}): JSX.Element => {
  const { open, day, note, wholeJob } = draft
  const { state } = useJobs()
  const { log } = state
  const owner = askOwner(outcomeId)
  // A note under way is kept before a reason names it. Any other answer leaves
  // it to be kept, and to go home without one.
  const busy = useVoiceBusy(owner)
  const takesVoice = useHomeMayTake(SAID_WHY_EPOCH)
  // One under way or said already stays, whatever home says since.
  const hasVoice = busy || draftVoice(state, owner).length > 0
  const saying = (change: Partial<AskDraft>): void =>
    keepDraft(outcomeId, { ...draft, ...change })
  const toggle = (to: NonNullable<AskDraft["open"]>): void =>
    saying({ open: open === to ? null : to })
  // Only those I saw here and that wait still: never one answered, taken back
  // or ended since, nor one that came since.
  const asked = withoutSlippedPlans(state, useOpenedDay()).log
  const [taken, stillOpen] = [stepsTaken(asked), openAskIds(log)]
  const alsoOpen = others.filter((o) => stillOpen.has(o.id) && !taken.has(o.id))
  const answer = (a: Answer): void => {
    const jobs = phoneJobs()
    const { drafts } = jobs.getSnapshot()
    if (!jobs.answerOutcome(outcomeId, a, note)) {
      onKept("not-kept")
      return
    }
    // Each with what I wrote on it, if I did.
    const rest = a.answer === "no-go" && wholeJob ? alsoOpen : []
    const closed = rest.filter(({ id }) =>
      jobs.answerOutcome(id, a, draftOf(drafts, askOwner(id), "ask")?.note)
    )
    onKept(closed.length === rest.length ? "kept" : "partly")
  }
  // Each keeps its words and its place once I answer: only its name to a
  // screen reader says that it changes what I said.
  const named = (words: string): string =>
    said === null ? words : `${W.changeMind}: ${words}`
  const isSending = hasDraft && aheadOn === null
  const done =
    aheadOn !== null
      ? W.inDiary
      : hasDraft
        ? W.sentIt
        : onBoard
          ? W.dealtThere
          : W.done
  const doneButton = (
    <Button
      type="button"
      aria-label={named(done)}
      variant={isSending && open === null ? "default" : "outline"}
      onClick={() =>
        answer(
          aheadOn === null
            ? { answer: "done" }
            : { answer: "scheduled", on: aheadOn }
        )
      }
    >
      {done}
    </Button>
  )
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {isSending && doneButton}
        <Button
          type="button"
          aria-label={named(W.scheduled)}
          variant={open === "scheduled" ? "default" : "outline"}
          aria-expanded={open === "scheduled"}
          onClick={() => toggle("scheduled")}
        >
          {W.scheduled}
        </Button>
        {!isSending && doneButton}
        <Button
          type="button"
          aria-label={named(W.noGo)}
          variant={open === "no-go" ? "default" : "outline"}
          aria-expanded={open === "no-go"}
          onClick={() => toggle("no-go")}
        >
          {W.noGo}
        </Button>
      </div>
      {said !== null && <p className="text-sm font-medium">{said}</p>}
      {mayGo && <p className="text-muted-foreground text-xs">{W.emailGoes}</p>}
      {/* Over what a tap opens, so the way into a call stays where it is. */}
      {children}
      {open === "scheduled" && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">{W.whenAsk}</p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`day-${outcomeId}`}>{W.day}</Label>
              <Input
                id={`day-${outcomeId}`}
                type="date"
                value={day}
                onChange={(e) => saying({ day: e.target.value })}
              />
            </div>
            <Button
              type="button"
              size="sm"
              disabled={day === ""}
              onClick={() => answer({ answer: "scheduled", on: day })}
            >
              {W.keepDay}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => answer({ answer: "scheduled" })}
            >
              {W.noDay}
            </Button>
          </div>
        </div>
      )}
      {open === "no-go" && (
        <div className="flex flex-col gap-2">
          {/* While I look it stays, whatever another phone answers, so no
              reason moves under my thumb. */}
          {others.length > 0 && (
            <Chips
              label={W.closeWhich}
              options={[
                ["one", W.closeOne],
                ["job", W.closeJob(alsoOpen.length + (said === null ? 1 : 0))],
              ]}
              pressed={(which) => (which === "job") === wholeJob}
              onToggle={(which) => saying({ wholeJob: which === "job" })}
            />
          )}
          <Reasons
            disabled={busy}
            onPick={(reason) => answer({ answer: "no-go", reason })}
          />
        </div>
      )}
      {/* Typing here never turns the page. */}
      <div data-claims-pointer="x">
        <Textarea
          aria-label={W.ownWords}
          placeholder={W.ownWords}
          value={note}
          maxLength={MAX_ANSWER_NOTE}
          rows={2}
          onChange={(e) => saying({ note: e.target.value })}
        />
      </div>
      <p className="text-muted-foreground text-xs">{W.ownWordsStay}</p>
      {open === "no-go" && (hasVoice || takesVoice) && (
        <VoiceNotes owner={owner} hint={W.sayWhy} />
      )}
    </div>
  )
}

/**
 * The ask recorded as `outcomeId`, at slide `card` (the route's). One screen
 * an ask: the route gives each its own.
 */
export const BriefScreen = ({
  outcomeId,
  card,
  onCard,
}: {
  outcomeId: string
  card: number
  onCard: (card: number) => void
}): JSX.Element => {
  const today = pacificDay(useMinuteClock())
  const { own, others, view } = useOpenedAt(outcomeId)
  const { state, drafts, problem } = useJobs()
  // What I began on it, kept on this phone until I say (`./drafts`).
  const draft = draftOf(drafts, askOwner(outcomeId), "ask") ?? BLANK
  const isOwed = view.step.state === "owed"
  // What I read or copied stays while I look, once I said what I did (HS1).
  const [wasOwed] = useState(isOwed)
  const showsMessage =
    view.board !== null && (isOwed || wasOwed || draft.asks !== null)
  const takesMessage = useHomeMayTake(MESSAGE_EPOCH)
  const message = useBoardMessage(outcomeId)
  /** Where Today has it, or nowhere once it waits on me no more. */
  const placeNow = (): Ask["at"] | undefined =>
    asksOf(state, drafts, today).find((a) => a.id === outcomeId)?.at
  const read = withoutSlippedPlans(state, useOpenedDay())
  const isSaved = isOwed && savedForLater(read.log).has(outcomeId)
  const [{ kept, keptNth }, setLast] = useState<{
    kept: Kept
    keptNth: number
  }>({ kept: null, keptNth: 0 })
  // Each time anew, so the same word again stands its whole while.
  const setKept = (next: Kept): void =>
    setLast((last) => ({ kept: next, keptNth: last.keptNth + 1 }))
  const putAside = (): void => {
    // The button stays as it was when I opened it, though its job ended since.
    if (briefView(state, outcomeId, today).ask === null) {
      setKept("ended")
      return
    }
    const isKept = phoneJobs().answerOutcome(outcomeId, { answer: "later" })
    setKept(isKept ? "later" : "not-kept")
  }
  const said = saidOf(view.step, view.answer)
  const there = showsMessage
    ? toBoard(
        view.board,
        message.now,
        said === null ? draft.openedOn : null,
        isOwed && (takesMessage || draft.asks !== null)
      )
    : null
  const names = view.names
  const page = Math.min(Math.max(card, 0), SLIDES.length - 1)
  const slide = SLIDES[page]
  // The deck grows to the foot of the screen (the route fills, C2050), so a
  // swipe anywhere on it turns the slide; what is taller scrolls as a page.
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 pb-6">
      {own === undefined || !hasAudience("apk") ? (
        <BackLink />
      ) : (
        <div className="flex items-start justify-between gap-2">
          <Trail under={levelsOf(own)} />
          {/* Its room stays whatever it says, so the way back never wraps anew. */}
          <SameWidth
            every={[W.later, W.savedForLater]}
            className="shrink-0 justify-items-end text-sm"
          >
            {isSaved ? (
              <span className="text-muted-foreground block py-2">
                {W.savedForLater}
              </span>
            ) : (
              isOwed && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={putAside}
                >
                  {W.later}
                </Button>
              )
            )}
          </SameWidth>
        </div>
      )}
      <Problem />
      {/* What the phone couldn't write, the record says itself. */}
      {kept !== null &&
        (problem === null || kept !== "not-kept") &&
        (kept !== "begun" || placeNow() === "started") && (
          <Notice
            key={keptNth}
            passing={
              kept === "kept" ||
              kept === "later" ||
              kept === "begun" ||
              kept === "asked"
            }
            tone={
              kept === "not-kept" || kept === "partly" ? "warning" : "neutral"
            }
            onDismiss={() => setKept(null)}
          >
            {KEPT[kept]}
          </Notice>
        )}
      {names === null ? (
        <p className="text-muted-foreground text-sm">{W.noAsk}</p>
      ) : (
        <PagedDeck
          page={page}
          pageCount={SLIDES.length}
          onPage={onCard}
          label={ASK_WORDS.slides}
          lead={
            <>
              <div className="flex flex-col gap-1">
                <h1 className="text-xl font-bold tracking-tight">
                  {W.title(names.company, names.role)}
                </h1>
                {view.unmatched && (
                  <p className="text-muted-foreground text-sm">
                    {view.step.state === "owed" && view.replacedBy === null
                      ? `${inboxWaitsWhy} ${inboxWaitsThere}`
                      : inboxWaitsWhy}
                  </p>
                )}
                {view.replacedBy !== null && (
                  <p className="flex flex-wrap items-center gap-x-2 text-sm">
                    {W.replaced}
                    <Link
                      to="/jobs/brief/$outcomeId"
                      params={{ outcomeId: view.replacedBy }}
                      className="text-primary font-semibold underline underline-offset-2"
                    >
                      {W.seeNewer}
                    </Link>
                  </p>
                )}
              </div>
              <SlideTabs at={page} onPick={onCard} />
            </>
          }
          className="flex flex-1 flex-col"
        >
          {slide === "ask" && (
            <AskSlide view={view} said={said} others={others} today={today} />
          )}
          {slide === "applied" && <AppliedSlide applied={view.applied} />}
          {slide === "company" && (
            <CompanySlide brief={view.brief} applied={view.applied} />
          )}
          {slide === "action" && (
            <ActionSlide
              view={view}
              opened={
                there !== null
                  ? there.opened
                  : said === null && draft.openedOn !== null
                    ? ASK_WORDS.opened(draft.openedOn)
                    : null
              }
              toBoard={there?.line ?? null}
              messageAtOpen={message.atOpen.is}
              message={
                showsMessage && (
                  <BoardMessageCard
                    board={view.board}
                    message={message.now}
                    typed={draft.asks}
                    takes={takesMessage && isOwed}
                    isOver={!isOwed}
                    isFirst={message.atOpen.is === "drafted"}
                    onType={(asks) => keepDraft(outcomeId, { ...draft, asks })}
                    onRead={(asks) => {
                      const isKept = phoneJobs().readMessage(outcomeId, asks)
                      if (isKept) message.follow()
                      setKept(
                        !isKept ? "not-kept" : asks === null ? "kept" : "asked"
                      )
                    }}
                  />
                )
              }
              onOpen={() => {
                if (!isOwed) return
                const isNew = placeNow() === "new"
                keepDraft(outcomeId, { ...draft, openedOn: today })
                // It moves to my work, and isn't gone from Today (#4643).
                if (isNew) setKept("begun")
              }}
            >
              {view.brief === null &&
              view.ask === null &&
              view.answer === null &&
              said === null ? (
                <MailSays beside={view.beside} appointment={view.appointment} />
              ) : (
                <Decide
                  outcomeId={outcomeId}
                  said={said}
                  aheadOn={view.aheadOn}
                  onBoard={view.board !== null}
                  hasDraft={
                    showsMessage &&
                    message.atOpen.is === "drafted" &&
                    message.atOpen.draft !== null
                  }
                  mayGo={
                    view.wrote !== null &&
                    (said !== null || view.replacedBy !== null)
                  }
                  others={others}
                  draft={draft}
                  onKept={setKept}
                >
                  <MailSays
                    beside={view.beside}
                    appointment={view.appointment}
                  />
                </Decide>
              )}
            </ActionSlide>
          )}
        </PagedDeck>
      )}
    </div>
  )
}
