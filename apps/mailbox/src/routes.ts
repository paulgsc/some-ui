/**
 * The mailbox's routes: `/v1/:folder/:collection` and
 * `/v1/:folder/:collection/:name`, and the methods each collection takes.
 *
 * - MB2: no route takes a method `METHODS` does not list (full text:
 *   README.md, "Gray-area invariants").
 */

import type { FolderRules } from "./folders"
import { rulesOf } from "./folders"

export type Collection = "items" | "archived" | "wanted" | "read"

type Route = {
  readonly rules: FolderRules
  readonly collection: Collection
  /** `null` for a listing. */
  readonly name: string | null
  readonly methods: ReadonlyArray<string>
}

/**
 * Each collection's methods, for a listing and for one name; none is no such
 * route.
 */
const METHODS: Record<
  Collection,
  {
    readonly listing: ReadonlyArray<string>
    readonly one: ReadonlyArray<string>
  }
> = {
  items: { listing: ["GET"], one: ["GET", "PUT", "DELETE"] },
  archived: { listing: ["GET"], one: [] },
  wanted: { listing: ["GET"], one: ["PUT"] },
  read: { listing: [], one: ["PUT"] },
}

function isCollection(text: string | undefined): text is Collection {
  return text !== undefined && Object.hasOwn(METHODS, text)
}

/** `/v1/:folder/:collection` and `/v1/:folder/:collection/:name`; anything else is no route. */
export function routeOf(pathname: string): Route | null {
  const [lead, version, folder, collection, name, ...rest] = pathname.split("/")
  if (lead !== "" || version !== "v1" || !isCollection(collection)) {
    return null
  }
  if (rest.length > 0 || name === "") return null
  const rules = rulesOf(folder)
  if (rules === null) return null
  const methods =
    name === undefined ? METHODS[collection].listing : METHODS[collection].one
  if (methods.length === 0) return null
  return { rules, collection, name: name ?? null, methods }
}
