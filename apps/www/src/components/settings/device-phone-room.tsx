/**
 * What fills this phone (#3976), under My data: the figure Settings shows as
 * "Everything on this phone", as a table of what holds it that adds up to
 * it (`lib/phone-room`). Each number is a `Figure` (EDGES, #4171; C2790): a
 * kind of recording, and each place its copies are kept, opens My data's list
 * of just those, where each can be played or deleted through My data's delete
 * and its receipt, or one home wouldn't take tried again. What is only on this
 * phone also opens Settings, Home, where it is sent, and copies home has too
 * say how that kind's leave (`LEAVES`).
 * Nothing here deletes or lets go.
 *
 * Device build only, like `lib/phone-room` (`build.paths.ts`): render it
 * behind an inline `import.meta.env.VITE_DEVICE_BACKEND === "true"`.
 */
import type { JSX } from "react"
import { useEffect, useSyncExternalStore } from "react"
import { formatSize } from "@some-ui/core-utils"
import type { Figure, PageLink } from "@some-ui/shared"
import { FigureCard, pageOfView, Reading, RoomPageLink } from "@some-ui/shared"
import type { TakePlace } from "@some-ui/voice-capture"

import { hasAudience } from "@/lib/build-profile"
import { using } from "@/lib/limits/words"
import type { Of, Where } from "@/lib/my-data"
import { WHERE_ORDER } from "@/lib/my-data"
import type { RecordingsView } from "@/lib/my-data/collection"
import { KIND_NAMES, recordingsCount, WHERE_WORDS } from "@/lib/my-data/words"
import type { Breakdown, KindRoom, PhoneRoom } from "@/lib/phone-room"
import { phoneRoom } from "@/lib/phone-room"
import { LEAVES, PHONE_ROOM as W, UNCOUNTED } from "@/lib/phone-room/words"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"
import { KeptLink } from "@/components/settings/device-kept-link"
import { MyDataHeading } from "@/components/settings/device-my-data"
import { RecordingsLink } from "@/components/settings/device-recordings-link"

/** What a kind's copies kept at `place` are called: home's here are second copies. */
const placeName = (place: TakePlace): string =>
  place === "home" ? W.homeToo : WHERE_WORDS[place]

/** What `kind`'s copies at `place` leave unsaid by their number. */
const placeLine = ({ of, parts }: KindRoom, place: TakePlace): string =>
  [
    recordingsCount(parts[place].count),
    ...(place === "home" ? [LEAVES[of]] : []),
    ...(place === "refused" ? [W.refused] : []),
  ].join(". ")

/** The view of My data that lists `kind`'s copies on this phone, at `place` alone when it is given. */
const viewOf = (kind: Of, place: TakePlace | null): RecordingsView =>
  place === null || place === "home"
    ? {
        filter: place === null ? null : "onHome",
        picks: { kind, copy: "here" },
      }
    : { filter: null, picks: { kind, place } }

const opens = (view: RecordingsView): Figure<string>["opens"] => ({
  kind: "open",
  page: pageOfView(view),
})

/** My data's pages, in a build that carries them (A3). */
const recordingsLink = (): PageLink<string> | undefined =>
  hasAudience("apk") ? RecordingsLink : undefined

/** A phone's own copy is never "set aside": that is home's word. */
const isPlace = (where: Where): where is TakePlace => where !== "aside"

/** One kind: its figure, and, kept in more than one place, each place's. */
const KindRow = ({ kind }: { kind: KindRoom }): JSX.Element => {
  const { of, parts } = kind
  const places = WHERE_ORDER.filter(isPlace).filter(
    (place) => parts[place].count > 0
  )
  const [only] = places
  const counted = places.reduce((n, place) => n + parts[place].count, 0)
  const alone = places.length === 1
  return (
    <li className="flex flex-col gap-2">
      <FigureCard
        Link={recordingsLink()}
        figure={{
          value: formatSize(kind.bytes),
          label: KIND_NAMES[of],
          line: alone
            ? `${placeName(only)}: ${placeLine(kind, only)}`
            : recordingsCount(counted),
          opens: opens(viewOf(of, alone ? only : null)),
        }}
      />
      {alone ? null : (
        <ul className="ml-4 flex flex-col gap-2">
          {places.map((place) => (
            <li key={place}>
              <FigureCard
                Link={recordingsLink()}
                figure={{
                  value: formatSize(parts[place].bytes),
                  label: placeName(place),
                  line: placeLine(kind, place),
                  opens: opens(viewOf(of, place)),
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {parts.phone.count + parts.going.count > 0 && (
        <RoomPageLink page="sendHome" className="self-start text-sm" />
      )}
    </li>
  )
}

const Table = ({ breakdown }: { breakdown: Breakdown }): JSX.Element => (
  <>
    <p className="text-muted-foreground text-sm">
      {W.lead(formatSize(breakdown.quotaBytes))}
    </p>
    <p className="text-lg font-semibold">
      {using(formatSize(breakdown.total), formatSize(breakdown.quotaBytes))}
    </p>
    <p className="text-muted-foreground text-xs">{W.adds}</p>
    <ul className="flex flex-col gap-3">
      <li>
        <FigureCard
          Link={hasAudience("apk") ? KeptLink : undefined}
          figure={{
            value: formatSize(breakdown.databaseBytes),
            label: W.database.name,
            line: W.database.line,
            opens: { kind: "open", page: "sessions" },
          }}
        />
      </li>
      {breakdown.kinds.map((kind) => (
        <KindRow key={kind.of} kind={kind} />
      ))}
      <li>
        <FigureCard
          Link={undefined}
          figure={{
            value: formatSize(breakdown.otherBytes),
            label: W.other.name,
            line: [
              W.other.line,
              ...breakdown.uncounted.map((store) => UNCOUNTED[store]),
            ].join(" "),
            opens: { kind: "none", why: null },
          }}
        />
      </li>
    </ul>
  </>
)

export const DevicePhoneRoom = ({
  room = phoneRoom(),
}: {
  room?: PhoneRoom
}): JSX.Element => {
  const { reading } = useSyncExternalStore(room.subscribe, room.getSnapshot)
  useEffect(() => {
    void room.refresh()
    return screenRefreshers.register({ what: W.pull, checkAgain: room.check })
  }, [room])
  return (
    <>
      <MyDataHeading title={W.title} />
      {reading.kind === "reading" ? (
        <Reading>{W.reading}</Reading>
      ) : reading.kind === "unread" ? (
        <p className="text-muted-foreground text-sm">{W.unread}</p>
      ) : (
        <Table breakdown={reading.breakdown} />
      )}
    </>
  )
}
