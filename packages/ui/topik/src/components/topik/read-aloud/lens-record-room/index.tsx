/**
 * The line a full grammar-lens record says, on the set's start card and at a
 * session's end: why it keeps no new answer, and the page that makes room.
 * It follows what the phone knows of home by itself, so a line drawn while
 * that wasn't known yet doesn't stay.
 */
import type { JSX } from "react"
import { useSyncExternalStore } from "react"
import type { RoomPage } from "@some-ui/shared"
import { RoomPageLink } from "@some-ui/shared"
import type {
  LensRecordRefusal,
  LensRecordStore,
} from "@topik/lib/topik/adapter/lens-record-store"
import { LENS_NO_ROOM } from "@topik/lib/topik/read-aloud/lens/no-room-words"

export type LensRecordRoomPort = Pick<LensRecordStore, "noRoom" | "subscribe">

/** The page that lifts each: what home holds, or the phone's own room. */
const PAGE: Readonly<Record<LensRecordRefusal, RoomPage>> = {
  untilHome: "sendHome",
  checking: "sendHome",
  notKept: "phoneStorage",
}

export const LensRecordRoom = ({
  record,
}: {
  record: LensRecordRoomPort
}): JSX.Element | null => {
  const noRoom = useSyncExternalStore(record.subscribe, record.noRoom)
  if (noRoom === null) return null
  return (
    <p
      data-slot="lens-record-room"
      className="text-warning text-sm leading-relaxed"
    >
      {LENS_NO_ROOM.record[noRoom]} <RoomPageLink page={PAGE[noRoom]} />
    </p>
  )
}
