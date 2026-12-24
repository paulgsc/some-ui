/**
 * Rust Rounds on the phone: open it, stay as long as you like, leave
 * whenever (#2235). The menu, a card (its program beside rustc's result and
 * a voice note; a refine card's earlier note and nudge), the step that pastes an
 * error from the desk, from any card (RR4c), and the tutor's page.
 * There is no end screen, nothing counts the time, and nothing is scored.
 *
 * This component only renders and forwards taps. What happens and in what
 * order is `lib/play/machine.ts`; the store, the microphone and the
 * clipboard are `lib/play/runtime.ts`. It owns one runtime for as long as it
 * is mounted (docs/monorepo-boundaries.md, "Inside a React package"). A
 * voice note is the take pattern's parts (`TakeItem`), over the view
 * `lib/play/note.ts` makes.
 */
import type { JSX, ReactNode } from "react"
import { useEffect, useState, useSyncExternalStore } from "react"
import { CopyFallback } from "@rust-rounds/components/copy-fallback"
import { RunView } from "@rust-rounds/components/rustc-run"
import type { Card, Round, RustcRun } from "@rust-rounds/lib/formats"
import { programLines, resolvePrograms } from "@rust-rounds/lib/formats"
import {
  conceptsOf,
  deskConcepts,
  locate,
  newRounds,
  notKnown,
  playable,
  refinesWaiting,
  runOf,
  whyNoRun,
} from "@rust-rounds/lib/play/held"
import type { NoRun } from "@rust-rounds/lib/play/held"
import type { PlayIntent, PlayState } from "@rust-rounds/lib/play/machine"
import { leftOutOf, playedNow } from "@rust-rounds/lib/play/machine"
import { cardNote, deskNote } from "@rust-rounds/lib/play/note"
import type { NotesPort, RustRoundsPorts } from "@rust-rounds/lib/play/runtime"
import { createRustRounds, NO_MICROPHONE } from "@rust-rounds/lib/play/runtime"
import type { Again, Visit } from "@rust-rounds/lib/play/store"
import { WORDS } from "@rust-rounds/lib/play/words"
import {
  Button,
  CodeCard,
  Notice,
  RefusalNotice,
  SameWidth,
  TakeItem,
  Textarea,
  toPage,
} from "@some-ui/shared"
import type { PatternTake } from "@some-ui/voice-capture"
import { Pin } from "lucide-react"

export type RustRoundsProps = {
  /** The phone's ports. Read once, on mount. */
  ports: RustRoundsPorts
}

type Dispatch = (intent: PlayIntent) => void

/** No room for a note until home holds the ones here, and its key (KEY1). */
const NO_ROOM = toPage(WORDS.noRoom, "sendHome")

const NO_RUN_WORDS: Readonly<Record<NoRun, string>> = {
  waits: WORDS.noRun,
  ended: WORDS.noRunWillCome,
  refused: WORDS.noRunRefused,
  unread: WORDS.noRunUnread,
  "no-home": WORDS.noRunHere,
}

/** What a card's voice note needs besides the session: the notes the phone keeps. */
type Notes = {
  readonly port: NotesPort | null
  readonly takes: ReadonlyArray<PatternTake>
}

/**
 * The card's voice note, on the take pattern's parts: tap to talk and tap
 * to stop, then where it's kept, Play, Redo and Let it go. Once a take found
 * the phone had no room, a card with no note says so by its button (`full`):
 * the next card tries again. The card's own actions (`children`) follow the
 * note.
 */
