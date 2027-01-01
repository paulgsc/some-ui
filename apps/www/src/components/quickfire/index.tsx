/**
 * Quickfire (QF2, paulgsc/some-ui#4471): the week's sets, and one set as a
 * deck. A card is two steps: pick a choice, then, when the owner wants, say
 * why aloud. Nothing on it says whether the pick was right, by a word, a
 * colour or an order; the picked choice only looks picked. It renders the
 * runtime's snapshot and forwards taps (`@/lib/quickfire`).
 */
import type { JSX } from "react"
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import type { QuickfireCard, QuickfireSet } from "@some-ui/interview-week"
import { reasonRef, roundOf } from "@some-ui/interview-week"
import {
  Button,
  CardLink,
  CardLinkBody,
  CodeCard,
  CopyFallback,
  DecisionPick,
  Notice,
  PagedDeck,
  RefusalNotice,
  TakeItem,
  toPage,
  useTakePattern,
} from "@some-ui/shared"
import { takeItemView } from "@some-ui/voice-capture"

import { useMinuteClock } from "@/lib/clock"
import { useNoCards } from "@/lib/home-link/quickfire"
import type { QuickfireTakes } from "@/lib/quickfire"
import type { Quickfire, QuickfireSnapshot } from "@/lib/quickfire/runtime"
import {
  isAnswered,
  pickedOf,
  pickOn,
  saidForOf,
} from "@/lib/quickfire/runtime"
import { QUICKFIRE_WORDS as WORDS } from "@/lib/quickfire/words"

export type QuickfireProps = {
  readonly quickfire: Quickfire
  readonly takes: QuickfireTakes
  /** The set open, by its id; null for the week's list. */
  readonly open: string | null
  readonly onOpen: (set: string | null) => void
}

type TakeItemView = ReturnType<typeof takeItemView>

/** What a card's reason looks like now, and the take that stands on it. */
function useReason(takes: QuickfireTakes, line: string): TakeItemView {
  const taken = useTakePattern(takes.pattern)
  const kept = useSyncExternalStore(takes.subscribe, takes.getSnapshot)
  return takeItemView(taken, kept.takes, line, takes.pattern.options)
}

/** Asks home what it heard in `take`, again each minute while it has yet to. */
function useHearing(quickfire: Quickfire, take: string | undefined): void {
  const minute = useMinuteClock().getTime()
  useEffect(() => {
    if (take !== undefined) quickfire.hear(take)
  }, [quickfire, take, minute])
}

/** The spoken reason of the card on screen, on the take pattern. */
const Reason = ({
  line,
  takes,
  view,
  onSay,
  saidFor,
}: {
  line: string
  takes: QuickfireTakes
  view: TakeItemView
  /** Starts a reason, in place of the take named, or stops the one under way. */
  onSay: (supersedes: string | null) => void
  /** The letter the reason shown was said for; null when nothing tells. */
  saidFor: string | null
}): JSX.Element => {
  const { pattern } = takes
  const kept = useSyncExternalStore(takes.subscribe, takes.getSnapshot)
  // The card left, or the page: a take under way stops and is kept.
  useEffect(() => (): void => pattern.leave(), [pattern, line])
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{WORDS.sayWhy}</h3>
      <TakeItem
        view={view}
        label={WORDS.sayWhy}
        fullPage="sendHome"
        full={kept.noRoom === null ? undefined : WORDS.noRoom[kept.noRoom]}
        onTap={() => onSay(view.supersedes)}
        onPlay={pattern.play}
        onRedo={onSay}
      />
      {saidFor !== null && (
        <p className="text-muted-foreground text-sm">
          {WORDS.saidFor(saidFor)}
        </p>
      )}
    </section>
  )
}

