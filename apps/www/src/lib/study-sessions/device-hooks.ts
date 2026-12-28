/**
 * The study screens' sessions in the Android app: the phone's own and home's
 * from every other phone (`./home`). Device build only (`build.paths.ts`);
 * `./index` picks it inline.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react"

import type { HomeRead } from "@some-ui/core-utils"
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query"

import { usePairing } from "@/lib/home-link"
import { whileWatched } from "@/lib/home-link/moved"
import type { SessionRecord } from "@/lib/tenant"
import { useSessions } from "@/lib/tenant"

import type { StudySessions } from "./home"
import {
  homeSessionsCopy,
  refreshHomeSessions,
  studySessionsUnder,
  subscribeHomeSessions,
} from "./home"
import { sessionsLetGoMoved } from "./let-go"
import { bodyOf, readStudySession } from "./older"

const NONE: ReadonlyArray<SessionRecord> = []

/** `own` with home's beside it, as home last gave them. */
export function useWithHome(own: ReadonlyArray<SessionRecord>): StudySessions {
  const held = useSyncExternalStore(subscribeHomeSessions, homeSessionsCopy)
  // What this phone sent is known only once its pairing is read, which can
  // come after the list and leave the copy as it was.
  const now = usePairing()
  const paired = now.kind === "paired" ? now.id : null
  const letGo = useSyncExternalStore(
    sessionsLetGoMoved.subscribe,
    sessionsLetGoMoved.getSnapshot
  )
  return useMemo(
    () =>
      studySessionsUnder(
        own,
        held,
        now.kind === "paired"
          ? { kind: "paired", id: paired ?? "" }
          : { kind: now.kind }
      ),
    // oxlint-disable-next-line react/exhaustive-deps -- `letGo` moves as what the phone remembers does, which `studySessionsUnder` reads itself
    [own, held, now.kind, paired, letGo]
  )
}

/** That read for a page, by the pairing it is asked under: another home's answer is never shown. */
const olderSessionQuery = (
  pairing: string,
  homeId: string
): ReturnType<
  typeof queryOptions<
    HomeRead<SessionRecord>,
    Error,
    HomeRead<SessionRecord>,
    readonly ["home-study-session", string, string]
  >
> =>
  queryOptions({
    queryKey: ["home-study-session", pairing, homeId] as const,
    queryFn: () => readStudySession(homeId),
    // Once read it is kept, even where every query is asked again: a finished
    // session doesn't change, and an answer that came to nothing never takes
    // the place of one being played. One not given is asked for at each
    // opening, and as the network comes back.
    staleTime: ({ state }) => (state.data?.kind === "read" ? "static" : 0),
    refetchOnMount: true,
    refetchOnReconnect: true,
    // Being away from home is the link's to say, offline too.
    networkMode: "always",
  })

/** A session this phone holds none of, on its own page. */
export type SessionAtHome =
  | { readonly kind: "whole"; readonly session: SessionRecord }
  /** An older one, being read from home. */
  | { readonly kind: "asking" }
  /** An older one home didn't give: `name` is what the list calls it. */
  | {
      readonly kind: "not-given"
      readonly name: string
      readonly again: () => void
    }

/**
 * The session `id` as home has it, beside this phone's own, on its page: null
 * where home has none. An older one is read whole as the page opens; one the
 * phone keeps whole is held on to while it is open, should it become an older
 * one meanwhile.
 */
export function useSessionAtHome(id: string): SessionAtHome | null {
  const queryClient = useQueryClient()
  const { data: own } = useSessions()
  const now = usePairing()
  // As the list has it, so one let go here opens nothing at its old address,
  // and one that left opens under the id this phone gave it.
  const { sessions, fromHome, lines } = useWithHome(own ?? NONE)
  const session = sessions.find((each) => each.id === id)
  const homeId = fromHome.get(id) ?? ""
  const isShort = lines.has(id)
  const under = now.kind === "paired" ? now.id : ""
  const read = useQuery({
    ...olderSessionQuery(under, homeId),
    enabled: isShort && under !== "",
  })
  const whole = session !== undefined && !isShort ? session : null
  useEffect(() => {
    if (whole === null || homeId === "") return
    queryClient.setQueryData(olderSessionQuery(under, homeId).queryKey, {
      kind: "read",
      value: whole,
    })
  }, [queryClient, whole, under, homeId])
  const { data, refetch, isFetching } = read
  return useMemo((): SessionAtHome | null => {
    if (session === undefined) return null
    if (!isShort) return { kind: "whole", session }
    if (data?.kind === "read")
      return { kind: "whole", session: { ...session, ...bodyOf(data.value) } }
    // Deleted there since the list was read.
    if (data?.kind === "older" && !isFetching) return null
    if (data === undefined || isFetching) return { kind: "asking" }
    return {
      kind: "not-given",
      name: session.name,
      again: (): void => void refetch(),
    }
  }, [session, isShort, data, isFetching, refetch])
}

/** Asks home for its sessions as the screen opens, as the app comes back to the front, and when home tells of another phone's write of one. */
export function useHomeRead(): void {
  useEffect(() => whileWatched("practiceSessions", refreshHomeSessions), [])
}