const VoiceNote = ({
  state,
  visit,
  notes,
  dispatch,
  children,
}: {
  state: PlayState
  visit: Visit
  notes: Notes
  dispatch: Dispatch
  children: ReactNode
}): JSX.Element => {
  const { port } = notes
  if (port === null) {
    return (
      <>
        <p className="text-muted-foreground text-sm">{WORDS.noMicrophone}</p>
        {children}
      </>
    )
  }
  const { item, aside } = cardNote(
    state,
    visit,
    notes.takes,
    port.pattern.options
  )
  return (
    <>
      <TakeItem
        fullPage="sendHome"
        view={item}
        label={WORDS.voiceNote}
        onTap={() => dispatch({ type: "tapNote" })}
        onPlay={() => dispatch({ type: "playNote" })}
        onRedo={() => dispatch({ type: "tapNote" })}
        onLetGo={(_, place) => dispatch({ type: "letGoNote", place })}
        full={state.noRoom && visit.note === null ? WORDS.noRoom : undefined}
      />
      {children}
      {aside !== null && (
        <Notice key={aside} tone="warning" dismissible>
          {aside}
        </Notice>
      )}
    </>
  )
}

/**
 * A refine card's earlier note: Play, from this phone or from home once its
 * audio left (RR6), and what came of it.
 */
const EarlierNote = ({
  state,
  note,
  dispatch,
}: {
  state: PlayState
  note: string
  dispatch: Dispatch
}): JSX.Element => {
  const { playback, unplayable } = state.notes
  const playing = playback.kind !== "quiet" && playback.id === note
  const reading = playback.kind === "loading" && playback.id === note
  return (
    <section className="bg-muted/40 flex flex-col items-start gap-2 rounded-xl p-3">
      <h3 className="text-muted-foreground text-xs font-semibold">
        {WORDS.earlierNote}
      </h3>
      <Button
        size="sm"
        variant="outline"
        aria-pressed={playing}
        disabled={state.notes.take.kind !== "idle"}
        onClick={() => dispatch({ type: "playEarlier" })}
      >
        {playing ? WORDS.stopEarlier : WORDS.playEarlier}
      </Button>
      {reading ? (
        <Notice key="reading">{WORDS.earlierNoteReading}</Notice>
      ) : (
        unplayable === note && (
          <Notice key="unplayable" tone="warning" dismissible>
            {WORDS.earlierNoteUnplayable}
          </Notice>
        )
      )}
    </section>
  )
}

/** The program a read or variant card shows, with rustc's span. */
const Program = ({
  round,
  card,
  run,
}: {
  round: Round
  card: Exclude<Card, { kind: "refine" }>
  run: RustcRun | null
}): JSX.Element => {
  const code = resolvePrograms(round).get(card.id) ?? ""
  const span =
    run?.outcome === "compile-error" && run.span !== null
      ? [run.span]
      : undefined
  const changed =
    card.kind === "variant" && card.hunk.line <= programLines(code).length
      ? [card.hunk.line]
      : undefined
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {card.kind === "variant" && (
        <p className="text-muted-foreground text-xs font-semibold">
          {WORDS.oneLineChanged(card.hunk.line)}
        </p>
      )}
      <CodeCard
        code={code}
        label={WORDS.program}
        changedLines={changed}
        spans={span}
        appearance="code"
      />
    </div>
  )
}

const Actions = ({ children }: { children: ReactNode }): JSX.Element => (
  <div className="flex flex-wrap items-center justify-end gap-2">
    {children}
  </div>
)

const NextButton = ({ dispatch }: { dispatch: Dispatch }): JSX.Element => (
  <Button onClick={() => dispatch({ type: "next" })}>{WORDS.next}</Button>
)

