/**
 * My data (MY-DATA MD2, #2476): what you keep, where, how much and how it
 * grows, read only. The overview's figures, each kind by the room it takes,
 * the growth chart (`./device-my-data-charts`), where the recordings are, and
 * what is kept for good, with how many home keeps of each and since when
 * (MD2b, #2519).
 *
 * What it shows opens what it counts (EDGES, #4159; the owner, 2026-12-22:
 * "if something is a vector, it should remain a vector"; C2779): a figure
 * opens the recordings' page narrowed to it (`./device-my-data-recordings`),
 * and each kind kept for good (C2776) the page that reads it, or says why
 * none does yet (`lib/my-data`'s `KEPT_WAYS`). The Deleted page is
 * `./device-my-data-receipts`.
 *
 * `MyDataOverview` draws a snapshot and `DeviceMyData` reads it from the
 * runtime (`lib/my-data`). Every word is `lib/my-data/words`'s. Phone build
 * only (`device-*`): render it behind an inline
 * `import.meta.env.VITE_DEVICE_BACKEND === "true"`.
 */
import type { JSX } from "react"
import type { PlaceName } from "@some-ui/core-utils"
import { formatSize, PLACE_WORDS, PLACES } from "@some-ui/core-utils"
import { CardLink, CardLinkBody, FigureCard } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { Lock } from "lucide-react"
import { hasAudience } from "@/lib/build-profile"
import type { Overview, Page } from "@/lib/my-data"
import { overviewOf } from "@/lib/my-data"
import { KEPT_WAYS } from "@/lib/my-data/kept-ways"
import type { PhoneRead } from "@/lib/my-data/model"
import type { RecordKind, RecordReading } from "@/lib/my-data/record"
import { RECORD_KINDS } from "@/lib/my-data/record"
import {
  CALL_DELETING,
  homeLine,
  KEPT_FOR_GOOD,
  keptLine,
  keptNote,
  KIND_NAMES,
  kindLine,
  MY_DATA,
  RECEIPTS,
  unreadLine,
  WORD_SETS,
} from "@/lib/my-data/words"
import { PHONE_ROOM } from "@/lib/phone-room/words"
import { KeptLink } from "./device-kept-link"
import { GrowthLine, placeNameFill } from "./device-my-data-charts"
import { Status, figureOf, Section, useMyData } from "./device-my-data-parts"
import { recordingsLink } from "./device-recordings-link"

/**
 * One kind kept for good: its way to the page that reads it, or, plain, why
 * there is none yet (`KEPT_WAYS`).
 */
const KeptRow = ({
  kind,
  record,
}: {
  kind: RecordKind
  record: RecordReading | undefined
}): JSX.Element => {
  const way = KEPT_WAYS[kind]
  const line = way.kind === "open" ? way.line : way.why
  const content = (
    <>
      <span className="text-sm font-medium break-words">
        {KEPT_FOR_GOOD[kind]}
      </span>
      {record?.kind === "read" ? (
        <span className="text-muted-foreground text-xs">
          {keptLine(record.held[kind])}
        </span>
      ) : null}
      <span className="text-muted-foreground text-xs">{line}</span>
    </>
  )
  return way.kind === "open" && hasAudience("apk") ? (
    <CardLink asChild className="min-h-12 px-4 py-2">
      <KeptLink page={way.page}>
        <CardLinkBody className="gap-0">{content}</CardLinkBody>
      </KeptLink>
    </CardLink>
  ) : (
    <div className="flex flex-col items-start px-4 py-2">{content}</div>
  )
}

/** What is kept for good, with home's count of each once home gave it. */
const KeptForGood = ({
  record,
}: {
  record: RecordReading | undefined
}): JSX.Element => (
  <Section title={MY_DATA.keptTitle}>
    <p className="bg-muted flex items-start gap-2 rounded-xl p-3 text-sm">
      <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{MY_DATA.kept}</span>
    </p>
    <ul className="flex flex-col gap-2">
      {RECORD_KINDS.map((kind) => (
        <li key={kind}>
          <KeptRow kind={kind} record={record} />
        </li>
      ))}
    </ul>
    <Status line={keptNote(record)} />
  </Section>
)

