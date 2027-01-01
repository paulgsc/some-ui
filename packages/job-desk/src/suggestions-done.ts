import { addDays } from "@some-ui/core-utils"

import type { Digest } from "./digest"
import type { MailEvent } from "./mail"
import { MAX_POSTING_AGE_DAYS } from "./policy"

/**
 * The suggestions of `mail` the daily run is done with, by id, so their email
 * may leave the inbox: settled by the newest digest that answers it, or past
 * the days it is tried for. One that `waits` isn't settled, and still isn't
 * after a day it couldn't be read, as home keeps it listed. Home keeps each,
 * whatever became of it.
 */
export function suggestionsDone(
  mail: ReadonlyArray<MailEvent>,
  digests: ReadonlyArray<Pick<Digest, "day" | "scouts">>,
  today: string
): ReadonlySet<string> {
  const waits = new Map<string, boolean>()
  for (const { scouts } of [...digests].sort((a, b) =>
    a.day.localeCompare(b.day)
  ))
    for (const { scoutId, suggested } of scouts)
      if (
        suggested !== null &&
        !(suggested.end === "unread" && waits.get(scoutId) === true)
      )
        waits.set(scoutId, suggested.end === "waits")
  return new Set(
    mail.flatMap((e) =>
      e.schema === "some-ui.job-suggestion/1" &&
      (waits.get(e.id) === false || addDays(e.on, MAX_POSTING_AGE_DAYS) < today)
        ? [e.id]
        : []
    )
  )
}
