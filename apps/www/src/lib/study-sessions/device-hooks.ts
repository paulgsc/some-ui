/**
 * The study screens' sessions in the Android app: the phone's own and home's
 * from every other phone (`./home`). Device build only (`build.paths.ts`);
 * `./index` picks it inline.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react"

import type { HomeRead } from "@some-ui/core-utils"
import { localStorageOrNull } from "@some-ui/core-utils"
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query"

import type { LeftSession } from "@/lib/device-backend/sessions-left"
import { usePairing } from "@/lib/home-link"
import { whileWatched } from "@/lib/home-link/moved"
import type { SessionRecord } from "@/lib/tenant"
import { useSessions } from "@/lib/tenant"
import { homeIdsOf, readReceipt } from "@/lib/tenant/copy-receipt"

import { atHomeAs, fromHomeAs } from "./at-home"
import type { StudySessions } from "./home"
import {
  homeSessionsCopy,
  refreshHomeSessions,
  studySessionsUnder,
  subscribeHomeSessions,
} from "./home"
import { leftKey, ownKey, sessionsLeftKey } from "./keys"
import { sessionsLeft } from "./left"
import {
  instant,
  letGoSince,
  sessionsLetGo,
  sessionsLetGoMoved,
} from "./let-go"
import { bodyOf, readStudySession } from "./older"

const NONE: ReadonlyArray<SessionRecord> = []

const leftQuery = queryOptions({
  queryKey: sessionsLeftKey,
  queryFn: sessionsLeft.every,
  // The phone's own record, read offline too (OFW1).
  networkMode: "always",
  refetchOnMount: true,
})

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
  const { data: left } = useQuery(leftQuery)
  return useMemo(
    () =>
      studySessionsUnder(
        own,
        held,
        now.kind === "paired"
          ? { kind: "paired", id: paired ?? "" }
          : { kind: now.kind },
        left ?? []
      ),
    // oxlint-disable-next-line react/exhaustive-deps -- `letGo` moves as what the phone remembers does, which `studySessionsUnder` reads itself
    [own, held, now.kind, paired, letGo, left]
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
   * phone hasn't that either; `isOnHome` false where it has no room to list
   * it, so it may be one; `again` null on a phone paired with none.
   */
  | {
      readonly kind: "not-given"
      readonly name: string | null
      readonly isOnHome: boolean
      readonly again: (() => void) | null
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
  const { sessions, missing, past } = known
  const { data: left, isLoading } = useQuery(leftQuery)
  const session = sessions.find((each) => each.id === id)
  const listed = session === undefined ? null : atHomeAs(session)
  // One that left and the list hasn't now is asked for by itself.
  const away = missing.get(id)
  const mayBePast =
    session === undefined &&
    away === undefined &&
    past &&
    own?.some((each) => each.id === id) !== true
  // Which are this phone's own, and which left it, is being read.
  const isReading = isReadingOwn || isLoading
  const isUnlisted = mayBePast && !isReading
  const homeId =
    listed?.homeId ?? away?.homeId ?? (isUnlisted ? lastHomeId(id) : "")
  const isShort = listed?.isLine === true
  const under = now.kind === "paired" ? now.id : ""
  const isAsked = (isShort || away !== undefined || isUnlisted) && under !== ""
  const read = useQuery({
    ...olderSessionQuery(under, homeId),
    enabled: isAsked,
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
    const isPending = data === undefined || isFetching
    if (session === undefined) {
      if (away === undefined && !mayBePast)
        // Which left, or whose the phone is, is being read: not known yet to be none.
        return isLoading || now.kind === "reading" ? { kind: "asking" } : null
      // Whose home to ask isn't known yet as the app starts.
      if (now.kind === "reading") return { kind: "asking" }
      if (away === undefined) {
        if (under === "") return null
        if (isReading) return { kind: "asking" }
        if (data?.kind === "older" && !isFetching) return null
      }
      if (data?.kind === "read") {
        if (away === undefined && !mayShow(data.value, left ?? [])) return null
        if (away === undefined || ownKey(data.value) === leftKey(away))
          return {
            kind: "whole",
            session: fromHomeAs(
              {
                ...data.value,
                id,
                ...(away === undefined ? {} : { updatedAt: away.updatedAt }),
              },
              { homeId, isLine: false }
            ),
          }
      }
      if (isAsked && isPending) return { kind: "asking" }
      return {
        kind: "not-given",
        name: null,
        isOnHome: away !== undefined,
        again: under === "" ? null : (): void => void refetch(),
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
    if (isPending) return { kind: "asking" }
    return {
      kind: "not-given",
      name: session.name,
      isOnHome: true,
      again: (): void => void refetch(),
    }
    // oxlint-disable-next-line react/exhaustive-deps -- `known` moves as what was let go does, which `mayShow` reads itself
  }, [
    id,
    homeId,
    known,
    away,
    left,
    mayBePast,
    isReading,
    isLoading,
    isAsked,
    now.kind,
    session,
    isShort,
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
const mayShow = (
  session: SessionRecord,
  left: ReadonlyArray<LeftSession>
): boolean =>
  session.status === "completed" &&
  homeSessionsCopy().held.every(
    (each) =>
      Number(instant(session.createdAt)) <= Number(instant(each.createdAt))
  ) &&
  !letGoSince(left).has(instant(session.createdAt)) &&
  !sessionsLetGo(localStorageOrNull()).made.includes(instant(session.createdAt))

/** Asks home for its sessions as the screen opens, as the app comes back to the front, and when home tells of another phone's write of one. */
export function useHomeRead(): void {
  useEffect(() => whileWatched("practiceSessions", refreshHomeSessions), [])
}