const CopyForChat = ({
  line,
  copy,
  onCopy,
  onClose,
}: {
  line: string
  copy: QuickfireSnapshot["copy"]
  onCopy: () => void
  onClose: () => void
}): JSX.Element => (
  <div className="flex flex-col gap-2">
    <Button variant="outline" onClick={onCopy}>
      {WORDS.copy}
    </Button>
    {copy.what === line && copy.kind === "copied" && (
      <Notice key={copy.seq} onDismiss={onClose}>
        {WORDS.copied}
      </Notice>
    )}
    {copy.what === line && copy.kind === "failed" && (
      <CopyFallback label={WORDS.copyFailed} text={copy.text} />
    )}
  </div>
)

const Card = ({
  set,
  card,
  held,
  snapshot,
  quickfire,
  takes,
}: {
  set: string
  card: QuickfireCard
  held: boolean
  snapshot: QuickfireSnapshot
} & Pick<QuickfireProps, "quickfire" | "takes">): JSX.Element => {
  const line = reasonRef(set, card.id)
  const picked = pickedOf(snapshot.picks, set, card.id)
  const view = useReason(takes, line)
  const said = view.current.at(0)?.take
  // One home deleted is held nowhere, so there is nothing to ask of it.
  const heardOf = said?.deleted === undefined ? said?.id : undefined
  useHearing(quickfire, heardOf)
  // The card left, by any way out: what was said of its copy goes with it.
  useEffect(() => quickfire.closeCopy, [quickfire, line])
  return (
    <article className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        {card.kind === "knowledge" && (
          <p className="text-muted-foreground text-xs font-semibold">
            {WORDS.level(card.level)}
          </p>
        )}
        <h2 className="text-lg font-bold text-balance">{card.question}</h2>
      </header>
      {card.code !== undefined && (
        <CodeCard
          code={card.code.text}
          language={card.code.language}
          label={WORDS.code}
          appearance="code"
        />
      )}
      <DecisionPick
        options={card.choices.map(({ id, text }) => ({
          id,
          decision: text,
          recommended: false,
        }))}
        picked={picked === null ? null : { kind: "option", option: picked }}
        onPick={(pick) => {
          if (pick.kind === "option") quickfire.pick(set, card.id, pick.option)
        }}
        words={{ label: card.question }}
        disabled={held}
      />
      {picked !== null && (
        <>
          <p className="text-muted-foreground text-sm">{WORDS.told}</p>
          <Reason
            line={line}
            takes={takes}
            view={view}
            onSay={(supersedes) =>
              takes.say(line, supersedes, pickOn(snapshot.picks, line))
            }
            saidFor={
              said === undefined
                ? null
                : (saidForOf(snapshot, said.id)?.choice ?? null)
            }
          />
          <CopyForChat
            line={line}
            copy={snapshot.copy}
            onCopy={() => quickfire.copy(set, card.id, said?.id)}
            onClose={quickfire.closeCopy}
          />
          {/* As tall before the words come as after, so Prev and Next stay put (HS1). */}
          {heardOf !== undefined && (
            <section className="flex flex-col gap-1">
              <h3 className="text-sm font-semibold">{WORDS.heard}</h3>
              <p
                data-scroll-intent
                className={
                  // scroll-intent: a minute's words in a box of one height
                  "text-muted-foreground h-20 overflow-y-auto text-sm [overflow-wrap:anywhere]"
                }
              >
                {WORDS.heardWords(snapshot.heard.get(heardOf))}
              </p>
            </section>
          )}
        </>
      )}
    </article>
  )
}

/** Where a set opens: its first card not picked yet, or its first of all. */
const pageToOpen = (
  { id: set, cards }: QuickfireSet,
  { picks }: QuickfireSnapshot
): number =>
  Math.max(
    0,
    cards.findIndex(({ id }) => pickedOf(picks, set, id) === null)
  )