const CardScreen = ({
  state,
  notes,
  home,
  dispatch,
}: {
  state: PlayState
  notes: Notes
  /** The build reaches a home (`RustRoundsPorts.home`). */
  home: boolean
  dispatch: Dispatch
}): JSX.Element | null => {
  const { place } = state
  const located = place && locate(playable(state.held), place.visit)
  if (!place || !located) return null
  const { visit } = place
  const { round, card, number } = located
  const run =
    card.kind === "refine"
      ? null
      : runOf(state.held, { round: visit.round, card: visit.card })

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <header className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 truncate font-semibold">
          {WORDS.cardTitle(round.concept, number)}
        </h2>
        <Button
          size="sm"
          variant="ghost"
          aria-pressed={visit.pinned}
          onClick={() => dispatch({ type: "pin" })}
        >
          <Pin aria-hidden className="size-4" />
          <SameWidth every={[WORDS.pin, WORDS.pinned]}>
            {visit.pinned ? WORDS.pinned : WORDS.pin}
          </SameWidth>
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => dispatch({ type: "menu" })}
        >
          {WORDS.menu}
        </Button>
      </header>
      <Button
        size="sm"
        variant="ghost"
        className="-mt-2 self-start"
        onClick={() => dispatch({ type: "desk" })}
      >
        {WORDS.pasteError}
      </Button>
      {visit.again !== "fresh" && (
        <p className="text-muted-foreground -mt-2 text-sm">
          {AGAIN_WORDS[visit.again]}
        </p>
      )}

      {card.kind === "refine" ? (
        <>
          <EarlierNote state={state} note={card.note} dispatch={dispatch} />
          <section className="flex flex-col gap-1">
            <h3 className="text-muted-foreground text-xs font-semibold">
              {WORDS.fromTutor}
            </h3>
            <p>{card.nudge}</p>
          </section>
          <p className="text-lg font-semibold">
            {WORDS.aim[card.aim]}: {card.say}
          </p>
          <VoiceNote
            state={state}
            visit={visit}
            notes={notes}
            dispatch={dispatch}
          >
            <Actions>
              <NextButton dispatch={dispatch} />
            </Actions>
          </VoiceNote>
        </>
      ) : (
        <>
          <Program round={round} card={card} run={run} />
          <RunView
            run={run}
            program={resolvePrograms(round).get(card.id) ?? null}
            appearance="code"
            none={
              NO_RUN_WORDS[
                whyNoRun(
                  state.held,
                  { round: visit.round, card: visit.card },
                  home
                )
              ]
            }
          />
          <p className="text-lg font-semibold">{card.ask}</p>
          <VoiceNote
            state={state}
            visit={visit}
            notes={notes}
            dispatch={dispatch}
          >
            <Actions>
              <NextButton dispatch={dispatch} />
            </Actions>
          </VoiceNote>
        </>
      )}
    </div>
  )
}

/** What a card says of having come up before. */
const AGAIN_WORDS: Readonly<Record<Exclude<Again, "fresh">, string>> = {
  same: WORDS.onlyCard,
  played: WORDS.playedBefore,
  unknown: WORDS.playedNotKnown,
}

