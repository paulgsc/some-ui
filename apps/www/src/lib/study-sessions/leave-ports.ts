/**
 * What the leaving of older study sessions (`./leave`) is told of this phone:
 * its rows, its storage, and which sessions are in use. Device
 * build only (`build.paths.ts`).
 */
import { queryClient } from "@/providers/tanstack-query"
import { localStorageOrNull } from "@some-ui/core-utils"

import { mayLeavePhone } from "@/lib/device-backend/handlers/sessions"
import { pairing } from "@/lib/home-link"
import { readDurableFailure } from "@/lib/intent/durable-failure"
import { forgetCopies } from "@/lib/tenant/copy-receipt"
import { sessionKey, sessionsRepository } from "@/lib/tenant/queries"

import type { LeavePorts } from "./leave"
import { sessionsLeft } from "./left"

/**
 * Whether a page has the session `id` open, or had it lately and the app still
 * holds it: what was changed there can be saved a moment after it closes.
 */
const isHeld = (id: string): boolean =>
  queryClient
    .getQueryCache()
    .find({ queryKey: sessionKey(id), exact: true }) !== undefined

export const phoneLeavePorts: LeavePorts = {
  now: Date.now,
  stands: (under) => {
    const now = pairing()
    return now.kind === "paired" && now.id === under
  },
  own: () => sessionsRepository.list(),
  storage: localStorageOrNull,
  mayLeave: (session) =>
    mayLeavePhone(session, new Date()) &&
    !isHeld(session.id) &&
    readDurableFailure(session.id) === null,
  leave: sessionsLeft.leave,
  forget: (left) => {
    forgetCopies(
      left.map(({ id }) => id),
      undefined,
      new Map(left.map(({ id, createdAt }) => [id, createdAt]))
    )
  },
}