const Deck = ({
  set,
  initialPage,
  snapshot,
  quickfire,
  takes,
  onOpen,
}: {
  set: QuickfireSet
  initialPage: number
  snapshot: QuickfireSnapshot
} & Omit<QuickfireProps, "open">): JSX.Element => {
  const [page, setPage] = useState(initialPage)
  const held = useTakePattern(takes.pattern).take.kind !== "idle"
  // Another phone may have changed a pick on it since this one last asked.
  useEffect(() => {
    quickfire.opened(set.id)
    return (): void => quickfire.opened(null)
  }, [quickfire, set.id])
  return (
    <div className="flex flex-1 flex-col gap-4">
      <Button
        variant="ghost"
        className="self-start"
        disabled={held}
        onClick={() => onOpen(null)}
      >
        {WORDS.back}
      </Button>
      <PagedDeck
        page={page}
        pageCount={set.cards.length}
        onPage={setPage}
        label={WORDS.cards}
        held={held}
      >
        {set.cards.slice(page, page + 1).map((card) => (
          <Card
            key={card.id}
            set={set.id}
            card={card}
            held={held}
            snapshot={snapshot}
            quickfire={quickfire}
            takes={takes}
          />
        ))}
      </PagedDeck>
    </div>
  )
}

/** The week's rounds: those still to answer, then those answered, newest first. */
const Rounds = ({
  snapshot: { sets, picks },
  onOpen,
}: {
  snapshot: QuickfireSnapshot
} & Pick<QuickfireProps, "onOpen">): JSX.Element => {
  const newestFirst = [...sets].sort((a, b) => roundOf(b) - roundOf(a))
  const answered = newestFirst.filter((set) => isAnswered(set, picks))
  const newest = (set: QuickfireSet): boolean =>
    newestFirst.find(({ topic }) => topic === set.topic) === set
  const card = (set: QuickfireSet, line: string): JSX.Element => (
    <CardLink key={set.id} asChild className="p-4">
      <button type="button" onClick={() => onOpen(set.id)}>
        <CardLinkBody className="gap-0">
          <span className="font-bold">{WORDS.set(set)}</span>
          <span className="text-muted-foreground text-sm">{line}</span>
        </CardLinkBody>
      </button>
    </CardLink>
  )
  return (
    <>
      {newestFirst
        .filter((set) => !answered.includes(set))
        .map((set) => card(set, WORDS.openUntil(set)))}
      {answered.length > 0 && (
        <h2 className="text-sm font-semibold">{WORDS.answered}</h2>
      )}
      {answered.map((set) =>
        card(set, newest(set) ? WORDS.next(set.topic) : WORDS.openUntil(set))
      )}
    </>
  )
}

export const QuickfireScreen = ({
  quickfire,
  takes,
  open,
  onOpen,
}: QuickfireProps): JSX.Element => {
  const snapshot = useSyncExternalStore(
    quickfire.subscribe,
    quickfire.getSnapshot
  )
  // A week ends, or a set comes, while the page stays open.
  const minute = useMinuteClock().getTime()
  useEffect(() => quickfire.refresh(), [quickfire, minute])
  useEffect(() => quickfire.watch(), [quickfire])
  const noCards = useNoCards(snapshot.sets.length === 0)
  const set = snapshot.sets.find(({ id }) => id === open)
  // Its week ended, or this phone never held it: the list, address and all.
  const isGone = open !== null && set === undefined
  const leave = useEffectEvent((): void => onOpen(null))
  // Left once a set, though a development build runs each mount's effects twice.
  const left = useRef(false)
  useEffect(() => {
    if (isGone && !left.current) leave()
    left.current = isGone
  }, [isGone])
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4">
      {snapshot.notKept && (
        <RefusalNotice
          refusal={toPage(WORDS.notKept, "phoneStorage")}
          onDismiss={quickfire.closeNotKept}
        />
      )}
      {set === undefined ? (
        <>
          <header className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold tracking-tight">{WORDS.title}</h1>
            <p className="text-muted-foreground">{noCards ?? WORDS.line}</p>
          </header>
          <Rounds snapshot={snapshot} onOpen={onOpen} />
        </>
      ) : (
        <Deck
          key={set.id}
          set={set}
          initialPage={pageToOpen(set, snapshot)}
          snapshot={snapshot}
          quickfire={quickfire}
          takes={takes}
          onOpen={onOpen}
        />
      )}
    </div>
  )
}
