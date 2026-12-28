/**
 * This phone's own study sessions for what reads them whole (the
 * study-context export, `lib/agent-export`): its rows, and those that left it
 * once home held them, as they read while they were here (C3004). Another
 * phone's aren't among them. Device build only (`build.paths.ts`).
 */
import { localStorageOrNull } from "@some-ui/core-utils"

import { pairing } from "@/lib/home-link"
import type { DocCopy } from "@/lib/home-link/home-copy"
import { readHome } from "@/lib/home-link/home-read"
import type { Sent } from "@/lib/home-link/sent"
import { heldUnder, lastSent } from "@/lib/home-link/sent"
import { askStudySessions } from "@/lib/home-link/sessions-read"
import type { SessionRecord } from "@/lib/tenant"
import { sessionsRepository } from "@/lib/tenant/queries"

import {
  homeSessionsCopy,
  isFinished,
  newestMade,
  rememberedIn,
  SESSIONS_ANSWER,
  studySessions,
  studySessionsUnder,
} from "./home"
import type { SessionsLetGo } from "./let-go"
import { instant, sentMade } from "./let-go"

/** Every session of this phone's own, those that left it among them. */
export type OwnSessions = {
  /** Newest made first, as the phone's own list comes. */
  readonly sessions: ReadonlyArray<SessionRecord>
  /** How many more this phone sent home and can't give just now; one deleted there may be counted. */
  readonly lacking: number
}

/**
 * This phone's own rows, hidden ones among them, and beside them those that
 * left it, as home's copy here has them. Where that lacks one this phone
 * sent and didn't let go, home is asked once for them all.
 */
export async function ownStudySessions(): Promise<OwnSessions> {
  const storage = localStorageOrNull()
  // Read before the rows, as `heldAsIs` is.
  const under = pairing()
  const sent = heldUnder(storage, under)
  const own = await sessionsRepository.list()
  const remembered = rememberedIn(storage)
  const beside = (held: DocCopy): ReadonlyArray<SessionRecord> => {
    const { sessions, left } = studySessions(own, held, sent, remembered)
    return sessions.filter(({ id }) => left.has(id))
  }
  const whole = (left: ReadonlyArray<SessionRecord>): OwnSessions["sessions"] =>
    left.length === 0 ? own : [...own, ...left].sort(newestMade)
  const left = beside(homeSessionsCopy())
  // Told by the home they went to: signed out, or paired with another that
  // nothing was sent to yet, the export still says some are missing.
  const memory = lastSent(storage)
  const lacking = lackingOf(own, left, memory, remembered.letGo)
  if (lacking === 0) return { sessions: whole(left), lacking }
  const read = await readHome(askStudySessions, SESSIONS_ANSWER)
  const now = pairing()
  if (
    read.kind !== "read" ||
    sent === null ||
    now.kind !== "paired" ||
    now.id !== sent.pairing
  )
    return { sessions: whole(left), lacking }
  const given = beside({
    held: read.value.filter(isFinished),
    over: {},
    past: false,
  })
  // Home's word where it is the home they went to: one it doesn't list was
  // deleted there.
  const isTheirs = sentMade(sent).size > 0
  return {
    sessions: whole(given),
    lacking: isTheirs ? 0 : lackingOf(own, given, memory, remembered.letGo),
  }
}

/** The session `id` that left this phone, as home's copy here has it; null where none did. */
export async function leftSession(id: string): Promise<SessionRecord | null> {
  const own = await sessionsRepository.list()
  const { sessions, left } = studySessionsUnder(
    own,
    homeSessionsCopy(),
    pairing()
  )
  return left.has(id) ? (sessions.find((s) => s.id === id) ?? null) : null
}

/** How many sessions home was sent, in neither `own` nor `left`, weren't let go. */
function lackingOf(
  own: ReadonlyArray<SessionRecord>,
  left: ReadonlyArray<SessionRecord>,
  sent: Sent | null,
  letGo: SessionsLetGo
): number {
  // Until the record is whole, one no longer here was let go.
  if (sent === null || !letGo.whole) return 0
  const known = new Set([
    ...letGo.made,
    ...[...own, ...left].map(({ createdAt }) => instant(createdAt)),
  ])
  return [...sentMade(sent)].filter((made) => !known.has(made)).length
}
