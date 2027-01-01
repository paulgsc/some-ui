import {
  type HeldFiles,
  type MailEvent,
  mailFindings,
  parseMailEvent,
  usedIdFindings,
} from "./mail"
import { aloneFindings } from "./tie-codes"

/** All that is wrong with putting `raw`, read as `event`, under `name` where `held` stands already. */
export const putFindings = (
  event: MailEvent,
  name: string,
  raw: string,
  held: HeldFiles
): ReadonlyArray<string> => [
  ...mailFindings(event, name),
  ...usedIdFindings(event, name, raw, held),
  ...aloneFindings(
    event,
    [...held.kept.values()].flatMap((text) => {
      const kept = parseMailEvent(text)
      return kept.ok ? [kept.value] : []
    })
  ),
]
