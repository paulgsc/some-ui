/**
 * LeetType's session files on home (#1916; paulgsc/server
 * `handlers::leetype_files`): one `GET` per tap, of the list or of one file,
 * through the link's `keep` (LA8). It sends nothing of the phone's but the
 * name home listed. What the picker makes of the answers is
 * `lib/leetype-files/home`'s, its one caller.
 */
import { homeLink } from "./index"
import type { Asked } from "./while-busy"
import { asked } from "./while-busy"

const LIST = "/leetype/session-files"

const sessionFilePath = (name: string): string =>
  `${LIST}/${encodeURIComponent(name)}`

/** Asks home once for its list; never rejects. */
export const askSessionFiles = (): Promise<Asked> =>
  asked(() => homeLink().keep((send) => send("GET", LIST)))

/** Asks home once for one file; never rejects. */
export const askSessionFile = (name: string): Promise<Asked> =>
  asked(() => homeLink().keep((send) => send("GET", sessionFilePath(name))))