const MenuScreen = ({
  state,
  dispatch,
}: {
  state: PlayState
  dispatch: Dispatch
}): JSX.Element => {
  const rounds = playable(state.held)
  // Only what a tutor sent: the worked example is the first round, not news.
  const played = playedNow(state)
  const fresh = newRounds(state.held.rounds, played)
  const refines = refinesWaiting(rounds, played)
  const missing = notKnown(rounds, played)
  const yours = deskConcepts(rounds)
  const { place } = state
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Button
        className="h-14 rounded-2xl text-base whitespace-normal"
        onClick={() => dispatch({ type: "continue" })}
      >
        {place === null
          ? WORDS.start
          : WORDS.continueAt(place.title.concept, place.title.number)}
      </Button>
      {state.noRoom && <RefusalNotice refusal={NO_ROOM} />}
      {(fresh.length > 0 || refines > 0) && (
        <ul className="flex flex-col gap-1 text-sm">
          {fresh.map((round) => (
            <li key={round.id}>
              {WORDS.newFromTutor(round.concept, round.cards.length)}
            </li>
          ))}
          {refines > 0 && <li>{WORDS.refinesWaiting(refines)}</li>}
        </ul>
      )}
      {missing !== null && missing !== "reading" && (
        <p className="text-muted-foreground text-sm">
          {WORDS.newNotKnown[missing]}
        </p>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="text-muted-foreground text-sm font-semibold">
          {WORDS.menuHeading}
        </h2>
        <div className="flex flex-wrap gap-2">
          {[null, ...conceptsOf(rounds)].map((concept) => (
            <Button
              key={concept ?? ""}
              variant={
                (place?.menu ?? null) === concept ? "secondary" : "outline"
              }
              onClick={() => dispatch({ type: "play", concept })}
            >
              {concept ?? WORDS.mixed}
              {concept !== null && yours.has(concept) && (
                <span className="text-muted-foreground text-xs">
                  · {WORDS.yourError}
                </span>
              )}
            </Button>
          ))}
        </div>
      </section>
      <Actions>
        <Button variant="ghost" onClick={() => dispatch({ type: "tutor" })}>
          {WORDS.tutor}
        </Button>
      </Actions>
    </div>
  )
}

/**
 * Pasting an error from the desk (RR4c): the text as pasted, an optional
 * voice note on the take pattern's parts, and back to the card.
 */
const DeskScreen = ({
  state,
  notes,
  dispatch,
}: {
  state: PlayState
  notes: Notes
  dispatch: Dispatch
}): JSX.Element | null => {
  const { desk } = state
  if (state.screen.kind !== "desk" || desk === null) return null
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <h2 className="font-semibold">{WORDS.deskHeading}</h2>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {WORDS.deskLabel}
        <Textarea
          value={desk.pasted}
          rows={6}
          className="font-mono text-xs"
          onChange={(event) =>
            dispatch({ type: "deskText", text: event.target.value })
          }
        />
      </label>
      <p className="text-sm">{WORDS.deskSay}</p>
      {notes.port === null ? (
        <p className="text-muted-foreground text-sm">{WORDS.noMicrophone}</p>
      ) : (
        <TakeItem
          fullPage="sendHome"
          view={deskNote(state, desk, notes.takes, notes.port.pattern.options)}
          label={WORDS.voiceNote}
          onTap={() => dispatch({ type: "deskTapNote" })}
          onPlay={() => dispatch({ type: "deskPlayNote" })}
          onRedo={() => dispatch({ type: "deskTapNote" })}
          onLetGo={(_, place) => dispatch({ type: "deskLetGoNote", place })}
          full={state.noRoom && desk.note === null ? WORDS.noRoom : undefined}
        />
      )}
      <Actions>
        <Button onClick={() => dispatch({ type: "deskBack" })}>
          {WORDS.deskBack}
        </Button>
      </Actions>
    </div>
  )
}

