/**
 * My data (MY-DATA MD2, #2476) as the phone draws it, for
 * `../my-data-fit.spec.ts`: the overview with every kind of recording and
 * the widest numbers it says, the same before home has answered, a
 * kind's list, and the Deleted page's receipts. Each is mounted under a router of its own (a root and
 * nothing else), since its rows are route links. What fills this phone, and
 * the rows Settings › Home and the sharing mark's sheet give each record, are
 * beside them (#4171).
 */
import type { JSX } from "react"
import { MemoryRouted } from "@/test-support/memory-routed"
import type { HomeWord } from "@some-ui/core-utils"
import { createRootRoute } from "@tanstack/react-router"

import { INITIAL_KEPT } from "@/lib/home-link/kept-model"
import type { LaneFacts } from "@/lib/home-link/words"
import { laneView, WORDS } from "@/lib/home-link/words"
import { LANE_WAYS } from "@/lib/my-data/lane-ways"
import type {
  EveryNote,
  HomeReading,
  PhoneNote,
  PhoneRead,
} from "@/lib/my-data/model"
import { kindOf, KINDS, overviewOf } from "@/lib/my-data/model"
import type { RecordReading } from "@/lib/my-data/record"
import { RECORD_KINDS } from "@/lib/my-data/record"
import { breakdownOf } from "@/lib/phone-room/model"
import type { PhoneRoom, RoomSnapshot } from "@/lib/phone-room/runtime"
import type { AboutSources } from "@/lib/take-about/model"
import { NO_SOURCES } from "@/lib/take-about/model"
import { LaneFigures } from "@/components/settings/device-lane-figures"
import { MyDataOverview } from "@/components/settings/device-my-data"
import { MyDataReceipts } from "@/components/settings/device-my-data-receipts"
import { MyDataRecordings } from "@/components/settings/device-my-data-recordings"
import { DevicePhoneRoom } from "@/components/settings/device-phone-room"

const NOW = new Date("2026-11-02T12:00:00Z")
const MB = 1024 * 1024

/** A week's middle take whose recording went: heard ones, one set aside too. */
const went = (i: number): boolean => i % 12 === 4 || i % 12 === 0

/** Home holding every kind, the biggest with over a thousand megabytes. */
const HOME = {
  kind: "read",
  kept: {
    kinds: KINDS.map((of, i) => ({
      of,
      notes: 12_345 - i * 1_000,
      bytes: (1_234.5 - i * 120) * MB,
      setAside: 321,
      since: "2025-09-12T10:00:00.000Z",
    })),
    weeks: Array.from({ length: 20 }, (_, i) => ({
      week: new Date(Date.UTC(2026, 5, 22 + i * 7)).toISOString().slice(0, 10),
      notes: 40,
      bytes: 90 * MB,
      leftNotes: 0,
      leftBytes: 0,
    })),
    notes: Array.from({ length: 50 }, (_, i) => ({
      id: `home-${i}`,
      // Every twelfth (from the fourth) a week's middle take whose recording
      // went when its week closed (IW14), as home sends one: heard, with no
      // Play and no Delete; every twelfth from the first also set aside, for
      // the longest line a row says.
      recordedAt: new Date(
        Date.UTC(2026, 9, 30, 23, 59) - i * 3_600_000
      ).toISOString(),
      storedAt: "2026-10-31T00:00:00.000Z",
      size: 1_000_000,
      setAsideAt: i % 3 === 0 ? "2026-10-31T00:00:00.000Z" : null,
      // As home will mark takes once they're switched on (MD3): every row
      // that offers Delete… is drawn beside those that don't.
      deletable: i % 2 === 0 && !went(i),
      // Each way a row says what it is (MD8): long words, none heard, not
      // heard yet, and one whose audio home keeps to itself.
      durationMs: i % 4 === 2 ? null : 30_000 + i * 61_000,
      heard:
        i % 4 === 0
          ? "So what I keep coming back to is that the second scene doesn't earn the turn, and the whole middle sags because of it"
          : null,
      heardCut: i % 8 === 0,
      playsBack: i % 4 !== 3 && !went(i),
      recordingLetGoAt: went(i) ? "2026-10-31T00:00:00.000Z" : null,
    })),
  },
} satisfies HomeReading

/** Home's whole list, of a home keeping fifty of each kind (`FEWER`). */
const EVERY: EveryNote = {
  notes: KINDS.flatMap((of, i) =>
    HOME.kept.notes.map((note) => ({
      ...note,
      id: `${of}-${note.id}`,
      of,
      size: note.size * 20 * (KINDS.length - i),
      recordedAt: new Date(
        Date.parse(note.recordedAt) - i * 9 * 86_400_000
      ).toISOString(),
    }))
  ),
}

const FEWER = {
  ...HOME,
  kept: {
    ...HOME.kept,
    // As `EVERY` adds up: a page takes apart only what matches home's counts.
    kinds: HOME.kept.kinds.map((kind) => {
      const its = EVERY.notes.filter((note) => note.of === kind.of)
      return {
        ...kind,
        notes: its.length,
        bytes: its.reduce(
          (n, note) => n + (note.recordingLetGoAt === null ? note.size : 0),
          0
        ),
        setAside: its.filter((note) => note.setAsideAt !== null).length,
      }
    }),
  },
} satisfies HomeReading

/** Each word of home's, the longest reason among them. */
const PHONE_WORDS: ReadonlyArray<HomeWord> = [
  { says: "going" },
  { says: "not-yet", until: "paired" },
  {
    says: "refused",
    because: "home couldn't read what it's about.",
  },
  { says: "has", since: null },
  { says: "unread" },
]

