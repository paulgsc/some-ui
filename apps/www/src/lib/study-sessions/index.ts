/**
 * The sessions a study screen shows. In the Android app they are the
 * phone's own and, once it is paired, those finished on another phone or on
 * the web, as home last gave them (HOME-STATE HS3, #4050; `./home`); every other build
 * shows its own store's alone. What sends, clears or exports sessions reads
 * the phone's own instead (`lib/tenant`'s `useSessions`).
 */
import { useMemo } from "react"
import type { UseMutationResult } from "@tanstack/react-query"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import type { QueryOutcome } from "@/lib/query-outcome"
import { queryOutcome } from "@/lib/query-outcome"
import type { SessionRecord } from "@/lib/tenant"
import { sessionsKey, useSessions } from "@/lib/tenant"

import { studyAgain } from "./again"
import type { SessionAtHome } from "./device-hooks"
import { useHomeRead, useSessionAtHome, useWithHome } from "./device-hooks"
import type { StudySessions } from "./home"
import { sessionsLeft } from "./left"
import { wholeStudySession } from "./older"

export type { StudySessions } from "./home"

const NONE: ReadonlyArray<SessionRecord> = []
const ALONE: Omit<StudySessions, "sessions"> = {
  fromHome: new Set(),
  left: new Set(),
  missing: new Map(),
  past: false,
}

const useOwnAlone = (own: ReadonlyArray<SessionRecord>): StudySessions =>
  useMemo(() => ({ ...ALONE, sessions: own }), [own])

/** Picked inline, so no other build ships the Android app's. */
const useBeside: typeof useWithHome =
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? useWithHome : useOwnAlone
const useAtHome: typeof useSessionAtHome =
  import.meta.env.VITE_DEVICE_BACKEND === "true"
    ? useSessionAtHome
    : (): null => null
const wholeOf: typeof wholeStudySession =
  import.meta.env.VITE_DEVICE_BACKEND === "true"
    ? wholeStudySession
    : (session): Promise<SessionRecord> => Promise.resolve(session)
const hasLeft: typeof sessionsLeft.has =
  import.meta.env.VITE_DEVICE_BACKEND === "true"
    ? sessionsLeft.has
    : (): Promise<boolean> => Promise.resolve(false)
const useRead: () => void =
  import.meta.env.VITE_DEVICE_BACKEND === "true"
    ? useHomeRead
    : (): void => undefined

/**
 * The sessions as last read, for what isn't itself a study screen (a
 * reminder, a soundbite's note of where things stood); it asks home nothing.
 */
export function useStudySessionsKnown(): StudySessions {
  const { data } = useSessions()
  return useBeside(data ?? NONE)
}

/**
 * A study screen's sessions: the phone's own read as `queryOutcome` says it,
 * with home's beside them. Home is asked as the screen opens, as the app
 * comes back to the front and when home tells of another phone's write; away from it the screen says nothing of that and
 * shows what home last gave.
 */
export function useStudySessions(): QueryOutcome<StudySessions> {
  useRead()
  const own = queryOutcome(useSessions())
  const beside = useBeside(own.status === "ready" ? own.value : NONE)
  return own.status === "ready" ? { ...own, value: beside } : own
}

/**
 * The session `id` as home last gave it, another phone's or one that left
 * this one, for a page
 * whose own store holds none; null in a build with no home. The page asks
 * home as the list does, so one deleted there while it is open leaves it, but for
 * one made before every one the list has room for: that can't be told from one
 * it has no room for, and stays.
 */
export function useHomeStudySession(id: string): SessionAtHome | null {
  useRead()
  return useAtHome(id)
}

/**
 * A copy of `session` to study again, on this phone: of one it holds as the
 * store duplicates it, of one only home has made from its plan (`./again`).
 */
export function useStudyAgain(): UseMutationResult<
  SessionRecord,
  Error,
  SessionRecord
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (session: SessionRecord) =>
      studyAgain(session, wholeOf, hasLeft),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sessionsKey })
    },
  })
}
