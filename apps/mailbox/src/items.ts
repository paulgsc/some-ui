/** A live item's read, and a role's put of a new one. */

import { answer, refuse } from "./answer"
import { bodyOf } from "./body"
import type { Deps } from "./deps"
import type { FolderRules } from "./folders"
import { kindOf } from "./folders"
import { ring, RINGS } from "./ring"
import type { Role, Store } from "./store"

export async function read(
  rules: FolderRules,
  name: string,
  store: Store
): Promise<Response> {
  if (kindOf(rules, name) === null) return refuse(404, "not_found")
  const item = await store.get(rules.folder, name)
  if (item === null) {
    const archived = await store.archivedOf(rules.folder, name)
    if (archived === null) return refuse(404, "not_found")
    return answer(410, { error: "archived", archivedAt: archived.archivedAt })
  }
  return new Response(item.bytes, {
    status: 200,
    headers: {
      "content-type": item.contentType,
      etag: `"${item.sha256}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  })
}

export async function write(
  request: Request,
  rules: FolderRules,
  name: string,
  role: Role,
  deps: Deps
): Promise<Response> {
  // The archive role puts nothing new (ROLES); `serve` routes its puts to `restore`.
  if (role === "archive") return refuse(403, "forbidden")
  const body = await bodyOf(request, rules, name)
  if (body instanceof Response) return body
  const result = await deps.store.put(rules.folder, name, {
    ...body,
    contentType: "application/json",
    putBy: role,
    putAt: deps.now().toISOString(),
  })
  if (result.change === "conflict") return refuse(409, "conflict")
  if (result.change === "superseded") {
    return refuse(
      409,
      rules.folder === "index"
        ? "a newer index of this routine is held"
        : "a newer one of this kind is held"
    )
  }
  if (result.change === "added" && RINGS.includes(rules.folder)) {
    ring(rules.folder, deps)
  }
  return answer(result.change === "added" ? 201 : 200, {
    change: result.change,
    seq: result.seq,
  })
}
