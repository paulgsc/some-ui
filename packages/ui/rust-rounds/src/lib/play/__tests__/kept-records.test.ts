/**
 * KR1 (`@some-ui/vite-config/vitest/kept-records`) over Rust Rounds' four
 * records, opened and written as the session does: the log (appended to
 * what is stored), what plays, the card left on screen, and the homes
 * sittings left the phone for.
 */
import { NOTHING_HELD } from "@rust-rounds/lib/play/held"
import { LET_GO_KEY } from "@rust-rounds/lib/play/keys"
import type { Place } from "@rust-rounds/lib/play/store"
import {
  HELD_KEY,
  keptRounds,
  LOG_KEY,
  PLACE_KEY,
} from "@rust-rounds/lib/play/store"
import { INDEXING_01 } from "@rust-rounds/lib/worked-example"
import { WORKED_LOG } from "@rust-rounds/lib/worked-example/fixture"
import type {
  KeptHandle,
  KeptStore,
} from "@some-ui/vite-config/vitest/kept-records"
import { describeKeptRecords } from "@some-ui/vite-config/vitest/kept-records"

const PLACE: Place = {
  visit: {
    round: INDEXING_01.id,
    card: "b",
    note: null,
    pinned: false,
    again: "fresh",
  },
  menu: null,
  title: { concept: "indexing", number: 2 },
}

const [event] = WORKED_LOG.sessions[0]?.cards ?? []

const stores: ReadonlyArray<KeptStore> = [
  {
    name: "the Rust Rounds log",
    key: LOG_KEY,
    older: '{"schema":"some-ui.rust-round-log/0","sessions":[]}',
    open: (storage): KeptHandle => ({
      write: (): unknown =>
        event !== undefined &&
        keptRounds(storage).append(
          { id: "s", startedAt: "2026-10-30T19:00:00Z" },
          { kind: "card", event, guessedWrong: false }
        ),
      read: (): unknown => keptRounds(storage).open().log,
    }),
  },
  {
    name: "the rounds Rust Rounds holds",
    key: HELD_KEY,
    older: '{"rounds":[]}',
    open: (storage): KeptHandle => ({
      write: (): unknown =>
        keptRounds(storage).hold({
          ...NOTHING_HELD,
          rounds: [{ ...INDEXING_01, id: "indexing-02" }],
        }),
      read: (): unknown => keptRounds(storage).open().held,
    }),
  },
  {
    name: "the Rust Rounds card left on screen",
    key: PLACE_KEY,
    older: '{"v":1,"visit":{"round":"indexing-01","card":"b"}}',
    open: (storage): KeptHandle => ({
      write: (): unknown =>
        keptRounds(storage).place({
          place: PLACE,
          taking: { line: "rust-rounds:indexing-01/b", since: 1 },
          pending: [],
          desk: null,
          deskPending: [],
        }),
      read: (): unknown => {
        const { place, taking, pending } = keptRounds(storage).open()
        return { place, taking, pending }
      },
    }),
  },
  {
    name: "the homes sittings left this phone for",
    key: LET_GO_KEY,
    older: "true",
    open: (storage): KeptHandle => ({
      write: (): unknown =>
        keptRounds(storage).noteLeft("p1", new Set(["one"])),
      read: (): unknown => keptRounds(storage).leftFor(),
    }),
  },
]

describeKeptRecords(stores)
