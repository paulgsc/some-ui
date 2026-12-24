/**
 * Korean's shelf as home keeps it (paulgsc/server `handlers/shelf.rs`): the
 * list of what every phone kept, read as the shelf opens, and one kept body,
 * read on the tap that plays it (`lib/shelf-home`; HOME-STATE HS3, #4050).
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

/** Asks home once for the body kept under `key`; never rejects. */
export function askShelfItem(key: string): Promise<Asked> {
  return asked(() => homeLink().keep((send) => send("GET", shelfItemPath(key))))
}

const shelfItemPath = (key: string): string =>
  `/shelf/topik/${encodeURIComponent(key)}`
