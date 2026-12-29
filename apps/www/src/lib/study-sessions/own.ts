/**
 * This phone's own study sessions for what reads them whole (the
 * study-context export, `lib/agent-export`): its rows, and those that left it
 * once home held them, as they read while they were here (C3004). Another
 * phone's aren't among them. Device build only (`build.paths.ts`).
 */
import { localStorageOrNull } from "@some-ui/core-utils"

import type { LeftSession } from "@/lib/device-backend/sessions-left"
import { pairing } from "@/lib/home-link"
import type { DocCopy } from "@/lib/home-link/home-copy"
import { readHome } from "@/lib/home-link/home-read"
import { askStudySessions } from "@/lib/home-link/sessions-read"
import type { SessionRecord } from "@/lib/tenant"
import { sessionsRepository } from "@/lib/tenant/queries"

import {
  homeIdIn,
  homeSessionsCopy,
  newestMade,
  SESSIONS_ANSWER,
  studySessionsUnder,
} from "./home"
import { isFinished } from "./keys"
import { sessionsLeft } from "./left"
import { instant, noteLetGo, oneRemoval, sessionsLetGo } from "./let-go"

/** Every session of this phone's own, those that left it among them. */
export type OwnSessions = {
  /** Newest made first, as the phone's own list comes. */
  readonly sessions: ReadonlyArray<SessionRecord>
  /** How many more left it and can't be given just now. */
  readonly lacking: number
}

/**
 * This phone's rows and which left it, read in turn with what removes any: a
 * read part-way through a leaving that is then undone would have a row in
 * neither.
 */
const ownAndLeft = (): Promise<{
  readonly own: ReadonlyArray<SessionRecord>
  readonly departed: ReadonlyArray<LeftSession>
}> =>
  oneRemoval(async () => ({
    own: await sessionsRepository.list(),
    departed: await sessionsLeft.every(),
  }))

/**
 * This phone's own rows, hidden ones among them, and beside them those that
 * left it, as home's copy here has them. Where that lacks one, home is asked
 * once for them all.
 */
export async function ownStudySessions(): Promise<OwnSessions> {
  const under = pairing()
  const { own, departed } = await ownAndLeft()
  const found = beside(own, homeSessionsCopy(), departed)
  if (lackingOf(own, departed, found) === 0) return whole(own, found, 0)
  const read = await readHome(askStudySessions, SESSIONS_ANSWER)
  const now = pairing()
  const isSame =
    now.kind === "paired" && under.kind === "paired" && now.id === under.id
  if (read.kind !== "read" || !isSame)
    return whole(own, found, lackingOf(own, departed, found))
  // Home's word, which says of each that left for it whether it is there.
  await sessionsLeft.heard(homeIdIn(read.value), now.id)
  const heard = await sessionsLeft.every()
  const given = beside(
    own,
    { held: read.value.filter(isFinished), over: {} },
    heard
  )
  return whole(own, given, lackingOf(own, heard, given))
}

/** Those of `departed` that `held` has, as they read here. */
function beside(
  own: ReadonlyArray<SessionRecord>,
  held: DocCopy,
  departed: ReadonlyArray<LeftSession>
): ReadonlyArray<SessionRecord> {
  const { sessions, left } = studySessionsUnder(own, held, pairing(), departed)
  return sessions.filter(({ id }) => left.has(id))
}

const whole = (
  own: ReadonlyArray<SessionRecord>,
  left: ReadonlyArray<SessionRecord>,
  lacking: number
): OwnSessions => ({
  sessions: left.length === 0 ? own : [...own, ...left].sort(newestMade),
  lacking,
})

/** How many of `departed` a home has, by its last word, that are in neither `own` nor `found`, nor let go. */
function lackingOf(
  own: ReadonlyArray<SessionRecord>,
  departed: ReadonlyArray<LeftSession>,
  found: ReadonlyArray<SessionRecord>
): number {
  const known = new Set([...own, ...found].map(({ id }) => id))
  const gone = new Set(sessionsLetGo(localStorageOrNull()).made)
  return departed.filter(
    ({ id, listed, letGo, createdAt }) =>
      listed && !letGo && !known.has(id) && !gone.has(instant(createdAt))
  ).length
}

/**
 * Lets go by hand of `session`, which left this phone: marked with the note
 * that it left, in the phone's database, so an app killed right after still
 * knows; and remembered beside the others let go, where there is room, for
 * once that note is forgotten (`LEFT_KEPT`). False, and as it was, where the
 * phone won't.
 */
export const hideLeft = (session: SessionRecord): Promise<boolean> =>
  oneRemoval(async () => {
    try {
      const isMarked = await sessionsLeft.letGo(session.id)
      return noteLetGo(localStorageOrNull(), [session]) || isMarked
    } catch {
      return false
    }
  })

/** The session `id` that left this phone, as home's copy here has it; null where none did. */
export async function leftSession(id: string): Promise<SessionRecord | null> {
  const { own, departed } = await ownAndLeft()
  const left = beside(own, homeSessionsCopy(), departed)
  return left.find((session) => session.id === id) ?? null
}
