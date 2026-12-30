/**
 * What a pull reads again, but for what home answered moments ago (HERD5):
 * every query a mounted screen is showing, every
 * matched route's loader (each only a `headStart`, so a
 * failing one leaves the page as it is), and what each shown screen
 * registered past the query cache (`./refreshers`, PULL1).
 */
import { isRecord } from "@some-ui/core-utils"

import type { CheckEnd } from "./model"
import { CHECK_MS, justRead } from "./policy"
import type { Refreshers } from "./refreshers"
import { screenRefreshers } from "./refreshers"
import type { PullPorts } from "./runtime"
import { PULL_WORDS } from "./words"
import { writtenSince } from "./written"

/**
 * The query cache's calls a pull makes: read again every query a mounted
 * screen shows, then look for one whose read failed or still waits for a
 * connection. The app's `QueryClient` is one.
 */
export type PullCache = {
  readonly refetchQueries: (
    filters: {
      readonly type: "active"
      readonly predicate: (query: PulledQuery) => boolean
    },
    options: { readonly cancelRefetch: boolean }
  ) => Promise<void>
  readonly getQueryCache: () => {
    readonly findAll: (filters: {
      readonly type: "active"
    }) => ReadonlyArray<PulledQuery>
  }
}

/** A query as a pull looks at it. */
type PulledQuery = {
  readonly options: { readonly networkMode?: string | undefined }
  readonly state: {
    readonly data: unknown
    readonly dataUpdateCount: number
    readonly dataUpdatedAt: number
    readonly fetchStatus: string
    readonly isInvalidated: boolean
    readonly status: string
  }
}

/** The kinds a read that brought no answer resolves to, where it doesn't throw. */
const NO_ANSWER: ReadonlySet<unknown> = new Set([
  "away",
  "busy",
  "unreachable",
  "unread",
  "unreadable",
])

/** Whether `data` says, in whole or in one of its parts, that home gave no answer. */
const gaveNoAnswer = (data: unknown): boolean =>
  Array.isArray(data)
    ? data.some(gaveNoAnswer)
    : isRecord(data) && NO_ANSWER.has(data.kind)

/**
 * Whether `query` was answered moments ago (HERD5), so a pull leaves it.
 * Only one read over the network: the phone's own records (`always`) cost
 * home nothing, and may change with nothing told here.
 */
const justAnswered = (query: PulledQuery): boolean => {
  const { options, state } = query
  return (
    options.networkMode === "online" &&
    !writtenSince(query) &&
    state.status === "success" &&
    state.fetchStatus !== "paused" &&
    !state.isInvalidated &&
    !gaveNoAnswer(state.data) &&
    justRead(state.dataUpdatedAt, Date.now())
  )
}

/** Whether the phone has a connection, as the cache sees it (`onlineManager`). */
export type PullNetwork = { readonly isOnline: () => boolean }

/**
 * The router's two calls a pull makes: re-run the loaders, and hear a route
 * change. The app's router is one.
 */
export type PullRouter = {
  readonly invalidate: () => Promise<void>
  readonly subscribe: (
    type: "onBeforeNavigate",
    listener: (event: { readonly pathChanged: boolean }) => void
  ) => () => void
}

const OFFLINE: CheckEnd = { kind: "offline" }

/**
 * The ports over the app's query cache, router, connection and the screens'
 * refreshers (`./refreshers`).
 */
export function readsOnScreen(
  queryClient: PullCache,
  router: PullRouter,
  network: PullNetwork,
  refreshers: Refreshers = screenRefreshers
): PullPorts {
  const active = (): ReturnType<
    ReturnType<PullCache["getQueryCache"]>["findAll"]
  > => queryClient.getQueryCache().findAll({ type: "active" })
  // A read that finds no connection pauses, and `refetchQueries` does not
  // wait for it: nothing was read, whatever it resolved, and a paused query
  // keeps any error from before, so it is looked for first.
  const paused = (): boolean =>
    active().some((query) => query.state.fetchStatus === "paused")
  // A failed read is found in the cache, not thrown: with `throwOnError` the
  // cache leaves a paused read's promise uncaught, and it rejects unhandled
  // once that read is cancelled.
  const failed = (): boolean =>
    active().some((query) => query.state.status === "error")
  /** One of them failed and isn't being tried again, while others are out. */
  const gaveUp = (): boolean =>
    active().some(
      ({ state }) => state.status === "error" && state.fetchStatus === "idle"
    )
  /** When a pull last asked the page's queries. */
  let askedAt = -Infinity
  /** The last pull's page, and how it ended; null while it is out. */
  let onPageNow: { end: ReadonlyArray<string> | "offline" | null } = { end: [] }
  const unreadOf = (what: ReadonlyArray<string>): CheckEnd => {
    const last = refreshers.lastRead(what)
    return { kind: "unread", what, ...(last === null ? {} : { last }) }
  }
  /** The page's queries and loaders: offline, or what could not be read. */
  const page = (): Promise<ReadonlyArray<string> | "offline"> => {
    // A read an earlier pull asked, let go of (WT1) but still out, is joined
    // for as long as a pull may take (HERD2), never sent beside itself.
    const cancelRefetch = Date.now() - askedAt >= CHECK_MS
    if (cancelRefetch) askedAt = Date.now()
    return Promise.all([
      queryClient.refetchQueries(
        {
          type: "active",
          predicate: (query) => !justAnswered(query),
        },
        { cancelRefetch }
      ),
      router.invalidate(),
    ]).then(
      () => (paused() ? "offline" : failed() ? [PULL_WORDS.page] : []),
      () => (paused() ? "offline" : [PULL_WORDS.page])
    )
  }
  return {
    readAgain: async (): Promise<CheckEnd> => {
      // No connection: nothing is asked, neither the page nor its screens.
      if (!network.isOnline()) return OFFLINE
      // Before anything reads: no read of this pull meets a hold it lets go.
      refreshers.prepare()
      // Its own object: a pull let go of that ends later says nothing of this one.
      const mine: typeof onPageNow = { end: null }
      onPageNow = mine
      const reading = page()
      void reading.then((end) => {
        mine.end = end
      })
      const [onPage, registered] = await Promise.all([
        reading,
        refreshers.checkAll(),
      ])
      if (onPage === "offline") return OFFLINE
      const what = [...new Set([...onPage, ...registered])]
      return what.length === 0 ? { kind: "read" } : unreadOf(what)
    },
    soFar: (): CheckEnd => {
      const { end } = onPageNow
      if (end === "offline" || paused() || !network.isOnline()) return OFFLINE
      const { unread, still } = refreshers.soFar()
      const onPage = end ?? (gaveUp() ? [PULL_WORDS.page] : [])
      const what = [...new Set([...onPage, ...unread])]
      if (what.length > 0) return unreadOf(what)
      const out = [...(end === null ? [PULL_WORDS.page] : []), ...still]
      // Nothing it can say is out: only what a pull never names (`unsaid`).
      return out.length === 0
        ? { kind: "read" }
        : { kind: "still", what: [...new Set(out)] }
    },
    onLeave: (listener) =>
      router.subscribe("onBeforeNavigate", (event) => {
        if (event.pathChanged) listener()
      }),
    now: () => Date.now(),
  }
}
