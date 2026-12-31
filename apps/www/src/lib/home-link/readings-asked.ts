/**
 * What came of a recording said in Quickfire (paulgsc/some-ui#4697;
 * paulgsc/server `GET /readings/asked`): one `GET` through the link's `keep`
 * (LA8), read for the one note asked about. It sends nothing of the phone's.
 */
import type { HomeAnswer } from "@some-ui/core-utils"
import { BUSY, readAs } from "@some-ui/core-utils"

import type { CameAnswer } from "@/lib/quickfire/reflection"
import { ASKED_PATH, AskedListSchema } from "@/lib/readings-asked"

import { homeLink } from "./index"
import { asked, askWhileBusy } from "./while-busy"

/** What home's list says of note `id`. */
export function readCame(id: string, answer: HomeAnswer): CameAnswer {
  // Such a home has the path as a reading's name, which can only be put.
  if (answer.status === 404 || answer.status === 405)
    return { kind: "olderHome" }
  if (BUSY.has(answer.status)) return { kind: "busy" }
  if (answer.status !== 200) return { kind: "unreachable" }
  const list = readAs(AskedListSchema, answer.body)
  if (list === null) return { kind: "unreadable" }
  const listed = list.asked.find(({ note }) => note === id)
  return listed === undefined
    ? { kind: "notHeld" }
    : { kind: "listed", came: listed.answer }
}

/**
 * What came of note `id`; never rejects. The page asks what home heard in the
 * same moment, and the link takes one run at a time, so this waits its turn.
 */
export async function askCame(id: string): Promise<CameAnswer> {
  const said = await askWhileBusy(() =>
    asked(() =>
      homeLink().keep((send) => send("GET", ASKED_PATH), { onItsOwn: true })
    )
  )
  return said.kind === "answered" ? readCame(id, said.answer) : said
}
