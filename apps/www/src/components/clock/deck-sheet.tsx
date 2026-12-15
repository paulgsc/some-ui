/**
 * The gap deck (#3845): the stretches of today and yesterday nothing
 * answers, and check-ins that ran to their cap, one card at a time, turned
 * by the pager (GES5) on each card's words or by the controls below. Each
 * card is answered on the shipped dial's own faces, small: the ring of
 * modes to say what happened, and for a stuck one first the time face to
 * say when it really ended. "Don't remember" keeps it as forgotten, never
 * asked again. What was kept is said in a Notice (HS1), and the card
 * leaves the deck as soon as its record answers it.
 *
 * It reads the cards and a card's pure state (`lib/clock/deck-card`) and
 * dispatches; the one thing it writes is each answer, through `keeping.ts`.
 */
import type { JSX } from "react"
import { useMemo, useState } from "react"
import { assertNever, cn } from "@some-ui/core-utils"
import {
  Button,
  PageControls,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  usePager,
} from "@some-ui/shared"
import type { SessionThemeId } from "@some-ui/styles/theme"
import { sessionThemeProps } from "@some-ui/styles/theme"

import type { Card, DeckAnswer } from "@/lib/clock/deck"
import { cardKey } from "@/lib/clock/deck"
import type { CardState } from "@/lib/clock/deck-card"
import { cardStart, cardStep } from "@/lib/clock/deck-card"
import { earliest } from "@/lib/clock/dial"
import { keptSince } from "@/lib/clock/dial-kept"
import type { Known } from "@/lib/clock/fold"
import { keepDeckAnswer } from "@/lib/clock/keeping"
import type { ModeTree } from "@/lib/clock/modes"
import type { ClockPolicy } from "@/lib/clock/policy"
import { timeOf } from "@/lib/clock/time"
import type { Minute } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { RingFace, TimeFace } from "./dial-face"

const W = CLOCK_WORDS.deck

/** What a card asks, in words. */
function titleOf(card: Card, modes: ModeTree): string {
  if (card.kind === "unsaid")
    return W.unsaid(timeOf(card.from), timeOf(card.until))
  if (card.kind === "unended")
    return W.unended(card.place, timeOf(card.from), timeOf(card.known))
  const what =
    card.task === null
      ? CLOCK_WORDS.kind(card.checkIn.kind)
      : CLOCK_WORDS.dial.mode(card.task, modes)
  return W.stuck(what, timeOf(card.from), card.until - card.from)
}

/** The line under the face: the guess, the end asked, or where what follows starts. */
function promptOf(card: Card, state: CardState, modes: ModeTree): string {
  if (state.at === "end")
    return card.kind === "unended"
      ? W.leftAt(card.place, timeOf(state.hand))
      : W.endAt(timeOf(state.hand))
  if (card.kind !== "unsaid") return W.after(timeOf(state.from))
  return card.guess === null
    ? W.noGuess
    : W.guess(CLOCK_WORDS.dial.mode(card.guess, modes))
}

/** What a kept answer says, in the Notice. */
function keptLine(
  a: DeckAnswer,
  from: string,
  until: string,
  modes: ModeTree
): string {
  switch (a.case) {
    case "task": {
      return CLOCK_WORDS.dial.kept(
        CLOCK_WORDS.dial.mode(a.task, modes),
        from,
        until
      )
    }
    case "really": {
      const { kind, practice } = a.checkIn
      const what =
        practice === undefined
          ? CLOCK_WORDS.kind(kind)
          : CLOCK_WORDS.practice(practice)
      return CLOCK_WORDS.dial.kept(what, from, until)
    }
    case "unrecalled": {
      return W.forgotKept(from, until)
    }
    default: {
      return assertNever(a)
    }
  }
}

