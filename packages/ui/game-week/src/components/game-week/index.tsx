/**
 * Game day on the phone: tap what is happening and say it. One tap opens the
 * microphone, a quiet moment (or a tap on the take button, or the minute)
 * stops it, and the bite is kept on the phone at once, waiting there until
 * home holds it.
 *
 * The bite is a take of the take pattern (`@some-ui/voice-capture`): while
 * it records, the pattern's button (tap to stop, the time against the cap),
 * beside the screen's own level meter and quiet bar; once kept, the bite's
 * row (its length, where it is kept, Play) under the recorder, among the
 * game's newest few (GWB14), with Undo over the screen while the bite's hold
 * lasts.
 *
 * This component only renders and forwards taps. What happens and in what
 * order is `lib/machine.ts`; the microphone, the store and home's feed are
 * `lib/runtime.ts`. It owns one runtime for as long as it is mounted
 * (docs/monorepo-boundaries.md, "Inside a React package"). The legend and
 * the modes open in the shared sheet over this screen: which is open is the
 * screen's own, and nothing outside it depends on it.
 */
import type { JSX, ReactNode } from "react"
import { useEffect, useState, useSyncExternalStore } from "react"
import type { Said } from "@game-week/lib/bite"
import type {
  Game,
  GameTeams,
  JustHappened,
  OfferCard,
} from "@game-week/lib/feed"
import type { Activity, GameWeekState, OfferView } from "@game-week/lib/machine"
import {
  biteView,
  currentGame,
  isWatching,
  noGameWhy,
  offerView,
  rankedNow,
} from "@game-week/lib/machine"
import type { ModeId } from "@game-week/lib/modes"
import { MODE_RULES, MODES } from "@game-week/lib/modes"
import type { OutboxPort } from "@game-week/lib/ports"
import { quietFill } from "@game-week/lib/quiet"
import type { RankedEntry } from "@game-week/lib/ranked"
import { otherSide, TIERS } from "@game-week/lib/ranked"
import type { GameWeekPorts } from "@game-week/lib/runtime"
import { createGameWeek } from "@game-week/lib/runtime"
import {
  ago,
  MINUTE_LINE,
  MODE_WORDS,
  noGamesLine,
  noOfferLine,
  atLimitLine,
  outboxLine,
  TIER_TITLES,
  unitLine,
  WORDS,
} from "@game-week/lib/words"
import { cn } from "@some-ui/core-utils"
import type { ScenarioId } from "@some-ui/game-scenarios"
import { scenarioOf } from "@some-ui/game-scenarios"
import {
  Button,
  CardLink,
  CardLinkBody,
  Notice,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  TakeButton,
  TakeRow,
  RefusalNotice,
  toPage,
} from "@some-ui/shared"
import type { TakeButtonView } from "@some-ui/voice-capture"
import { RECORDING_FAILURE_COPY } from "@some-ui/voice-capture"
import { ArrowLeftRight, Eye, EyeOff, List, Mic, Settings2 } from "lucide-react"

import { ScenarioIcon } from "./scenario-icon"

export type GameWeekProps = {
  /** The phone's ports. Read once, on mount. */
  ports: GameWeekPorts
  /** What of the kept bites is still only on this phone. */
  outbox: OutboxPort
  /**
   * The app's way to what was said here, in Studio's Takes, for
   * the game picked (its id and name) or every game (null), with its words;
   * none without.
   */
  takesLink?:
    | ((
        game: { readonly id: string; readonly label: string } | null,
        words: string
      ) => ReactNode)
    | undefined
  /** The app's way to choose which teams home follows live (#3329), with its words; none without. */
  teamsLink?: ((words: string) => ReactNode) | undefined
}

type Panel = "none" | "legend" | "modes"

const SfBadge = (): JSX.Element => (
  <span className="bg-brand text-brand-foreground flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-black tracking-tight">
    {WORDS.team}
  </span>
)

