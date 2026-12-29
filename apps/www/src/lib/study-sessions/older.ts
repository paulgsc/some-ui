/**
 * An older study session read whole from home (C2940): the phone keeps a
 * line of it (`./home`), and its page and a copy of it need its scenes. One
 * request each time it is opened or asked for again (`home-link/sessions-read`),
 * kept in the page alone. Device build only (`build.paths.ts`); `./index`
 * picks it inline.
 */
import type { HomeRead } from "@some-ui/core-utils"
import { z } from "zod"

import { readHome } from "@/lib/home-link/home-read"
import { askStudySession } from "@/lib/home-link/sessions-read"
import { ForeignCallError } from "@/lib/intent/foreign"
import type { SessionRecord } from "@/lib/tenant"
import { isSessionRecord } from "@/lib/tenant/sessions-repository"

import { OLDER } from "./words"

const SESSION = z.unknown().transform((value, context): SessionRecord => {
  if (isSessionRecord(value)) return value
  context.addIssue({ code: "custom", message: "not a session" })
  return z.NEVER
})

/** The session home has under `homeId`; `older` where it has none now. */
export const readStudySession = (
  homeId: string
): Promise<HomeRead<SessionRecord>> =>
  readHome(() => askStudySession(homeId), SESSION)

/** `line` with its scenes, from home; throws what to say where home doesn't give it. */
export async function wholeStudySession(
  line: SessionRecord,
  homeId: string
): Promise<SessionRecord> {
  const read = await readStudySession(homeId)
  if (read.kind === "read") return { ...line, ...bodyOf(read.value) }
  throw new ForeignCallError({
    kind: "unreachable",
    retryable: read.kind !== "older",
    summary: read.kind === "older" ? OLDER.gone : OLDER.notCopied(line.name),
    cause: null,
  })
}

/** What a line leaves out. */
export const bodyOf = ({
  scenes,
  layout,
}: SessionRecord): Pick<SessionRecord, "scenes" | "layout"> => ({
  scenes,
  ...(layout === undefined ? {} : { layout }),
})
