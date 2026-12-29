/**
 * The study screens' sessions in the Android app: the phone's own and home's
 * from every other phone (`./home`). Device build only (`build.paths.ts`);
 * `./index` picks it inline.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react"

import type { HomeRead } from "@some-ui/core-utils"
import { localStorageOrNull } from "@some-ui/core-utils"
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query"

import { usePairing } from "@/lib/home-link"
import { whileWatched } from "@/lib/home-link/moved"
import type { SessionRecord } from "@/lib/tenant"
import { useSessions } from "@/lib/tenant"
import { homeIdsOf, readReceipt } from "@/lib/tenant/copy-receipt"

import { fromHomeAs } from "./at-home"
import type { StudySessions } from "./home"
import {
  homeSessionsCopy,
  refreshHomeSessions,
  studySessionsUnder,
  subscribeHomeSessions,
} from "./home"
import { instant, sessionsLetGo, sessionsLetGoMoved } from "./let-go"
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
  /**
   * One home didn't give: `name` is what the list calls it, null where the
   * phone has no room to list it, so it may be one.
   */
  | {
      readonly kind: "not-given"
      readonly name: string | null
      readonly again: () => void
    }

/**
 * The session `id` as home has it, beside this phone's own, on its page: null
 * where home has none. An older one is read whole as the page opens; one the
 * phone keeps whole is held on to while it is open, should it become an older
 * one meanwhile. Where home has more than the phone has room to list, one not
 * listed is asked for too, and an open one stays.
 */
export function useSessionAtHome(id: string): SessionAtHome | null {
  const queryClient = useQueryClient()
  const { data: own, isPending: isReadingOwn } = useSessions()
  const now = usePairing()
  // As the list has it, so one let go here opens nothing at its old address,
  // and one that left opens under the id this phone gave it.
  const known = useWithHome(own ?? NONE)
  const { sessions, fromHome, lines, past } = known
  const session = sessions.find((each) => each.id === id)
  const mayBePast =
    session === undefined &&
    past &&
    own?.some((each) => each.id === id) !== true
  const isUnlisted = mayBePast && !isReadingOwn
  const homeId = fromHome.get(id) ?? (isUnlisted ? lastHomeId(id) : "")
  const isShort = lines.has(id)
  const under = now.kind === "paired" ? now.id : ""
  const read = useQuery({
    ...olderSessionQuery(under, homeId),
    enabled: (isShort || isUnlisted) && under !== "",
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
    if (session === undefined) {
      if (!mayBePast) return null
      // Whose home to ask isn't known yet as the app starts.
      if (under === "")
        return now.kind === "reading" ? { kind: "asking" } : null
      if (!isUnlisted) return { kind: "asking" }
      if (data?.kind === "read")
        return mayShow(data.value)
          ? {
              kind: "whole",
              session: fromHomeAs(
                { ...data.value, id },
                { homeId, isLine: false }
              ),
            }
          : null
      if (data?.kind === "older" && !isFetching) return null
      if (data === undefined || isFetching) return { kind: "asking" }
      return {
        kind: "not-given",
        name: null,
        again: (): void => void refetch(),
      }
    }
    if (!isShort) return { kind: "whole", session }
    if (data?.kind === "read")
      return {
        kind: "whole",
        session: fromHomeAs(
          { ...session, ...bodyOf(data.value) },
          { homeId, isLine: false }
        ),
      }
    // Deleted there since the list was read.
    if (data?.kind === "older" && !isFetching) return null
    if (data === undefined || isFetching) return { kind: "asking" }
    return {
      kind: "not-given",
      name: session.name,
      again: (): void => void refetch(),
    }
    // oxlint-disable-next-line react/exhaustive-deps -- `known` moves as what was let go does, which `mayShow` reads itself
  }, [
    id,
    homeId,
    known,
    mayBePast,
    now.kind,
    session,
    isShort,
    isUnlisted,
    under,
    data,
    isFetching,
    refetch,
  ])
}

/** Home's id for this phone's session `id`, or `id`, as it is for any other. */
const lastHomeId = (id: string): string => {
  const storage = localStorageOrNull()
  return storage === null
    ? id
    : (homeIdsOf(readReceipt(storage), id).at(-1) ?? id)
}

/**
 * Whether one home gave for an address the list hasn't is shown: finished
 * (C2840), not let go here, and made before every one the list has room for,
 * since one made after them is missing for being deleted there.
 */
const mayShow = (session: SessionRecord): boolean =>
  session.status === "completed" &&
  homeSessionsCopy().held.every(
    (each) =>
      Number(instant(session.createdAt)) <= Number(instant(each.createdAt))
  ) &&
  !sessionsLetGo(localStorageOrNull()).made.includes(instant(session.createdAt))

/** Asks home for its sessions as the screen opens, as the app comes back to the front, and when home tells of another phone's write of one. */
export function useHomeRead(): void {
  useEffect(() => whileWatched("practiceSessions", refreshHomeSessions), [])
}
