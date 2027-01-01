/** A listing of a folder's live items, archived items or asks, a page at a time. */

import { answer, refuse } from "./answer"
import type { Collection } from "./routes"
import { stayOf } from "./stays"
import type { Folder, Store } from "./store"
import { unreachable } from "./unreachable"

const LIST_LIMIT_DEFAULT = 50
export const LIST_LIMIT_MAX = 50

function wholeNumber(text: string | null, fallback: number): number | null {
  if (text === null) return fallback
  if (!/^\d{1,15}$/.test(text)) return null
  return Number(text)
}

type Page = { readonly after: number; readonly limit: number }

function pageOf(url: URL): Page | Response {
  const after = wholeNumber(url.searchParams.get("after"), 0)
  const limit = wholeNumber(url.searchParams.get("limit"), LIST_LIMIT_DEFAULT)
  if (after === null) return refuse(422, "after must be a whole number")
  if (limit === null || limit < 1 || limit > LIST_LIMIT_MAX) {
    return refuse(
      422,
      `limit must be a whole number from 1 to ${LIST_LIMIT_MAX}`
    )
  }
  return { after, limit }
}

export async function list(
  url: URL,
  collection: Collection,
  folder: Folder,
  store: Store
): Promise<Response> {
  const page = pageOf(url)
  if (page instanceof Response) return page
  const { after, limit } = page
  switch (collection) {
    case "items": {
      const items =
        stayOf(folder).leaves === "once-read"
          ? await store.listReadable(folder, after, limit)
          : await store.list(folder, after, limit)
      return answer(200, { items })
    }
    case "archived": {
      return answer(200, {
        items: await store.listArchived(folder, after, limit),
      })
    }
    case "wanted": {
      return answer(200, { items: await store.listWanted(folder, limit) })
    }
    case "read": {
      // No route lists receipts (`METHODS`): a listing of items says who read each.
      return refuse(404, "not_found")
    }
    default: {
      return unreachable(collection)
    }
  }
}
