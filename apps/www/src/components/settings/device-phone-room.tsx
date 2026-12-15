/**
 * What fills this phone (#3976), under My data: the figure Settings shows as
 * "Everything on this phone", as a table of what holds it that adds up to
 * it (`lib/phone-room`). Each row keeps its edges (#3981): a kind of
 * recording opens its own My data page, where each can be played or deleted
 * through My data's delete and its receipt; what is only on this phone opens
 * Settings, Home, where it is sent; and copies home holds of a kind whose
 * store lets them go can be let go here (LG1). Nothing else deletes.
 *
 * Device build only, like `lib/phone-room` (`build.paths.ts`): render it
 * behind an inline `import.meta.env.VITE_DEVICE_BACKEND === "true"`.
 */
import type { JSX } from "react"
import { useEffect, useSyncExternalStore } from "react"
import { formatSize } from "@some-ui/core-utils"
import { Button, Reading, RoomPageLink } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"

import { KIND_NAMES } from "@/lib/my-data/words"
import type { Breakdown, KindRoom, PhoneRoom } from "@/lib/phone-room"
import { offersLetGo, phoneRoom } from "@/lib/phone-room"
import { PHONE_ROOM as W } from "@/lib/phone-room/words"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"
import { MyDataHeading } from "@/components/settings/device-my-data"

const ROW = "space-y-1 px-4 py-3"

/** A row's name and its size, on one line. */
const Head = ({
  name,
  bytes,
}: {
  name: string
  bytes: number
}): JSX.Element => (
  <div className="flex items-baseline justify-between gap-3">
    <span className="min-w-0 text-sm font-medium break-words">{name}</span>
    <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
      {formatSize(bytes)}
    </span>
  </div>
)

const KindRow = ({
  kind,
  lettingGo,
  onLetGo,
}: {
  kind: KindRoom
  lettingGo: boolean
  onLetGo: () => void
}): JSX.Element => (
  <li className={ROW}>
    <Head
      name={KIND_NAMES[kind.of]}
      bytes={kind.homeToo.bytes + kind.onlyHere.bytes}
    />
    {kind.onlyHere.count > 0 && (
      <p className="text-muted-foreground text-xs">
        {W.onlyHere(kind.onlyHere.count, formatSize(kind.onlyHere.bytes))}
      </p>
    )}
    {kind.homeToo.count > 0 && (
      <p className="text-muted-foreground text-xs">
        {W.homeToo(kind.homeToo.count, formatSize(kind.homeToo.bytes))}
      </p>
    )}
    {kind.homeToo.count > 0 && !offersLetGo(kind) && (
      <p className="text-muted-foreground text-xs">{W.keeps}</p>
    )}
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <Link
        to="/settings/data/$kind"
        params={{ kind: kind.of }}
        className="inline-flex min-h-11 items-center underline underline-offset-2"
      >
        {W.open}
      </Link>
      {kind.onlyHere.count > 0 && <RoomPageLink page="sendHome" />}
      {offersLetGo(kind) && (
        <Button
          size="sm"
          variant="outline"
          disabled={lettingGo}
          onClick={onLetGo}
        >
          {lettingGo ? W.lettingGo : W.letGo}
        </Button>
      )}
    </div>
  </li>
)

const Table = ({
  breakdown,
  lettingGo,
  room,
}: {
  breakdown: Breakdown
  lettingGo: boolean
  room: PhoneRoom
}): JSX.Element => (
  <>
    <p className="text-muted-foreground text-sm">
      {W.lead(formatSize(breakdown.quotaBytes))}
    </p>
    <p className="text-lg font-semibold">
      {W.using(formatSize(breakdown.total), formatSize(breakdown.quotaBytes))}
    </p>
    <p className="text-muted-foreground text-xs">{W.adds}</p>
    <ul className="bg-card divide-y rounded-xl border">
      <li className={ROW}>
        <Head name={W.database.name} bytes={breakdown.databaseBytes} />
        <p className="text-muted-foreground text-xs">{W.database.line}</p>
        <Link
          to="/sessions"
          className="inline-flex min-h-11 items-center text-sm underline underline-offset-2"
        >
          {W.database.open}
        </Link>
      </li>
      {breakdown.kinds.map((kind) => (
        <KindRow
          key={kind.of}
          kind={kind}
          lettingGo={lettingGo}
          onLetGo={() => void room.letGoHeld()}
        />
      ))}
      <li className={ROW}>
        <Head name={W.other.name} bytes={breakdown.otherBytes} />
        <p className="text-muted-foreground text-xs">{W.other.line}</p>
      </li>
    </ul>
  </>
)

export const DevicePhoneRoom = ({
  room = phoneRoom(),
}: {
  room?: PhoneRoom
}): JSX.Element => {
  const { reading, lettingGo } = useSyncExternalStore(
    room.subscribe,
    room.getSnapshot
  )
  useEffect(() => {
    void room.refresh()
    return screenRefreshers.register({ what: W.pull, checkAgain: room.check })
  }, [room])
  return (
    <div className="max-w-xl space-y-4">
      <MyDataHeading title={W.title} />
      {reading.kind === "reading" ? (
        <Reading>{W.reading}</Reading>
      ) : reading.kind === "unread" ? (
        <p className="text-muted-foreground text-sm">{W.unread}</p>
      ) : (
        <Table
          breakdown={reading.breakdown}
          lettingGo={lettingGo}
          room={room}
        />
      )}
    </div>
  )
}
