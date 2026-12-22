/**
 * The takes needing attention (HEARD3, #3075) as a collection (EDGES, #3981;
 * C2652): every take home couldn't hear well, the attention kind's
 * (`lib/reconcile/kind`) `Collection`, newest first, under a chip for each
 * problem code (`lib/reconcile/codes`). Each plays here, shows what home
 * heard, and offers keep it, record it again, ask home to try again where
 * home will (`components/hear-again`, #3339), or delete it, where the build
 * deletes that kind; and, where the build links it, the way back to what
 * it was said for (its `across` edge). Renders `lib/reconcile/model.ts`'s
 * state and forwards taps; what was just done is one `Notice` over the
 * list; its words are `lib/reconcile/words.ts`'s.
 *
 * Delete is the build's: `onDelete` opens its delete path (My data's, LA19)
 * on one take, which tells the runtime what went (`ports.deletes`). Nothing
 * here deletes many: what a selection can do is Keep (C2654), which keeps
 * each take.
 */
import type { JSX, ReactNode } from "react"
import { useEffect, useState, useSyncExternalStore } from "react"
import { assertNever, cn } from "@some-ui/core-utils"
import type { ActEdge, PageLink, PreviewEdge } from "@some-ui/shared"
import { Button, Collection, Dot, Notice, Reading } from "@some-ui/shared"
import {
  HearAgainNote,
  HearAgainNotices,
} from "@soundbites/components/hear-again"
import { Unpaired } from "@soundbites/components/unpaired"
import { askable, hearAgainOf } from "@soundbites/lib/hear-again/model"
import { HEAR_AGAIN_WORDS } from "@soundbites/lib/hear-again/words"
import { LIBRARY_WORDS } from "@soundbites/lib/library/words"
import type { ProblemCode } from "@soundbites/lib/reconcile/codes"
import {
  ATTENTION_KIND,
  codesOfTake,
  kindOfTake,
  takeName,
} from "@soundbites/lib/reconcile/kind"
import type {
  AttentionTake,
  ReconcileIntent,
  ReconcileState,
} from "@soundbites/lib/reconcile/model"
import type {
  ReconcilePorts,
  ReconcileRuntime,
} from "@soundbites/lib/reconcile/runtime"
import { createReconcile } from "@soundbites/lib/reconcile/runtime"
import type { SourcePage } from "@soundbites/lib/reconcile/source"
import { RECONCILE_WORDS } from "@soundbites/lib/reconcile/words"

const WORDS = RECONCILE_WORDS

type Dispatch = (intent: ReconcileIntent) => void

export type TakeReconcileProps = {
  /** Home, as the build reaches it, a player, and its deletes. Read once. */
  ports: ReconcilePorts
  /** The app's way to pairing, shown while this phone isn't paired (ST34). */
  pair: ReactNode
  /** Whether home deletes this kind of take; absent, none is offered. */
  deletable?: ((take: AttentionTake) => boolean) | undefined
  /** "Delete…": opens the build's delete path on the one take. */
  onDelete?: ((take: AttentionTake) => void) | undefined
  /**
   * The build's link to the page a take can be said again from (its
   * `across` edge, `SourcePage`).
   */
  Link: PageLink<SourcePage>
  /**
   * Only these takes, by id (RETRY: the ones a render that couldn't finish
   * waits on), with a line over them (`banner`, its way to show all) and
   * what is said once none of them waits any more (`empty`). Absent, every
   * take needing attention.
   */
  only?:
    | {
        readonly ids: ReadonlySet<string>
        readonly banner: ReactNode
        readonly empty: ReactNode
      }
    | undefined
}

/** A code, with the dot that says it waits on the owner. */
const CodePill = ({ code }: { code: ProblemCode }): JSX.Element => (
  <span className="border-border bg-background inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs">
    <Dot meaning="attention" />
    {WORDS.codes[code].name}
  </span>
)

/** One take's words: what it is, what home heard, and why it waits. */
const TakeBody = ({
  take,
  state,
  keptForGood,
  runtime,
}: {
  take: AttentionTake
  state: ReconcileState
  keptForGood: boolean
  runtime: ReconcileRuntime
}): JSX.Element => {
  const { id } = take
  // What plays stops once its row leaves the screen with its Stop (a chip
  // picked that hides it, or Select).
  useEffect(() => (): void => runtime.hidden(id), [runtime, id])
  const codes = codesOfTake(take)
  const { language } = take.verdict
  const heard = take.heard ?? ""
  const first = codes[0]
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="text-muted-foreground text-xs font-bold tracking-wide uppercase">
        {kindOfTake(take)}
      </span>
      <span className="text-muted-foreground text-xs">
        {WORDS.said(take.recordedAt)}
      </span>
      <span className="text-muted-foreground text-xs">{WORDS.heardLabel}</span>
      <span
        className={cn(
          "text-sm break-words italic",
          heard === "" && "text-muted-foreground"
        )}
      >
        {heard !== ""
          ? `“${heard}”`
          : take.verdict.kind === "failed"
            ? WORDS.neverHeard
            : WORDS.heardNothing}
      </span>
      {codes.includes("off_language") && language !== null && (
        <span className="text-muted-foreground text-xs">
          {WORDS.heardAs(language.heard, language.expected)}
        </span>
      )}
      <span className="mt-1 flex flex-wrap gap-1.5">
        {codes.map((code) => (
          <CodePill key={code} code={code} />
        ))}
      </span>
      {first !== undefined && (
        <span className="text-muted-foreground text-xs">
          {WORDS.codes[first].line}
        </span>
      )}
      <HearAgainNote take={take} state={state} />
      {keptForGood && (
        <span className="text-muted-foreground text-xs">
          {WORDS.keptForGood}
        </span>
      )}
    </span>
  )
}

