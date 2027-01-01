/**
 * A run's word that it has read a file and kept what came of it, which lets
 * the file leave before its age would (`stays.ts`, C3225).
 *
 * - MB2: only the routine signs, for a run the file is for, and for its live
 *   copy (README, "Gray-area invariants").
 */

import { answer, refuse } from "./answer"
import type { Deps } from "./deps"
import type { FolderRules } from "./folders"
import { kindOf } from "./folders"
import { LIST_LIMIT_MAX } from "./listing"
import { ring } from "./ring"
import { isRecord } from "./shape-checks"
import type { Reader, Stay } from "./stays"
import { READERS, stayOf } from "./stays"
import type { Folder, Store } from "./store"
import { unreachable } from "./unreachable"

type OnceRead = Extract<Stay, { leaves: "once-read" }>

const isReader = (text: string | null): text is Reader =>
  READERS.some((reader) => reader === text)

/** `?seq=`: the copy it read. A file put back is another copy, under a new one. */
function seqOf(text: string | null): number | null {
  if (text === null || !/^[1-9]\d{0,15}$/.test(text)) return null
  const seq = Number(text)
  return Number.isSafeInteger(seq) ? seq : null
}

/** Whether a file is for `by`, from its live bytes. */
function isFor(
  by: Reader,
  readers: OnceRead["readers"],
  bytes: Uint8Array
): { readonly isIt: boolean; readonly readers: number } {
  const body: unknown = JSON.parse(new TextDecoder().decode(bytes))
  if (!isRecord(body)) throw new Error("a live item is not the shape it was")
  const all = readers(body)
  return { isIt: all.includes(by), readers: all.length }
}

/** Whether an earlier file than `name` is live, for `by` and not read by it. */
async function hasOlderUnread(
  by: Reader,
  stay: OnceRead,
  folder: Folder,
  name: string,
  store: Store
): Promise<boolean> {
  let after = 0
  for (;;) {
    const page = await store.listReadable(folder, after, LIST_LIMIT_MAX)
    for (const item of page) {
      after = item.seq
      if (!stay.isOlder(item.name, name) || item.readBy.includes(by)) continue
      const older = await store.get(folder, item.name)
      if (older !== null && isFor(by, stay.readers, older.bytes).isIt)
        return true
    }
    if (page.length < LIST_LIMIT_MAX) return false
  }
}

/** `PUT /v1/:folder/read/:name?by=<run>&seq=<n>`. */
export async function sign(
  url: URL,
  rules: FolderRules,
  name: string,
  deps: Deps
): Promise<Response> {
  const stay = stayOf(rules.folder)
  if (stay.leaves !== "once-read" || kindOf(rules, name) === null) {
    return refuse(404, "not_found")
  }
  const by = url.searchParams.get("by")
  if (!isReader(by)) return refuse(422, `by must be ${READERS.join(" or ")}`)
  const seq = seqOf(url.searchParams.get("seq"))
  if (seq === null) return refuse(422, "seq must be the copy's own number")

  const live = await deps.store.get(rules.folder, name)
  if (live === null) {
    const archived = await deps.store.archivedOf(rules.folder, name)
    return archived === null
      ? refuse(404, "not_found")
      : answer(410, { error: "archived", archivedAt: archived.archivedAt })
  }
  const { isIt, readers } = isFor(by, stay.readers, live.bytes)
  if (!isIt) return refuse(403, "it is not for this run")
  if (await hasOlderUnread(by, stay, rules.folder, name, deps.store)) {
    return refuse(409, "an earlier one of it is not read yet")
  }

  const result = await deps.store.sign(rules.folder, name, {
    seq,
    reader: by,
    readers,
    readAt: deps.now().toISOString(),
  })
  switch (result.change) {
    case "read": {
      // Everyone it is for has read it now: home can take it.
      if (result.isReadByAll) ring(rules.folder, deps)
      return answer(201, { change: result.change })
    }
    case "unchanged": {
      return answer(200, { change: result.change })
    }
    case "other_copy": {
      return refuse(412, "the live copy is another one")
    }
    default: {
      return unreachable(result)
    }
  }
}