const TutorScreen = ({
  state,
  dispatch,
}: {
  state: PlayState
  dispatch: Dispatch
}): JSX.Element | null => {
  const { screen, copy } = state
  // The copy put away, by its attempt. Not a key: the notice stays mounted
  // across attempts, so a new one doesn't land below the reply's notice and
  // move its Copy what to fix.
  const [closedCopy, setClosedCopy] = useState<number | null>(null)
  if (screen.kind !== "tutor") return null
  const { answer } = screen
  const leftOut = leftOutOf(state)
  const copyLine =
    copy.kind === "copying"
      ? WORDS.copying
      : copy.kind === "copied"
        ? copy.what === "fix"
          ? WORDS.fixCopied
          : WORDS.copied
        : copy.kind === "failed"
          ? WORDS.copyFailed
          : null
  const answerLine =
    answer === null
      ? null
      : answer.kind === "empty"
        ? WORDS.replyEmpty
        : answer.kind === "taken"
          ? WORDS.replyTaken(answer.concept, answer.cards)
          : answer.kind === "already-here"
            ? WORDS.replyAlreadyHere
            : WORDS.replyRefused
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Button
        className="h-12 rounded-2xl"
        onClick={() => dispatch({ type: "copyLog" })}
      >
        {WORDS.copyForTutor}
      </Button>
      {leftOut !== "none" && (
        <p className="text-muted-foreground text-sm">
          {WORDS.copyLeavesOut[leftOut]}
        </p>
      )}
      {copyLine !== null && copy.seq !== closedCopy && (
        <Notice
          tone={copy.kind === "failed" ? "danger" : "neutral"}
          {...(copy.kind === "copying"
            ? {}
            : { onDismiss: () => setClosedCopy(copy.seq) })}
        >
          {copyLine}
        </Notice>
      )}
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {WORDS.replyLabel}
        <Textarea
          value={screen.reply}
          rows={5}
          className="font-mono text-xs"
          onChange={(event) =>
            dispatch({ type: "reply", text: event.target.value })
          }
        />
      </label>
      {answer !== null && answerLine !== null && (
        <Notice
          key={answerLine}
          role={answer.kind === "empty" ? "alert" : undefined}
          tone={
            answer.kind === "refused"
              ? "danger"
              : answer.kind === "empty"
                ? "warning"
                : "neutral"
          }
          dismissible
          action={
            answer.kind === "refused"
              ? {
                  label: WORDS.copyFix,
                  onClick: () => dispatch({ type: "copyFix" }),
                }
              : undefined
          }
        >
          {answerLine}
        </Notice>
      )}
      <Actions>
        <Button onClick={() => dispatch({ type: "takeReply" })}>
          {WORDS.takeReply}
        </Button>
      </Actions>
      <Actions>
        <Button variant="ghost" onClick={() => dispatch({ type: "continue" })}>
          {WORDS.backToCards}
        </Button>
      </Actions>
      {copy.kind === "failed" && (
        <CopyFallback label={WORDS.showText} text={copy.text} />
      )}
    </div>
  )
}

/** The session, with one runtime over `ports` for as long as it shows. */
export const RustRounds = ({ ports }: RustRoundsProps): JSX.Element => {
  // The runtime owns the store, the microphone and the clipboard for this
  // mount, so it is made once, from the ports it arrived with.
  /* oxlint-disable owner-guard/no-mount-snapshot -- the runtime is created once per mount (see above) */
  const [{ runtime, port, home }] = useState(() => ({
    runtime: createRustRounds(ports),
    port: ports.notes,
    home: ports.home,
  }))
  /* oxlint-enable owner-guard/no-mount-snapshot */
  useEffect(() => runtime.attach(), [runtime])
  const state = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot)
  const notes = port?.takes ?? NO_MICROPHONE.takes
  const takes = useSyncExternalStore(notes.subscribe, notes.getSnapshot)
  const { dispatch } = runtime
  // Which records this phone couldn't save, so another is said again.
  const notKept = Object.entries(state.notKept)
    .filter(([, failed]) => failed)
    .map(([record]) => record)
    .join(" ")
  const { lost } = state

  return (
    <div className="mx-auto flex w-full max-w-md min-w-0 flex-col gap-4">
      <h1 className="text-2xl font-bold tracking-tight">{WORDS.title}</h1>
      {state.screen.kind === "menu" && (
        <MenuScreen state={state} dispatch={dispatch} />
      )}
      {state.screen.kind === "card" && (
        <CardScreen
          state={state}
          notes={{ port, takes }}
          home={home}
          dispatch={dispatch}
        />
      )}
      {state.screen.kind === "desk" && (
        <DeskScreen state={state} notes={{ port, takes }} dispatch={dispatch} />
      )}
      {state.screen.kind === "tutor" && (
        <TutorScreen state={state} dispatch={dispatch} />
      )}
      {notKept !== "" && (
        <Notice key={notKept} tone="danger" dismissible>
          {WORDS.notKept}
        </Notice>
      )}
      {lost !== null && (
        <Notice
          key={`${lost.concept} ${lost.number}`}
          tone="danger"
          dismissible
        >
          {WORDS.noteLost(lost.concept, lost.number)}
        </Notice>
      )}
    </div>
  )
}