/**
 * Each take's body, over the screen's state. Named, not an inline arrow, for
 * `react/no-unstable-nested-components`.
 */
function bodyOf(
  state: ReconcileState,
  deletable: (take: AttentionTake) => boolean,
  runtime: ReconcileRuntime
): (take: AttentionTake) => JSX.Element {
  return (take: AttentionTake): JSX.Element => (
    <TakeBody
      take={take}
      state={state}
      keptForGood={!deletable(take)}
      runtime={runtime}
    />
  )
}

/** A take's Play, here. */
function previewOf(
  state: ReconcileState,
  dispatch: Dispatch
): (take: AttentionTake) => PreviewEdge {
  return (take) => {
    const { playback } = state
    const here = playback.kind !== "quiet" && playback.id === take.id
    const busy = here && playback.kind === "loading"
    const name = takeName(take)
    return {
      kind: "preview",
      how: "play",
      label: !here
        ? WORDS.play(name)
        : busy
          ? WORDS.fetching(name)
          : WORDS.stop(name),
      showing: here,
      busy,
      toggle: () => dispatch({ type: "play", id: take.id }),
    }
  }
}

/** What can be done to one take, right there. */
function actsOfTake(
  state: ReconcileState,
  dispatch: Dispatch,
  deletable: (take: AttentionTake) => boolean,
  onDelete: TakeReconcileProps["onDelete"]
): (take: AttentionTake) => ReadonlyArray<ActEdge> {
  // One request about takes at a time: while one is out, a tap does
  // nothing, and the notice over the list says what is under way.
  const busy = state.acting !== null || state.hearAgain.asking !== null
  return (take) => {
    const name = takeName(take)
    const act = (label: string, run: () => void, danger = false): ActEdge => ({
      kind: "act",
      label,
      named: WORDS.actName(label, name),
      run: (): void => {
        if (!busy) run()
      },
      ...(danger ? { danger } : {}),
    })
    const hearAgain = hearAgainOf(state, take)
    return [
      act(WORDS.acts.keep, () =>
        dispatch({ type: "act", id: take.id, act: "keep" })
      ),
      act(WORDS.acts.again, () =>
        dispatch({ type: "act", id: take.id, act: "again" })
      ),
      ...(hearAgain !== null && askable(hearAgain)
        ? [
            act(HEAR_AGAIN_WORDS.ask, () =>
              dispatch({ type: "hearAgain", id: take.id })
            ),
          ]
        : []),
      ...(onDelete !== undefined && deletable(take)
        ? [act(WORDS.acts.delete, () => onDelete(take), true)]
        : []),
    ]
  }
}

/** What a read of home came to, when it didn't list takes. */
const Unread = ({
  state,
  dispatch,
  pair,
}: {
  state: ReconcileState
  dispatch: Dispatch
  pair: ReactNode
}): JSX.Element | null => {
  const { read } = state
  switch (read.kind) {
    case "reading": {
      return <Reading>{LIBRARY_WORDS.reading}</Reading>
    }
    case "read": {
      return null
    }
    case "unpaired": {
      return <Unpaired line={LIBRARY_WORDS.unpaired} pair={pair} />
    }
    case "away":
    case "busy":
    case "older":
    case "unreadable": {
      return (
        <div className="flex flex-col gap-2">
          <p className="text-sm">{WORDS[read.kind]}</p>
          <Button
            type="button"
            variant="outline"
            className="self-start"
            onClick={() => dispatch({ type: "readAgain" })}
          >
            {LIBRARY_WORDS.readAgain}
          </Button>
        </div>
      )
    }
    default: {
      return assertNever(read)
    }
  }
}

/** What the last act came to, or that one is under way, over the list. */
const ActSaid = ({
  state,
  listing,
  dispatch,
}: {
  state: ReconcileState
  /** The list shows, and says itself what a Keep on many did. */
  listing: boolean
  dispatch: Dispatch
}): JSX.Element | null => {
  const dismiss = (): void => dispatch({ type: "noticeDismissed" })
  if (state.acting !== null) {
    // A Keep on many's wait is the collection's to say: one notice.
    return state.acting.many ? null : <Notice>{WORDS.acting}</Notice>
  }
  const { said } = state
  if (said === null) return null
  switch (said.kind) {
    case "kept": {
      return <Notice onDismiss={dismiss}>{WORDS.done[said.act]}</Notice>
    }
    case "settled": {
      return <Notice onDismiss={dismiss}>{WORDS.settled}</Notice>
    }
    case "keptMany": {
      // Once the run emptied the list, the collection is gone and the page
      // says it; while the list shows, the collection does.
      return listing ? null : (
        <Notice onDismiss={dismiss}>{WORDS.many.kept(said.n)}</Notice>
      )
    }
    case "notTaken":
    case "busy": {
      return (
        <Notice tone="danger" onDismiss={dismiss}>
          {said.kind === "busy" ? WORDS.phoneBusy : WORDS.notTaken}
        </Notice>
      )
    }
    default: {
      return assertNever(said)
    }
  }
}