const GamePicker = ({
  games,
  current,
  state,
  onPick,
  onToggle,
}: {
  games: ReadonlyArray<Game>
  current: Game
  state: GameWeekState
  onPick: (id: string) => void
  onToggle: (id: string) => void
}): JSX.Element => (
  <ul aria-label={WORDS.pickGame} className="flex gap-2 overflow-x-auto pb-1">
    {games.map((game) => {
      const watching = isWatching(state.prefs, game.id)
      const picked = game.id === current.id
      return (
        <li
          key={game.id}
          className={cn(
            "border-border/60 flex shrink-0 items-center gap-1 rounded-2xl border",
            picked && "border-brand bg-brand/10"
          )}
        >
          <button
            type="button"
            aria-pressed={picked}
            onClick={() => onPick(game.id)}
            className="flex flex-col items-start px-3 py-1.5 text-left"
          >
            <span className="text-sm font-bold uppercase tracking-wide">
              {game.label}
            </span>
            <span className="text-muted-foreground text-xs">{game.want}</span>
          </button>
          <button
            type="button"
            onClick={() => onToggle(game.id)}
            aria-pressed={watching}
            aria-label={`${game.label}: ${watching ? WORDS.watching : WORDS.notWatching}`}
            className="text-muted-foreground hover:text-foreground pr-3"
          >
            {watching ? (
              <Eye className="size-4" aria-hidden />
            ) : (
              <EyeOff className="size-4" aria-hidden />
            )}
          </button>
        </li>
      )
    })}
  </ul>
)

const Card = ({
  card,
  large,
  onSay,
}: {
  card: OfferCard
  large: boolean
  onSay: () => void
}): JSX.Element => (
  <CardLink asChild className={large ? "p-4" : undefined}>
    <button type="button" onClick={onSay}>
      <ScenarioIcon
        id={card.scenario}
        className={cn("text-brand", large ? "size-10" : "size-6")}
      />
      <CardLinkBody className="gap-0">
        <span
          className={cn(
            "block font-bold uppercase tracking-wide",
            large ? "text-lg" : "text-sm"
          )}
        >
          {scenarioOf(card.scenario).name}
        </span>
        <span className="text-muted-foreground block w-full truncate text-xs">
          {card.context}
        </span>
      </CardLinkBody>
    </button>
  </CardLink>
)

const JustHappenedRow = ({
  each,
  now,
  onSay,
}: {
  each: JustHappened
  now: number
  onSay: () => void
}): JSX.Element => (
  <li>
    <button
      type="button"
      onClick={onSay}
      className="hover:bg-accent flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left"
    >
      <ScenarioIcon id={each.scenario} className="text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">
          {scenarioOf(each.scenario).name}
        </span>
        <span className="text-muted-foreground block truncate text-xs">
          {each.context}
        </span>
      </span>
      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
        {ago(now - Date.parse(each.at))}
      </span>
    </button>
  </li>
)

const offered = (card: OfferCard): Said => ({
  how: "offered",
  scenario: card.scenario,
  context: card.context,
})

// The play's own unit where home named one, the list's otherwise.
const happened = (each: JustHappened): Said => ({
  how: "just-happened",
  scenario: each.scenario,
  context: each.context,
  ...(each.unit === undefined ? {} : { unit: each.unit }),
})

const everyScenario = (scenario: ScenarioId): Said => ({
  how: "every-scenario",
  scenario,
  context: "",
})

