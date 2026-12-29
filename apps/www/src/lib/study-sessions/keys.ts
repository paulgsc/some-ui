/**
 * How home's copy of the study sessions tells one from another (`./home`): by
 * when it was made and finished, whichever side spells it, and this phone's
 * own as it is now.
 */
import type { LeftSession } from "@/lib/device-backend/sessions-left"
import type { Held } from "@/lib/home-link/home-copy"
import { sessionsHeld } from "@/lib/home-link/sent"
import { sessionsKey } from "@/lib/tenant/queries"
import type { SessionRecord } from "@/lib/tenant/types"

import { instant } from "./let-go"

/** Where React Query keeps which left (`./left`): under the sessions' own key, so what tells the list of a row going tells this. */
export const sessionsLeftKey = [...sessionsKey, "left"] as const

/** The session and its finish; one not finished has none. */
const finishKey = (createdAt: unknown, completedAt: unknown): string =>
  `${instant(createdAt)} ${instant(completedAt)}`

export const isFinished = (record: Held): boolean =>
  record.status === "completed"

export const keyOf = (record: Held): string =>
  finishKey(record.createdAt, record.completedAt)
export const ownKey = (session: SessionRecord): string =>
  finishKey(session.createdAt, session.completedAt)

/** What `sent` says of `session` as it is now (`sessionsHeld`). */
export const asIs = (session: SessionRecord): string =>
  sessionsHeld([session])[session.id] ?? ""

/**
 * One that left this phone (`device-backend/sessions-left`), by its finish:
 * never by home's id alone, under which another home, or another phone's
 * finish, can have something else (SCF1).
 */
export const leftKey = ({
  createdAt,
  completedAt,
}: Pick<LeftSession, "createdAt" | "completedAt">): string =>
  finishKey(createdAt, completedAt)
