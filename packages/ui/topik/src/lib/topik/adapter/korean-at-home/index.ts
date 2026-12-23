/**
 * What the phone knows of home's Korean record: whether home holds each
 * entry as it is now. A word set or a lens entry leaves the phone to make
 * room only when it is held (HF5, C2415), and while the phone hasn't read
 * which home it is paired with the answer is `unread`, which no line says as
 * home not having it (PO1, #4198). The host hands it in with the lesson, so
 * it is there from the first draw.
 */
import type { HomeHolds } from "@some-ui/voice-capture"
import type { KoreanEntry } from "@topik/lib/topik/adapter/read-aloud-store"
import type { LensRecordEntry } from "@topik/lib/topik/read-aloud/lens/record"

export type KoreanAtHome = {
  /** One reading, asked once per look, of the entries read aloud keeps. */
  readonly entries: () => (entry: KoreanEntry) => HomeHolds
  /** The same, of the grammar-lens record's. */
  readonly lens: () => (entry: LensRecordEntry) => HomeHolds
  /** Calls `listener` whenever either may answer otherwise. Returns the stop. */
  readonly subscribe: (listener: () => void) => () => void
}

/** A host with no home: nothing is held, so nothing leaves. */
export const NOT_AT_HOME: KoreanAtHome = {
  entries: () => () => "notHeld",
  lens: () => () => "notHeld",
  subscribe: () => (): void => undefined,
}