/** The cards and what just happened, each starting (or naming) a bite. */
const Offers = ({
  view,
  now,
  onSay,
}: {
  view: OfferView
  now: number
  onSay: (said: Said) => void
}): JSX.Element => {
  const [first, ...rest] = view.cards
  return (
    <div className="space-y-3">
      {first && (
        <section aria-label={WORDS.likeliest} className="space-y-2">
          <Card card={first} large onSay={() => onSay(offered(first))} />
          {rest.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {rest.map((card) => (
                <Card
                  key={card.scenario}
                  card={card}
                  large={false}
                  onSay={() => onSay(offered(card))}
                />
              ))}
            </div>
          )}
        </section>
      )}
      {view.justHappened.length > 0 && (
        <section aria-labelledby="just-happened" className="space-y-1">
          <h2
            id="just-happened"
            className="text-muted-foreground text-xs font-bold tracking-wide uppercase"
          >
            {WORDS.justHappened}
          </h2>
          <ul>
            {view.justHappened.map((each) => (
              <JustHappenedRow
                key={`${each.scenario}:${each.at}`}
                each={each}
                now={now}
                onSay={() => onSay(happened(each))}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

const Recording = ({
  activity,
  button,
  now,
  onDone,
  onUnit,
  teams,
  onSide,
}: {
  activity: Extract<Activity, { kind: "taking" }>
  /** The take pattern's button for the bite: Done, the time against the cap. */
  button: TakeButtonView
  now: number
  onDone: () => void
  /** One tap moves the bite to the next unit (#3049). */
  onUnit: () => void
  /** The game's two teams, when home named them. */
  teams: GameTeams | null
  /** One tap makes it about the other team. */
  onSide: () => void
}): JSX.Element => {
  const level = button.kind === "recording" ? button.level : 0
  const fill =
    button.kind === "recording"
      ? quietFill(activity.quiet, now, MODE_RULES[activity.moment.mode].quietMs)
      : 0
  const { said } = activity
  const unit = said.how === "said-first" ? null : (said.unit ?? null)
  const unitWords = unit === null ? WORDS.noUnit : unitLine(unit)
  // The team a tap on the switch makes it about.
  const other =
    unit === null || teams === null ? null : otherSide(unit, teams).side
  return (
    <section
      aria-label={
        said.how === "said-first" ? WORDS.sayingFirst : WORDS.recordingLabel
      }
      className="flex flex-col items-center gap-5 py-4"
    >
      <span
        className="ring-destructive bg-destructive/10 flex size-36 items-center justify-center rounded-full ring-4 transition-transform duration-100"
        style={{ transform: `scale(${1 + level * 0.1})` }}
      >
        {said.how === "said-first" ? (
          <Mic className="size-16" aria-hidden />
        ) : (
          <ScenarioIcon id={said.scenario} className="size-16" />
        )}
      </span>
      <p className="text-lg font-bold uppercase tracking-wide">
        {said.how === "said-first"
          ? WORDS.sayingFirst
          : scenarioOf(said.scenario).name}
      </p>
      {said.how !== "said-first" && (
        // Each control keeps its width and place as taps change what it
        // says, so the next tap lands where the last one did (HS1).
        <div className="grid grid-cols-[11rem_6rem] items-center gap-2">
          <Button
            variant="outline"
            className="min-h-12 w-full rounded-full"
            onClick={onUnit}
            aria-label={`${unitWords}. ${WORDS.unitChange}`}
          >
            {unitWords}
          </Button>
          {other === null ? (
            <span aria-hidden className="min-h-12" />
          ) : (
            <Button
              variant="ghost"
              className="min-h-12 w-full rounded-full"
              onClick={onSide}
              aria-label={WORDS.aboutTeam(other)}
            >
              <ArrowLeftRight className="size-4" aria-hidden /> {other}
            </Button>
          )}
        </div>
      )}
      <div
        role="meter"
        aria-label="Level"
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={level}
        className="bg-muted h-2 w-full max-w-xs overflow-hidden rounded-full"
      >
        <div
          className="bg-brand h-full transition-[width] duration-100"
          style={{ width: `${level * 100}%` }}
        />
      </div>
      <div className="w-full max-w-xs space-y-1">
        <div className="bg-muted h-1.5 overflow-hidden rounded-full">
          <div
            className="bg-warning h-full"
            style={{ width: `${fill * 100}%` }}
          />
        </div>
        <p className="text-muted-foreground text-center text-xs">
          {WORDS.quietBar}
        </p>
      </div>
      <TakeButton view={button} onTap={onDone} />
    </section>
  )
}

const Asking = ({
  view,
  now,
  canUndo,
  onAnswer,
  onUndo,
}: {
  view: OfferView | null
  now: number
  canUndo: boolean
  onAnswer: (said: Said | null) => void
  onUndo: () => void
}): JSX.Element => (
  <section aria-labelledby="asking" className="space-y-4">
    <h2 id="asking" className="text-xl font-bold uppercase tracking-wide">
      {WORDS.askTitle}
    </h2>
    {view !== null && <Offers view={view} now={now} onSay={onAnswer} />}
    <Button
      variant="outline"
      className="h-auto w-full py-3 whitespace-normal"
      onClick={() => onAnswer(null)}
    >
      {WORDS.later}
    </Button>
    {canUndo && (
      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={onUndo}>
          {WORDS.undo}
        </Button>
      </div>
    )}
  </section>
)

/** The ranked list (#3049, `lib/ranked`), by tier, each row with its default unit. */
const Ranked = ({
  list,
  onPick,
}: {
  list: ReadonlyArray<RankedEntry>
  onPick: (scenario: ScenarioId) => void
}): JSX.Element => (
  <div className="space-y-4">
    <p className="text-muted-foreground text-sm">
      {WORDS.legendLede(list.some((entry) => entry.tier !== "rest"))}
    </p>
    {TIERS.map((tier) => {
      const entries = list.filter((entry) => entry.tier === tier)
      if (entries.length === 0) return null
      return (
        <section
          key={tier}
          aria-label={TIER_TITLES[tier]}
          className="space-y-1"
        >
          <h3 className="text-muted-foreground text-xs font-bold tracking-wide uppercase">
            {TIER_TITLES[tier]}
          </h3>
          <ul>
            {entries.map((entry) => {
              const scenario = scenarioOf(entry.scenario)
              return (
                <li key={entry.scenario}>
                  <button
                    type="button"
                    onClick={() => onPick(entry.scenario)}
                    className="hover:bg-accent flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left"
                  >
                    <ScenarioIcon id={entry.scenario} className="text-brand" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">
                        {scenario.name}
                      </span>
                      <span className="text-muted-foreground block text-xs">
                        {scenario.covers}
                      </span>
                    </span>
                    {entry.unit !== null && (
                      <span className="text-muted-foreground shrink-0 text-xs">
                        {unitLine(entry.unit)}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )
    })}
  </div>
)

const Modes = ({
  state,
  onPick,
}: {
  state: GameWeekState
  onPick: (mode: ModeId) => void
}): JSX.Element => (
  <div className="space-y-3">
    {MODES.map((mode) => {
      const words = MODE_WORDS[mode]
      const picked = state.prefs.mode === mode
      return (
        <button
          key={mode}
          type="button"
          role="radio"
          aria-checked={picked}
          onClick={() => onPick(mode)}
          className={cn(
            "border-border/60 w-full space-y-1 rounded-2xl border p-4 text-left",
            picked && "border-brand bg-brand/10"
          )}
        >
          <span className="block font-bold">{words.name}</span>
          <span className="text-muted-foreground block text-sm">
            {words.lede}
          </span>
          <ul className="text-muted-foreground list-disc pl-5 text-xs">
            {words.rows.map((row) => (
              <li key={row}>{row}</li>
            ))}
          </ul>
        </button>
      )
    })}
    <p className="text-muted-foreground text-xs">{MINUTE_LINE}</p>
  </div>
)

/** With no home to say where bites are, the store's own word is all there is. */
const unheard = (): (() => void) => () => undefined
const unsaid = (): undefined => undefined

export const GameWeek = ({
  ports,
  outbox,
  takesLink,
  teamsLink,
}: GameWeekProps): JSX.Element => {
  // The runtime owns the microphone, the store and home's feed for this
  // mount, so it is made once, from the ports it arrived with.
  /* oxlint-disable owner-guard/no-mount-snapshot -- the runtime is created once per mount (see above) */
  const [runtime] = useState(() => createGameWeek(ports))
  /* oxlint-enable owner-guard/no-mount-snapshot */
  useEffect(() => runtime.attach(), [runtime])
  const state = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot)
  const waiting = useSyncExternalStore(outbox.subscribe, outbox.getSnapshot)
  const kept = useSyncExternalStore(
    ports.kept?.subscribe ?? unheard,
    ports.kept?.getSnapshot ?? unsaid
  )
  const [panel, setPanel] = useState<Panel>("none")
  const { dispatch } = runtime
  const { activity, now } = state

  const game = currentGame(state)
  const view = offerView(state)
  const noGame = noGameWhy(state)
  const asking = activity.kind === "asking"
  const outboxWords = outboxLine(waiting)
  // A line put away stays away until the screen says another; Undo stays.
  const [heard, setHeard] = useState("")
  if (state.notice === "" && heard !== "") setHeard("")
  const said = state.notice === heard ? "" : state.notice
  // A tap past the bites' limit says so again, though that notice was put
  // away (GWR1); any other notice put away stays away.
  const say = (what: Said): void => {
    if (heard === atLimitLine(state.waitingMaxMs)) setHeard("")
    dispatch({ type: "say", said: what })
  }
  const pickFromLegend = (scenario: ScenarioId): void => {
    setPanel("none")
    const said = everyScenario(scenario)
    if (asking) dispatch({ type: "answer", said })
    else say(said)
  }
  // Whichever bite Undo is open on: a keep can answer after the next bite
  // is taken.
  const undoOffered = state.undo !== null && !asking
  const blocked = activity.kind === "idle" ? state.blocked : null
  // The bite as the take pattern's parts show it: its button while it
  // records, and the game's newest bites kept, as rows (GWB14).
  const bite = biteView(state, kept)
  const { recent } = bite

  return (
    // The page ends clear of the bubble that floats over its foot.
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 pb-24">
      <header className="space-y-3">
        <div className="flex items-center gap-3">
          <SfBadge />
          <h1 className="min-w-0 flex-1 truncate text-2xl font-black tracking-tight uppercase">
            {game?.label ?? WORDS.team}
          </h1>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setPanel("modes")}
            aria-label={WORDS.settingsTitle}
          >
            <Settings2 className="size-5" aria-hidden />
          </Button>
        </div>
        {game !== null && (
          <GamePicker
            games={state.games}
            current={game}
            state={state}
            onPick={(gameId) => dispatch({ type: "pickGame", gameId })}
            onToggle={(gameId) => dispatch({ type: "toggleWatching", gameId })}
          />
        )}
        {view !== null && view.strip !== "" && (
          <p className="bg-muted rounded-xl px-3 py-2 text-sm font-semibold tabular-nums">
            {view.strip}
          </p>
        )}
      </header>

      {activity.kind === "taking" ? (
        <Recording
          activity={activity}
          button={bite.button}
          now={now}
          onDone={() => dispatch({ type: "done" })}
          onUnit={() => dispatch({ type: "pickUnit" })}
          teams={game?.teams ?? null}
          onSide={() => dispatch({ type: "switchSide" })}
        />
      ) : asking ? (
        <Asking
          view={activity.offer}
          now={now}
          canUndo={state.undo?.id === activity.bite.id}
          onAnswer={(said) => dispatch({ type: "answer", said })}
          onUndo={() => dispatch({ type: "undo" })}
        />
      ) : (
        <>
          {noGame !== null ? (
            // No game on screen: a bite is about a game today (GWB22).
            <p className="text-muted-foreground text-sm">
              {noGamesLine(state.link, noGame)}
            </p>
          ) : view === null ? (
            <p className="text-muted-foreground text-sm">
              {noOfferLine(state.link)}
            </p>
          ) : (
            <Offers view={view} now={now} onSay={say} />
          )}
          <section className="flex flex-col items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => say({ how: "said-first" })}
              aria-label={WORDS.sayItFirst}
              className="bg-brand text-brand-foreground focus-visible:ring-ring flex size-32 items-center justify-center rounded-full shadow-lg focus-visible:ring-2 focus-visible:outline-none active:scale-95"
            >
              <Mic className="size-14" aria-hidden />
            </button>
            <p className="text-base font-bold uppercase tracking-wide">
              {WORDS.sayItFirst}
            </p>
            <p className="text-muted-foreground text-xs">
              {WORDS.sayItFirstHint}
            </p>
          </section>
        </>
      )}

      {(said !== "" || undoOffered) && (
        <Notice {...(said === "" ? {} : { onDismiss: () => setHeard(said) })}>
          <div className="flex items-center gap-3">
            <p className="min-w-0 flex-1">{said}</p>
            {undoOffered && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => dispatch({ type: "undo" })}
              >
                {WORDS.undo}
              </Button>
            )}
          </div>
        </Notice>
      )}

      {recent.length > 0 && !asking && (
        <section className="space-y-1">
          <h2 className="text-muted-foreground text-xs font-semibold uppercase tracking-wide">
            {WORDS.recentBites}
          </h2>
          <ul>
            {recent.map(({ row, about }) => (
              <TakeRow
                key={row.take.id}
                row={row}
                onPlay={() => dispatch({ type: "play", id: row.take.id })}
              >
                {about !== "" && <span className="block">{about}</span>}
              </TakeRow>
            ))}
          </ul>
        </section>
      )}

      {blocked === "full" ? (
        <RefusalNotice
          refusal={toPage(RECORDING_FAILURE_COPY.full, "phoneStorage")}
        />
      ) : (
        blocked !== null && (
          <Notice key={blocked} tone="danger" dismissible>
            {RECORDING_FAILURE_COPY[blocked]}
          </Notice>
        )
      )}

      {outboxWords !== "" && (
        <p className="text-muted-foreground text-xs">{outboxWords}</p>
      )}

      {takesLink?.(
        game === null ? null : { id: game.id, label: game.label },
        WORDS.yourTakes(game !== null)
      )}

      {teamsLink !== undefined && (
        <div className="flex flex-col gap-1">
          {teamsLink(WORDS.teamsFollowed)}
          <p className="text-muted-foreground text-xs">
            {WORDS.teamsFollowedHow}
          </p>
        </div>
      )}

      {/*
        The ranked list, within reach whenever a pick names a bite (#3049): a
        bubble over the screen, above the wing's tab bar (4.5rem tall, at
        max(0.75rem, the safe area) from the bottom). Hidden while a bite is
        said, when a pick would name nothing.
      */}
      {activity.kind !== "taking" && (
        <button
          type="button"
          onClick={() => setPanel("legend")}
          aria-label={WORDS.everyScenario}
          aria-haspopup="dialog"
          aria-expanded={panel === "legend"}
          className="bg-background text-foreground focus-visible:ring-ring fixed right-4 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+5.25rem)] z-20 flex size-14 items-center justify-center rounded-full border shadow-lg focus-visible:ring-2 focus-visible:outline-none active:scale-95"
        >
          <List className="size-6" aria-hidden />
        </button>
      )}

      <Sheet
        open={panel !== "none"}
        onOpenChange={(open) => {
          if (!open) setPanel("none")
        }}
      >
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          data-scroll-intent
          className={
            // scroll-intent: a full-screen list of every scenario, read by scrolling
            "h-dvh overflow-y-auto px-4 pt-4 pb-8"
          }
        >
          <div className="mx-auto max-w-md space-y-4">
            <SheetHeader className="text-left">
              <SheetTitle className="text-xl font-bold uppercase tracking-wide">
                {panel === "modes" ? WORDS.settingsTitle : WORDS.legendTitle}
              </SheetTitle>
            </SheetHeader>
            {panel === "modes" ? (
              <Modes
                state={state}
                onPick={(mode) => dispatch({ type: "pickMode", mode })}
              />
            ) : (
              <Ranked
                // Asking about a bite said first: the list as it stopped.
                list={asking ? activity.ranked : rankedNow(state)}
                onPick={pickFromLegend}
              />
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
