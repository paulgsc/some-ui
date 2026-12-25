/** Words of home's and places for My data's and What fills this phone's tests (#4348). */
import type { HomeWord, RecordPlace } from "@some-ui/core-utils"

import type { PhoneNote, PhoneRead } from "@/lib/my-data/model"

export const WORD = {
  has: { says: "has", since: null },
  going: { says: "going" },
  phone: { says: "not-yet", until: null },
  refused: { says: "refused", because: null },
  unread: { says: "unread" },
} as const satisfies Record<string, HomeWord>

export const PLACE = {
  home: { at: "home", since: null },
  both: { at: "both", since: null, keeps: "leaving" },
  phone: { at: "phone", why: WORD.phone },
  going: { at: "phone", why: WORD.going },
  refused: { at: "phone", why: WORD.refused },
  checking: { at: "checking" },
} as const satisfies Record<string, RecordPlace>

/** This phone's read, every store of it open. */
export const read = (
  notes: ReadonlyArray<PhoneNote> = [],
  unread: PhoneRead["unread"] = []
): PhoneRead => ({ notes, unread })