export const MyDataOverview = ({
  overview,
  record,
  unread = [],
}: {
  overview: Overview
  /** Home's count of the record kept for good, once home answered. */
  record?: RecordReading
  /**
   * The stores whose recordings on this phone aren't counted yet, or null
   * while this phone's recordings are read.
   */
  unread?: PhoneRead["unread"] | null
}): JSX.Element => {
  const Link = recordingsLink()
  // Until both sides are in, none counted isn't none.
  const phoneCounting = unread === null || unread.length > 0
  const counting =
    phoneCounting || (overview.home !== "read" && overview.home !== "unpaired")
  // The three places a recording settles in, and any other with one there.
  const shown = PLACES.filter(
    (place) =>
      ["home", "both", "phone"].includes(place) || overview.places[place] > 0
  )
  // One counted there is there; that none is takes both sides to say, for
  // what is only on home, and this phone's for the rest.
  const known = (place: PlaceName): boolean =>
    overview.places[place] > 0 ||
    (!phoneCounting && (place !== "home" || overview.homeBytes !== null))
  const most = Math.max(...overview.kinds.map((kind) => kind.bytes), 1)
  return (
    <div className="space-y-5">
      <Status line={homeLine(overview.home)} />
      <Status
        line={unread === null ? MY_DATA.phoneReading : unreadLine(unread)}
      />
      <div className="grid grid-cols-3 gap-2">
        <FigureCard
          look="tile"
          Link={Link}
          figure={figureOf(
            { filter: "onHome" },
            {
              value:
                overview.homeBytes === null
                  ? MY_DATA.unknown
                  : formatSize(overview.homeBytes),
              label: MY_DATA.tiles.home,
            },
            overview.homeCount === 0
          )}
        />
        <FigureCard
          look="tile"
          Link={Link}
          figure={figureOf(
            { filter: "notHome" },
            {
              value:
                phoneCounting && overview.phoneBytes === 0
                  ? MY_DATA.unknown
                  : formatSize(overview.phoneBytes),
              label: MY_DATA.tiles.phone,
            },
            overview.phoneBytes === 0
          )}
        />
        <FigureCard
          look="tile"
          Link={Link}
          figure={figureOf(
            { filter: null },
            {
              value:
                counting && overview.recordings === 0
                  ? MY_DATA.unknown
                  : String(overview.recordings),
              label: MY_DATA.tiles.recordings,
            },
            overview.recordings === 0
          )}
        />
      </div>
      <Section title={MY_DATA.recordings}>
        {overview.kinds.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {counting ? null : MY_DATA.none}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {overview.kinds.map((kind) => (
              <li key={kind.of}>
                <FigureCard
                  Link={Link}
                  share={kind.bytes / most}
                  figure={figureOf(
                    { filter: null, picks: { kind: kind.of } },
                    {
                      value: formatSize(kind.bytes),
                      label: KIND_NAMES[kind.of],
                      line: kindLine(kind.notes, kind.since, kind.phoneOnly),
                    }
                  )}
                />
              </li>
            ))}
          </ul>
        )}
      </Section>
      {overview.home === "read" ? (
        <GrowthLine growth={overview.growth} />
      ) : null}
      {overview.recordings === 0 ? null : (
        <Section title={MY_DATA.where.title}>
          <ul className="flex flex-col gap-2">
            {shown.map((place) => (
              <li key={place}>
                <FigureCard
                  Link={Link}
                  dotClass={placeNameFill(place)}
                  figure={figureOf(
                    { filter: null, picks: { place } },
                    {
                      value: known(place)
                        ? String(overview.places[place])
                        : MY_DATA.unknown,
                      label: PLACE_WORDS[place],
                      ...(place === "both" && overview.overstay > 0
                        ? { line: MY_DATA.where.overstay(overview.overstay) }
                        : {}),
                    },
                    overview.places[place] === 0
                  )}
                />
              </li>
            ))}
            {overview.aside === 0 ? null : (
              <li>
                <FigureCard
                  Link={Link}
                  figure={figureOf(
                    { filter: "aside" },
                    {
                      value: String(overview.aside),
                      label: MY_DATA.where.aside,
                      line: MY_DATA.where.asideLine,
                    }
                  )}
                />
              </li>
            )}
          </ul>
        </Section>
      )}
      <KeptForGood record={record} />
      <PageRow
        to="/settings/data/phone"
        title={PHONE_ROOM.row}
        line={PHONE_ROOM.rowLine}
      />
      <PageRow
        to="/settings/data/calls"
        title={CALL_DELETING.row}
        line={CALL_DELETING.rowLine}
      />
      <PageRow
        to="/settings/data/word-sets"
        title={WORD_SETS.row}
        line={WORD_SETS.rowLine}
      />
      <PageRow
        to="/settings/data/deleted"
        title={RECEIPTS.row}
        line={RECEIPTS.rowLine}
      />
    </div>
  )
}

const OVERVIEW: Page = { at: "overview" }

export const DeviceMyData = (): JSX.Element => {
  const state = useMyData(OVERVIEW)
  return (
    <MyDataOverview
      // oxlint-disable-next-line react/purity -- the clock read at render on purpose; Oxlint's port counts `new Date()`, which eslint-plugin-react-hooks did not (C2193)
      overview={overviewOf(state.home, state.phone, new Date(), state.every)}
      record={state.home.kind === "read" ? state.home.record : undefined}
      unread={state.phone?.unread ?? null}
    />
  )
}

/** The overview's way into one of My data's own pages. */
const PageRow = ({
  to,
  title,
  line,
}: {
  to:
    | "/settings/data/phone"
    | "/settings/data/calls"
    | "/settings/data/deleted"
    | "/settings/data/word-sets"
  title: string
  line: string
}): JSX.Element | null =>
  hasAudience("apk") ? (
    <CardLink asChild className="min-h-12 px-4 py-2">
      <Link to={to}>
        <CardLinkBody className="gap-0">
          <span className="text-sm font-medium">{title}</span>
          <span className="text-muted-foreground text-xs">{line}</span>
        </CardLinkBody>
      </Link>
    </CardLink>
  ) : null