const PHONE: ReadonlyArray<PhoneNote> = Array.from({ length: 6 }, (_, i) => ({
  id: `phone-${i}`,
  of: "studio",
  at: new Date(Date.UTC(2026, 10, 1, 21, 12) - i * 60_000).toISOString(),
  bytes: 999_999,
  word: PHONE_WORDS[i % PHONE_WORDS.length],
  keeps: "leaving" as const,
}))
const READ_HERE: PhoneRead = {
  notes: PHONE,
  unread: [],
}

/** Home holding many of every kind kept for good. */
const RECORD: RecordReading = {
  kind: "read",
  held: Object.fromEntries(
    RECORD_KINDS.map((kind) => [
      kind,
      { count: 12_345, since: "2025-09-12T10:00:00.000Z" },
    ])
  ),
}

/** What some takes were said for: a video with a long title, and a card. */
const ABOUT: AboutSources = {
  ...NO_SOURCES,
  videos: new Map([
    [
      "v1",
      {
        title:
          "Why the second scene has to earn its turn, and what the middle of the essay is for",
        scenes: [],
        takes: ["home-1", "home-2", "home-4", "phone-0", "phone-1"],
      },
    ],
  ]),
  spoken: new Map([["c1", { title: "Intro", parts: [["home-0"]] }]]),
}

/** `Screen` under a router of its own, opened at `path`. */
export const routed = (
  Screen: () => JSX.Element,
  path = "/settings/data"
): (() => JSX.Element) => {
  const Routed = (): JSX.Element => (
    <MemoryRouted
      initialTree={() => createRootRoute({ component: Screen })}
      initialPath={path}
    />
  )
  return Routed
}

/** Every kind on this phone, each kept in every place. */
const ROOM: PhoneRoom = {
  subscribe: () => noop,
  getSnapshot: (
    (snapshot: RoomSnapshot) => () =>
      snapshot
  )({
    reading: {
      kind: "read",
      breakdown: breakdownOf(
        { databaseBytes: 3 * MB, webViewBytes: 24 * MB, quotaBytes: 25 * MB },
        {
          notes: KINDS.flatMap((of, i) =>
            (i === 0
              ? PHONE_WORDS.filter(({ says }) => says === "has")
              : PHONE_WORDS
            ).map((word) => ({
              id: `${of}-${word.says}`,
              of,
              at: "2026-11-01T21:12:00.000Z",
              bytes: 1_234_567 / (i + 1),
              word,
              keeps: "leaving" as const,
            }))
          ),
          unread: ["studio", "soundbite"],
        }
      ),
    },
  }),
  refresh: () => Promise.resolve(),
  check: () => Promise.resolve(),
}

/** Every record sent home, with many of each kind there and some not taken. */
const FACTS: LaneFacts = {
  held: Object.fromEntries(
    Object.keys(LANE_WAYS).map((kind) => [kind, 12_345])
  ),
  refused: Object.fromEntries(
    Object.keys(LANE_WAYS).map((kind) => [kind, 123])
  ),
  waiting: 0,
  hidden: 0,
  pulled: true,
  pairing: "unpaired",
  run: INITIAL_KEPT,
  serves: null,
  away: null,
  blocked: null,
}

const noop = (): void => undefined

/** What Settings › Home says of every record, under `facts`. */
const keptOnHome = (facts: LaneFacts): (() => JSX.Element) =>
  routed(
    () => (
      <>
        {Object.values(WORDS).map((lane) => (
          <LaneFigures key={lane.title} rows={laneView(lane, facts).rows} />
        ))}
      </>
    ),
    "/settings/home"
  )

export const MY_DATA_FIXTURES = {
  "my-data": routed(() => (
    <MyDataOverview
      overview={overviewOf(HOME, READ_HERE, NOW)}
      record={RECORD}
    />
  )),
  "my-data-unpaired": routed(() => (
    <MyDataOverview
      overview={overviewOf({ kind: "unpaired" }, READ_HERE, NOW)}
    />
  )),
  "my-data-kind": routed(() => (
    <MyDataRecordings
      onBy={noop}
      view={kindOf("studio", "studio", HOME, READ_HERE, NOW, ABOUT)}
      playing="phone-0"
      unread={[]}
      onPlay={noop}
      onStop={noop}
      onDelete={noop}
    />
  )),
  "my-data-figure": routed(() => (
    <MyDataRecordings
      onBy={noop}
      shows={{ filter: "onHome" }}
      view={kindOf(null, null, FEWER, READ_HERE, NOW, ABOUT, EVERY)}
      playing={null}
      unread={[]}
      onPlay={noop}
      onStop={noop}
    />
  )),
  "my-data-deleted": routed(() => (
    <MyDataReceipts
      about={ABOUT}
      state={{
        seq: 1,
        reading: {
          kind: "read",
          total: 40,
          receipts: KINDS.map((of, i) => ({
            id: `home-${i}`,
            of,
            recordedAt: "2026-10-28T10:00:00.000Z",
            storedAt: "2026-10-28T10:01:00.000Z",
            size: 1_000_000 * (i + 1),
            deletedAt: new Date(Date.UTC(2026, 10, 1 + i)).toISOString(),
            went: ["recording", "words", "set-aside mark", "conveyor history"],
            stayed: i % 3 === 0 ? ["note", "words"] : ["drive copy"],
          })),
        },
      }}
    />
  )),
  "phone-room": routed(
    () => <DevicePhoneRoom room={ROOM} />,
    "/settings/data/phone"
  ),
  "kept-on-home": keptOnHome(FACTS),
  // While the phone still reads its pairing (PO1): each row is checking.
  "kept-on-home-checking": keptOnHome({ ...FACTS, pairing: "reading" }),
} satisfies Record<string, () => JSX.Element>

export type MyDataId = keyof typeof MY_DATA_FIXTURES