const DeckCard = ({
  modes,
  card,
  now,
  kept,
  onAnswer,
}: {
  modes: ModeTree
  card: Card
  now: Minute
  kept: ReturnType<typeof keptSince>
  onAnswer: (answer: DeckAnswer) => void
}): JSX.Element => {
  // The sheet keys each card by `cardKey`, so a different card mounts afresh: this is its answer in progress.
  // eslint-disable-next-line owner-guard/no-mount-snapshot -- keyed by the card it answers
  const [state, setState] = useState<CardState>(() => cardStart(card))
  const dispatch = (event: Parameters<typeof cardStep>[2]): void => {
    const next = cardStep(card, state, event, modes)
    setState(next.state)
    if (next.answer !== null) onAnswer(next.answer)
  }
  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-muted-foreground h-10 text-center text-sm">
        {promptOf(card, state, modes)}
        <br />
        {state.at !== "end"
          ? W.ring
          : card.kind === "unended"
            ? W.leftHint
            : W.endHint}
      </p>
      {state.at === "end" ? (
        <TimeFace
          modes={modes}
          size="small"
          task={card.kind === "unsaid" ? null : card.task}
          window={{ case: "pinned", start: card.from, hand: state.hand }}
          kept={kept}
          now={now}
          onTurn={(minutes) => dispatch({ type: "drag", minutes })}
          onSettle={() => dispatch({ type: "settle" })}
          onTapAt={() => undefined}
          onHub={() => dispatch({ type: "hub" })}
        />
      ) : (
        <RingFace
          modes={modes}
          size="small"
          under={state.under}
          marked={state.marked}
          placeNow={null}
          onTurn={(mode) => dispatch({ type: "turn", mode })}
          onHub={() => dispatch({ type: "hub" })}
        />
      )}
      <div className="flex h-11 w-full items-center justify-between gap-2">
        {state.at === "ring" && state.under !== null ? (
          <Button
            variant="ghost"
            className="h-11"
            onClick={() => dispatch({ type: "up" })}
          >
            {W.up(CLOCK_WORDS.dial.mode(state.under, modes))}
          </Button>
        ) : (
          <span />
        )}
        <Button
          variant="outline"
          className="h-11"
          onClick={() => dispatch({ type: "forgot" })}
        >
          {W.forgot}
        </Button>
      </div>
    </div>
  )
}

export const DeckSheet = ({
  night,
  open,
  cards,
  now,
  known,
  policy,
  onKept,
  onPutAway,
}: {
  /** The session theme the deck is drawn in: the person's theme's night, as the dial's. */
  night: SessionThemeId
  open: boolean
  cards: ReadonlyArray<Card>
  now: Minute
  known: Known
  policy: ClockPolicy
  /** What was kept, or why it wasn't, for the Notice. */
  onKept: (said: string) => void
  /** The deck was put away, or its last card answered: it comes back later. */
  onPutAway: (said: string) => void
}): JSX.Element => {
  const [page, setPage] = useState(0)
  // A sitting asks at most the policy's many: a card answered is not replaced
  // by an older one, which waits for the next deck. The sheet is mounted
  // afresh for each sitting, so this counts this one's answers.
  const [answered, setAnswered] = useState(0)
  const shown = cards.slice(0, Math.max(0, policy.deck.most - answered))
  const at = Math.min(page, Math.max(0, shown.length - 1))
  const card = shown.at(at)
  const kept = useMemo(
    () =>
      keptSince(
        { facts: known.facts, happened: known.happened, policy, now },
        earliest(now)
      ),
    [known, policy, now]
  )
  const { attach } = usePager({
    canPrev: at > 0,
    canNext: at < shown.length - 1,
    onPage: (to) => setPage(to === "next" ? at + 1 : at - 1),
  })
  const answer = (a: DeckAnswer): void => {
    const result = keepDeckAnswer(a)
    if (result !== "kept") {
      onKept(CLOCK_WORDS.notKept(result))
      return
    }
    const from = timeOf(a.from)
    const until = timeOf(a.until)
    setAnswered(answered + 1)
    if (shown.length <= 1) {
      onPutAway(W.done)
      return
    }
    onKept(keptLine(a, from, until, policy.modes))
  }
  const themed = sessionThemeProps(night)
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onPutAway(W.laterSaid)
      }}
    >
      <SheetContent
        side="bottom"
        data-scroll-intent
        data-theme={themed["data-theme"]}
        style={themed.style}
        className={cn(
          themed.className,
          // scroll-intent: a card read top to bottom; held sideways, its face passes the sheet's height
          "max-h-[96dvh] space-y-3 overflow-y-auto rounded-t-3xl px-5 pt-6 pb-8"
        )}
      >
        <SheetHeader className="px-0 text-left">
          <SheetTitle className="text-xl">{W.title}</SheetTitle>
        </SheetHeader>
        {card !== undefined && (
          <>
            <div ref={attach} className="space-y-1">
              <span className="bg-muted inline-block rounded-full px-2.5 py-0.5 text-xs">
                {W.chip(dayOf(card.from) < dayOf(now), card.kind)}
              </span>
              <h2 className="line-clamp-2 h-14 text-lg leading-snug font-semibold">
                {titleOf(card, policy.modes)}
              </h2>
            </div>
            <DeckCard
              key={cardKey(card)}
              modes={policy.modes}
              card={card}
              now={now}
              kept={kept}
              onAnswer={answer}
            />
            <PageControls
              page={at}
              pageCount={shown.length}
              onPrevious={() => setPage(at - 1)}
              onNext={() => setPage(at + 1)}
              label={W.pagerLabel}
            />
          </>
        )}
        <Button
          variant="ghost"
          className="h-11 w-full"
          onClick={() => onPutAway(W.laterSaid)}
        >
          {W.later}
        </Button>
      </SheetContent>
    </Sheet>
  )
}
