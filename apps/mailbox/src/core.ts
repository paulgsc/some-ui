/**
 * The Worker's entry into the mailbox: `handle` authenticates a request, then
 * sends it to the bell or, through its route, to the job that answers it,
 * once the grant allows it. No I/O of its own: everything comes in as `Deps`.
 *
 * The invariants this file governs (full text: README.md, "Gray-area
 * invariants"):
 *
 * - MB2: every request passes `authenticate` and then one of `serve`'s `may`
 *   checks, or `listen`'s `grant.listen`, before it reaches the store or the
 *   bell (`ROLES` in `roles.ts`).
 * - MB4: the Cloudflare account has no payment method (account state, not
 *   reviewable).
 * - MB6: the bell is reached only through `listen` and `ring` (`ring.ts`).
 */

import { refuse } from "./answer"
import { archive, ask, restore } from "./archiving"
import { authenticate } from "./authenticate"
import type { Deps } from "./deps"
import { read, write } from "./items"
import { list } from "./listing"
import { isKeyOpen } from "./quickfire-shapes"
import { sign } from "./receipts"
import type { Grant } from "./roles"
import { routeOf } from "./routes"
import type { Folder } from "./store"

async function serve(
  request: Request,
  grant: Grant,
  deps: Deps
): Promise<Response> {
  const url = new URL(request.url)
  const route = routeOf(url.pathname)
  if (route === null) return refuse(404, "not_found")
  if (!route.methods.includes(request.method)) {
    return refuse(405, "method_not_allowed", {
      allow: route.methods.join(", "),
    })
  }
  const { rules, collection, name } = route
  const { folder } = rules
  const may = (rights: ReadonlyArray<Folder>): boolean =>
    rights.includes(folder)
  if (name === null) {
    // Every listing is a GET (`METHODS`).
    const rights = {
      items: grant.get,
      archived: grant.ask,
      wanted: grant.move,
      read: grant.sign,
    }
    if (!may(rights[collection])) return refuse(403, "forbidden")
    return list(url, collection, folder, deps.store)
  }
  if (collection === "wanted") {
    // A PUT, the only method on one ask.
    if (!may(grant.ask)) return refuse(403, "forbidden")
    return ask(rules, name, deps)
  }
  if (collection === "read") {
    // A PUT, the only method on one receipt.
    if (!may(grant.sign)) return refuse(403, "forbidden")
    return sign(url, rules, name, deps)
  }
  if (request.method === "GET") {
    if (!may(grant.get)) return refuse(403, "forbidden")
    // Home's archive takes a key's answers only once its week is over (MB2).
    if (
      folder === "quickfire-key" &&
      grant.role !== "routine" &&
      !isKeyOpen(name, deps.now())
    ) {
      return refuse(403, "a key is read only once its week is over")
    }
    return read(rules, name, deps.store)
  }
  if (request.method === "DELETE") {
    if (!may(grant.move)) return refuse(403, "forbidden")
    return archive(request, rules, name, deps)
  }
  // The route allows only GET, PUT and DELETE on an item: this is a PUT. A
  // role that moves puts back; one that puts adds.
  if (may(grant.move)) return restore(request, rules, name, deps)
  if (!may(grant.put)) return refuse(403, "forbidden")
  return write(request, rules, name, grant.role, deps)
}

/** `GET /v1/bell` with `Upgrade: websocket`, for a role that may listen (MB2). */
function listen(
  request: Request,
  grant: Grant,
  deps: Deps
): Promise<Response> | Response {
  if (request.method !== "GET") {
    return refuse(405, "method_not_allowed", { allow: "GET" })
  }
  if (!grant.listen) return refuse(403, "forbidden")
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return refuse(426, "the bell is a WebSocket", { upgrade: "websocket" })
  }
  return deps.bell.listen(request)
}

/** A missing or wrong token is answered before the store is touched: no D1 quota for strangers. */
export async function handle(request: Request, deps: Deps): Promise<Response> {
  const grant = await authenticate(
    request.headers.get("authorization"),
    deps.tokens
  )
  if (grant === null) {
    return refuse(401, "unauthorized", { "www-authenticate": "Bearer" })
  }
  try {
    if (new URL(request.url).pathname === "/v1/bell") {
      return await listen(request, grant, deps)
    }
    return await serve(request, grant, deps)
  } catch (error) {
    deps.report(error)
    return refuse(503, "unavailable")
  }
}
