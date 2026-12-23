/** What the grammar lens says while the phone keeps no new take or answer. */
import type { NoRoom } from "@some-ui/voice-capture"
import type { LensRecordRefusal } from "@topik/lib/topik/adapter/lens-record-store"

export const LENS_NO_ROOM: Readonly<{
  takes: Record<NoRoom, string>
  record: Record<LensRecordRefusal, string>
}> = {
  takes: {
    untilHome:
      "This phone has kept as many takes as it can until a home it's paired with has the ones on it.",
    checking:
      "This phone has kept as many takes as it can. Checking which of them home has, to make room for another.",
  },
  record: {
    untilHome:
      "The grammar-lens record is full and keeps no new answers until a home this phone is paired with has the ones on it.",
    checking:
      "The grammar-lens record is full. Checking which of its answers home has, to make room for new ones.",
    notKept:
      "This phone couldn't keep the grammar-lens record just now, so new answers may not be on it.",
  },
}
