/**
 * Korean's shelf as home keeps it (paulgsc/server `handlers/shelf.rs`): the
 * list of what every phone kept, read as the shelf opens, and one kept body,
 * read once to cache it, or on the tap that plays it (`lib/shelf-home`;
 * HOME-STATE HS3, #4050, HS8, #4277).
 * Nothing of the phone's is sent.
 */
import { homeLink } from "./index"
import type { Asked } from "./while-busy"
import { asked } from "./while-busy"

/** Asks home once for its Korean shelf's list; never rejects. */
export function askShelf(): Promise<Asked> {
  return asked(() =>
    homeLink().keep((send) => send("GET", "/shelf/topik"), { onItsOwn: true })
  )
}

/**
 * Asks home once for the body kept under `key`, on the tap that plays it or
 * by the shelf itself, to cache it; never rejects.
 */
export function askShelfItem(
  key: string,
  by: "tap" | "itself"
): Promise<Asked> {
  return asked(() =>
    homeLink().keep((send) => send("GET", shelfItemPath(key)), {
      onItsOwn: by === "itself",
    })
  )
}

const shelfItemPath = (key: string): string =>
  `/shelf/topik/${encodeURIComponent(key)}`