/** What was just done, or is under way, over the list. */
const Said = ({
  state,
  listing,
  dispatch,
}: {
  state: ReconcileState
  listing: boolean
  dispatch: Dispatch
}): JSX.Element => (
  <>
    <ActSaid state={state} listing={listing} dispatch={dispatch} />
    <HearAgainNotices
      state={state}
      onDismiss={() => dispatch({ type: "hearAgainDismissed" })}
    />
    {state.unplayable !== null && (
      <Notice
        tone="danger"
        onDismiss={() => dispatch({ type: "unplayableDismissed" })}
      >
        {LIBRARY_WORDS.unplayable}
      </Notice>
    )}
  </>
)

const NOT_DELETABLE = (): boolean => false

export const TakeReconcile = ({
  ports,
  pair,
  deletable = NOT_DELETABLE,
  onDelete,
  Link,
  only,
}: TakeReconcileProps): JSX.Element => {
  /* oxlint-disable-next-line owner-guard/no-mount-snapshot -- the runtime is made once per mount, as Studio's screens' are */
  const [runtime] = useState(() => createReconcile(ports))
  useEffect(() => runtime.attach(), [runtime])
  const state = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot)
  const { dispatch } = runtime
  const page = state.read.kind === "read" ? state.read.page : null
  const listed = page?.takes ?? []
  const takes =
    only === undefined ? listed : listed.filter(({ id }) => only.ids.has(id))
  const listing = page !== null && takes.length > 0
  return (
    <div className="flex flex-col gap-4">
      <Said state={state} listing={listing} dispatch={dispatch} />
      <Unread state={state} dispatch={dispatch} pair={pair} />
      {page !== null && only?.banner}
      {/* None of them listed says none waits only when home listed all. */}
      {page !== null &&
        only !== undefined &&
        takes.length === 0 &&
        page.total <= listed.length &&
        only.empty}
      {page !== null &&
        only === undefined &&
        takes.length === 0 &&
        page.total === 0 && (
          <p className="text-muted-foreground text-sm">{WORDS.none}</p>
        )}
      {page !== null &&
        takes.length === 0 &&
        (only === undefined ? page.total > 0 : page.total > listed.length) && (
          <div className="flex flex-col gap-2">
            <p className="text-sm">{WORDS.noneShown(page.total)}</p>
            <Button
              type="button"
              variant="outline"
              className="self-start"
              onClick={() => dispatch({ type: "readAgain" })}
            >
              {LIBRARY_WORDS.readAgain}
            </Button>
          </div>
        )}
      {listing && (
        <>
          {only === undefined && takes.length > 0 && (
            <p className="text-muted-foreground text-sm" aria-live="polite">
              {WORDS.shown(takes.length, page.total)}
            </p>
          )}
          <Collection
            kind={ATTENTION_KIND}
            records={takes}
            body={bodyOf(state, deletable, runtime)}
            preview={previewOf(state, dispatch)}
            actsOf={actsOfTake(state, dispatch, deletable, onDelete)}
            runs={{ keep: runtime.keepMany }}
            empty={WORDS.none}
            Link={Link}
          />
        </>
      )}
    </div>
  )
}

export type AttentionWayInProps = {
  /** Home, as the build reaches it. Read once. */
  ports: ReconcilePorts
  /** The way to the page, around the tile's body. */
  wayIn: (body: ReactNode) => ReactNode
}

/**
 * The way in to the takes needing attention, on Takes' first page (HEARD3):
 * how many wait, with the dot that says they wait on the owner. It shows
 * only while home lists one; otherwise nothing.
 */
export const AttentionWayIn = ({
  ports,
  wayIn,
}: AttentionWayInProps): JSX.Element | null => {
  /* oxlint-disable-next-line owner-guard/no-mount-snapshot -- the runtime is made once per mount, as Studio's screens' are */
  const [runtime] = useState(() => createReconcile(ports))
  useEffect(() => runtime.attach(), [runtime])
  const { read } = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot)
  if (read.kind !== "read" || read.page.total === 0) return null
  return (
    <>
      {wayIn(
        <span className="flex w-full flex-col gap-1.5">
          <span className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm font-bold">
              <Dot meaning="attention" className="size-2.5" />
              {WORDS.heading}
            </span>
            <span className="text-2xl leading-none font-bold tabular-nums">
              {read.page.total}
            </span>
          </span>
          <span className="text-sm">{WORDS.wayIn(read.page.total)}</span>
          <span className="text-muted-foreground text-xs">
            {WORDS.wayInLine}
          </span>
        </span>
      )}
    </>
  )
}
