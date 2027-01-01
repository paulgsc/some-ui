/**
 * An item's moves between live and archived: the archive role archives one
 * and puts its own bytes back, and the routine asks home for one back.
 *
 * - MB5: archiving drops only the bytes `If-Match` names (`store.ts`; full
 *   text: README.md, "Gray-area invariants").
 */

import { answer, refuse } from "./answer"
import { bodyOf } from "./body"
import type { Deps } from "./deps"
import type { FolderRules } from "./folders"
import { kindOf } from "./folders"
import { ring } from "./ring"
import { SHA256_HEX } from "./shape-checks"
import { stayOf } from "./stays"
import { unreachable } from "./unreachable"

/**
 * The youngest an item may be archived at, counted from when it went live.
 * Home waits at least an hour longer; this floor holds even if the archive token
 * leaks, and keeps an item just put back from going straight home again. One
 * every run it is for has read goes sooner (`stays.ts`, `receipts.ts`).
 */
export const ARCHIVE_MIN_AGE_DAYS = 30
const DAY_MS = 86_400_000

/** Home puts an archived item's own bytes back; any other bytes are refused. */
export async function restore(
  request: Request,
  rules: FolderRules,
  name: string,
  deps: Deps
): Promise<Response> {
  const body = await bodyOf(request, rules, name)
  if (body instanceof Response) return body
  const result = await deps.store.restore(
    rules.folder,
    name,
    body.bytes,
    body.sha256,
    deps.now().toISOString()
  )
  switch (result.change) {
    case "restored":
    case "unchanged": {
      return answer(result.change === "restored" ? 201 : 200, {
        change: result.change,
        seq: result.seq,
      })
    }
    case "not_archived": {
      return refuse(404, "not_found")
    }
    case "mismatch": {
      return refuse(409, "conflict")
    }
    default: {
      return unreachable(result)
    }
  }
}

/** `If-Match: "<sha256>"`: archiving names the bytes it means to drop. */
function matchOf(request: Request): string | null {
  const tag = request.headers.get("if-match")?.trim()
  const sha = tag?.match(/^"([^"]*)"$/)?.at(1)
  return sha !== undefined && SHA256_HEX.test(sha) ? sha : null
}

export async function archive(
  request: Request,
  rules: FolderRules,
  name: string,
  deps: Deps
): Promise<Response> {
  if (kindOf(rules, name) === null) return refuse(404, "not_found")
  const sha = matchOf(request)
  if (sha === null) {
    return refuse(428, 'If-Match must name the item\'s sha256, as "<hex>"')
  }
  const now = deps.now()
  const result = await deps.store.archive(
    rules.folder,
    name,
    sha,
    now.toISOString(),
    new Date(now.getTime() - ARCHIVE_MIN_AGE_DAYS * DAY_MS).toISOString()
  )
  switch (result.change) {
    case "archived":
    case "unchanged": {
      return answer(200, { change: result.change })
    }
    case "absent": {
      return refuse(404, "not_found")
    }
    case "mismatch": {
      return refuse(412, "mismatch")
    }
    case "too_young": {
      return refuse(
        422,
        stayOf(rules.folder).leaves === "once-read"
          ? `an item is archived once everyone it is for has read it, or after ${ARCHIVE_MIN_AGE_DAYS} days live`
          : `an item is archived only after ${ARCHIVE_MIN_AGE_DAYS} days live`
      )
    }
    default: {
      return unreachable(result.change)
    }
  }
}

/** The routine asks home to put an archived item back. */
export async function ask(
  rules: FolderRules,
  name: string,
  deps: Deps
): Promise<Response> {
  if (kindOf(rules, name) === null) return refuse(404, "not_found")
  const result = await deps.store.ask(
    rules.folder,
    name,
    deps.now().toISOString()
  )
  switch (result.change) {
    case "asked": {
      ring(rules.folder, deps)
      return answer(202, { change: result.change })
    }
    case "unchanged":
    case "live": {
      return answer(200, { change: result.change })
    }
    case "not_archived": {
      return refuse(404, "not_found")
    }
    default: {
      return unreachable(result.change)
    }
  }
}
