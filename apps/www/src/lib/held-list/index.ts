/**
 * A phone store's takes (KS1, `@some-ui/voice-capture`'s `take-shelf.ts`): the
 * list in `localStorage` (`lib/bounded-list`) and, among them, each take that
 * list lacks, whose entry sits beside its audio on the shelf. One list to
 * read and change; a change is written to the list whole, so the takes it
 * lacks go in with the first write that fits; until then a change to those it
 * has is written alone. An item no audio sits beside (`put`) is written with
 * those the list has.
 */
import { localStorageOrNull } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { savingShelf, TakeShelf } from "@some-ui/voice-capture"
import { openShelf } from "@some-ui/voice-capture"

import { leftOf } from "@/lib/audio-leaves"
import type { UnreadRows } from "@/lib/bounded-list"
import { boundedList } from "@/lib/bounded-list"
import type { SoundShelf } from "@/lib/sound-let-go"

import { reportUnread, rowsAside } from "./aside"
import type { HeldEntry, Stands, Stood } from "./believe"
import { believe, isSame, latest } from "./believe"

export type { HeldEntry, Stands } from "./believe"

/** What a mark's id starts with, where a take's is its own. */
const MARK = "replaced:"

type HeldItem = { readonly id: string }

/** Where the desks' takes and the scene notes say it: on the item itself. */
export const onItem = <
  T extends Stood & { readonly waits?: true },
>(): Stands<T> => ({
  of: ({ standing, setAsideAt }) => ({ standing, setAsideAt }),
  to: (item, stood) => ({ ...item, ...stood }),
  // One waits for its Send only while both say so.
  both: (went, row) => ({
    ...row,
    ...went,
    waits: row.waits === true ? went.waits : undefined,
  }),
})

export type HeldList<T> = {
  /** Newest first. */
  readonly read: () => Array<T>
  /**
   * Puts an item no audio sits beside in the list, or one the list has as it
   * now reads; false when the device wouldn't store it.
   */
  readonly put: (item: T) => boolean
  /** Adds a take whose audio and entry are on the shelf. */
  readonly add: (entry: HeldEntry<T>) => void
  /**
   * False, removing none, when the device wouldn't store it. `freed` is called
   * once they are gone, before a take the list lacks goes into the room they
   * leave.
   */
  readonly remove: (ids: ReadonlyArray<string>, freed?: () => void) => boolean
  /** Changes each item, all or none; false when the device wouldn't store it. */
  readonly update: (change: (item: T) => T) => boolean
  /**
   * Take `id` as it reads now, for the mark beside its audio as that leaves
   * (`lib/audio-leaves`): a start finds it there where the list lacks it, or
   * was not saved with what became of it.
   */
  readonly entry: (id: string) => HeldEntry<T> | undefined
  /** The takes the list itself has, whatever sits on the shelf. */
  readonly listed: () => ReadonlySet<string>
  /** Whether the shelf says more of take `id` than the list was saved with. */
  readonly isBehind: (id: string) => boolean
  /**
   * A start's, before it finishes the removals noted and not done: what each
   * take going then superseded stays so, which only its entry may say. Where
   * the shelf won't keep that, `open` has the list say it. Rejects when the
   * shelf couldn't be read, so nothing goes with its word unread.
   */
  readonly keepReplaced: () => Promise<void>
  /** What a start finds beside the audio (`openShelf`); the ids with audio. */
  readonly open: () => Promise<ReadonlySet<string>>
}

export function heldList<T extends HeldItem>({
  key,
  max,
  isItem,
  at,
  stands,
  shelf,
  given = (item): T => item,
  changed = (): void => undefined,
  unread,
}: {
  readonly key: string
  readonly max: number
  readonly isItem: (value: unknown) => value is T
  /** When an item was said, ms since the epoch. */
  readonly at: (item: T) => number
  readonly stands: Stands<T>
  readonly shelf: {
    readonly audio: () => SoundShelf<TakeShelf>
    readonly isFresh: ReturnType<typeof savingShelf>["isFresh"]
    /** The ids of the marks beside where a take's audio is or was. */
    readonly marks?: (id: string) => ReadonlyArray<string>
  }
  /** A take as a start gives it back, the list lacking it. */
  readonly given?: (item: T) => T
  /** A start found takes the list lacks, or had otherwise. */
  readonly changed?: () => void
  /**
   * How a row with no sound here comes back once a build can read it (UR1,
   * `lib/bounded-list`), for a list that has such rows. Not for a desk whose
   * takes wait for a Send, which comes back marked so (`given`).
   */
  readonly unread?: UnreadRows<T>
}): HeldList<T> {
  const list = boundedList(key, max, isItem, undefined, unread)
  let held: ReadonlyArray<HeldEntry<T>> = []
  /** Takes superseded by one let go since, as the shelf's marks say. */
  let replaced: ReadonlyArray<string> = []
  /**
   * Takes this page load gave the list, each with the one it supersedes: the
   * list may not be saved with them yet.
   */
  const joined = new Map<string, string | null>()
  /** Takes let go in this page load: nothing on the shelf brings one back. */
  const gone = new Set<string>()
  /** Listed takes as the shelf has them, of which the list missed some. */
  let restored: ReadonlyMap<string, T> = new Map()

  /** Those a start found the list was saved with less of. */
  let behind: ReadonlySet<string> = new Set()

  /** What a start found said of each take on the shelf, listed or not. */
  let believed: ReturnType<typeof believe<T>> = new Map()

  /** The list as this page load found it: what it says since may not be saved. */
  let found: ReadonlyMap<string, T> | null = null
  const atFirst = (): ReadonlyMap<string, T> =>
    (found ??= new Map(list.read().map((item) => [item.id, item])))

  const listing = (): Array<T> => {
    atFirst()
    return list.read().map((item) => restored.get(item.id) ?? item)
  }

  const lacked = (listed: ReadonlyArray<T>): ReadonlyArray<HeldEntry<T>> =>
    held.filter(({ item }) => !listed.some(({ id }) => id === item.id))

  /**
   * The takes something said since superseded, still here or let go. Two may
   * supersede one, where a start couldn't read the first: the later stands.
   */
  const again = (listed: ReadonlyArray<T>): ReadonlySet<string | null> => {
    const more = lacked(listed)
    const isOvertaken = (entry: HeldEntry<T>): boolean =>
      entry.supersedes !== null &&
      more.some(
        ({ item, supersedes }) =>
          supersedes === entry.supersedes && at(item) > at(entry.item)
      )
    return new Set([
      ...replaced,
      ...more.map(({ supersedes }) => supersedes),
      ...more.filter(isOvertaken).map(({ item }) => item.id),
    ])
  }

  const read = (): Array<T> => {
    const listed = listing()
    const more = lacked(listed)
    if (more.length === 0 && replaced.length === 0) return listed
    const superseded = again(listed)
    return [...more.map(({ item }) => item), ...listed]
      .map((item) =>
        stands.of(item).standing === undefined && superseded.has(item.id)
          ? stands.to(item, { standing: "earlier" })
          : item
      )
      .sort((a, b) => at(b) - at(a))
  }

  /**
   * Stores `next`: whole as the list, which then lacks none of it, or, where
   * that doesn't fit, only the takes the list has, or those without the
   * standing `read` gave them, which it gives them again, or those as the
   * list has them, where only the shelf says more. Past `max` the
   * whole isn't tried: the list would drop its oldest. False when none was
   * stored.
   */
  const stored = (next: ReadonlyArray<T>): boolean => {
    if (next.length <= max && list.replace(next)) {
      for (const { item, supersedes } of held) joined.set(item.id, supersedes)
      held = []
      restored = new Map()
      return true
    }
    const was = list.read()
    const superseded = again(was)
    const own = next.filter(({ id }) => was.some((each) => each.id === id))
    const bare = own.map((item) => {
      const before = was.find(({ id }) => id === item.id)
      return (before === undefined ||
        stands.of(before).standing === undefined) &&
        stands.of(item).standing === "earlier" &&
        superseded.has(item.id)
        ? stands.to(item, { standing: undefined })
        : item
    })
    // Untouched by this change, one the shelf says more of waits for room.
    const waiting = new Map(
      own.flatMap((item): Array<[string, T]> => {
        const more = restored.get(item.id)
        const row = was.find(({ id }) => id === item.id)
        const isIt =
          more !== undefined &&
          (isSame(item, more) ||
            isSame(item, stands.to(more, { standing: "earlier" })))
        return isIt && row !== undefined ? [[item.id, row]] : []
      })
    )
    const least = bare.map((item) => waiting.get(item.id) ?? item)
    const tried = new Set(next.length <= max ? [JSON.stringify(next)] : [])
    const fits = (each: ReadonlyArray<T>): boolean => {
      const text = JSON.stringify(each)
      if (text === JSON.stringify(was)) return true
      if (tried.has(text)) return false
      tried.add(text)
      return list.replace(each)
    }
    if (fits(own) || fits(bare)) {
      restored = new Map()
      return true
    }
    if (waiting.size === 0 || !fits(least)) return false
    restored = new Map([...restored].filter(([id]) => waiting.has(id)))
    return true
  }

  const failed = (error: unknown): void =>
    reportFailure({
      port: "a take's entry beside its audio",
      error: toIntentError(error),
    })

  /** What take `id` supersedes, where the list may not be saved with it. */
  const over = (id: string): string | null =>
    held.find(({ item }) => item.id === id)?.supersedes ??
    joined.get(id) ??
    believed.get(id)?.supersedes ??
    null

  /** Once `ids` are let go: what each superseded stays so. */
  const letGo = (ids: ReadonlyArray<string>): void => {
    for (const id of ids) {
      const target = over(id)
      if (target === null) continue
      replaced = [...replaced, target]
      shelf.audio().mark(`${MARK}${id}`, { replaced: target }).catch(failed)
    }
  }

  return {
    read,
    put: (item) => list.put(item, ({ id }) => id === item.id) !== "unwritable",
    add(entry): void {
      held = [...held, entry]
      stored(read())
    },
    remove(ids, freed): boolean {
      const going = new Set(ids)
      const was = list.read()
      const left = was.filter(({ id }) => !going.has(id))
      // Alone first: that takes no room, whatever the list lacks.
      if (left.length < was.length && !list.replace(left)) return false
      letGo(ids)
      for (const id of ids) gone.add(id)
      held = held.filter(({ item }) => !going.has(item.id))
      freed?.()
      if (held.length > 0 || restored.size > 0 || replaced.length > 0)
        stored(read())
      return true
    },
    update(change): boolean {
      const now = read()
      const next = now.map(change)
      const moved = new Map(
        next.flatMap((item, n) => (item === now[n] ? [] : [[item.id, item]]))
      )
      if (!stored(next) && list.read().some(({ id }) => moved.has(id)))
        return false
      held = held.map((entry) => {
        const item = moved.get(entry.item.id)
        return item === undefined ? entry : { ...entry, item }
      })
      // Listed or not: the list may be killed before it is saved so. Nothing
      // is noted of one whose entry a start has cleared.
      for (const [id, item] of moved)
        for (const at of [id, ...(shelf.marks?.(id) ?? [])])
          shelf
            .audio()
            .note(at, { item, supersedes: over(id) })
            .catch(failed)
      return true
    },
    entry(id): HeldEntry<T> | undefined {
      const item = read().find((each) => each.id === id)
      return item === undefined ? undefined : { item, supersedes: over(id) }
    },
    isBehind: (id) => behind.has(id),
    listed: () => new Set(list.read().map(({ id }) => id)),
    async keepReplaced(): Promise<void> {
      const audio = shelf.audio()
      const owed = new Set(audio.owed())
      if (owed.size === 0) return
      for (const { id: at, entry } of await audio.unlisted()) {
        const target = owed.has(at) ? entryOf(entry, isItem)?.supersedes : null
        if (typeof target !== "string") continue
        replaced = [...replaced, target]
        await audio.mark(`${MARK}${at}`, { replaced: target }).catch(failed)
      }
    },
    async open(): Promise<ReadonlySet<string>> {
      /** Each entry found, and where it sits: beside audio, or a mark. */
      let found: ReadonlyArray<{
        readonly at: string
        readonly entry: HeldEntry<T>
      }> = []
      const marks: Array<{ id: string; target: string }> = []
      const saved = atFirst()
      /** What a take was said over, as any entry says. */
      const under = new Set<string>()
      const audio = shelf.audio()
      const withAudio = await openShelf({
        audio,
        aside: rowsAside({
          storage: localStorageOrNull(),
          prefix: `${key}:unreadable:`,
          read: (row) => (isItem(row) ? row : null),
        }),
        unread: (count) => reportUnread(key, count),
        named: () => saved.keys(),
        // One let go, its removal not done yet, isn't shown again.
        fresh: (at) => {
          const id = leftOf(at)?.id ?? at
          return (
            shelf.isFresh(id) || joined.has(id) || audio.owed().includes(at)
          )
        },
        isBehind: (id, value) => {
          const entry = entryOf(value, isItem)
          if (typeof entry?.supersedes === "string") under.add(entry.supersedes)
          return (
            entry !== null &&
            believe(
              {
                rows: saved,
                aside: entry.aside === true ? [entry] : [],
                marks: [],
                beside: entry.aside === true ? [] : [entry],
              },
              stands
            ).get(id)?.isBehind === true
          )
        },
        hold: (value, at) => {
          const entry = entryOf(value, isItem)
          if (entry === null) return
          if (entry.supersedes !== null) under.add(entry.supersedes)
          found = [...found, { at, entry }]
        },
        // One the list lacks may be back though it has the one said over it,
        // whose entry goes now: its own says it was from then on.
        beforeClear: async (): Promise<void> => {
          const overtaken = found.filter(
            ({ entry: { item } }) =>
              under.has(item.id) && stands.of(item).standing === undefined
          )
          const earlier = new Map(
            overtaken.map(({ at, entry }) => [
              at,
              {
                ...entry,
                item: stands.to(entry.item, { standing: "earlier" }),
              },
            ])
          )
          found = found.map(({ at, entry }) => ({
            at,
            entry: earlier.get(at) ?? entry,
          }))
          for (const [at, entry] of earlier) {
            // As it reads now: it may have been set aside since it was read.
            const row = read().find(({ id }) => id === entry.item.id)
            const item =
              row === undefined ? entry.item : latest(entry.item, row, stands)
            await audio.note(at, { ...entry, item })
          }
        },
        marked: (id, value) => {
          const target: unknown = Reflect.get(Object(value), "replaced")
          if (id.startsWith(MARK) && typeof target === "string")
            marks.push({ id, target })
        },
      })
      const those = (
        isOne: (at: string, entry: HeldEntry<T>) => boolean
      ): ReadonlyArray<HeldEntry<T>> =>
        found.flatMap(({ at, entry }) => (isOne(at, entry) ? [entry] : []))
      const isMark = (at: string): boolean => leftOf(at) !== null
      believed = believe(
        {
          rows: saved,
          aside: those((_, entry) => entry.aside === true),
          marks: those((at, entry) => entry.aside !== true && isMark(at)),
          beside: those((at, entry) => entry.aside !== true && !isMark(at)),
        },
        stands
      )
      behind = new Set(
        [...believed].flatMap(([id, { isBehind }]) => (isBehind ? [id] : []))
      )
      // What this page load has done since is in the list as it reads now.
      restored = new Map([
        ...restored,
        ...list.read().flatMap((row): Array<[string, T]> => {
          const believedOf = believed.get(row.id)
          return believedOf === undefined
            ? []
            : [[row.id, latest(believedOf.item, row, stands)]]
        }),
      ])
      const shown = new Set(read().map(({ id }) => id))
      const more = [...believed].flatMap(
        ([id, { item, supersedes }]): Array<HeldEntry<T>> =>
          shown.has(id) || gone.has(id)
            ? []
            : [{ item: withAudio.has(id) ? given(item) : item, supersedes }]
      )
      for (const { item } of more) shown.add(item.id)
      held = [...held, ...more]
      const stood = (id: string): Stood["standing"] => {
        const was = saved.get(id)
        return was === undefined ? undefined : stands.of(was).standing
      }
      // A mark is done with once the list was saved with its take's standing,
      // which one this page gave may not be yet, or the take is nowhere; a
      // list that names nothing may be one that can't be read.
      const done = marks.filter(
        ({ target }) =>
          !replaced.includes(target) &&
          (stood(target) !== undefined ||
            (saved.size > 0 &&
              !saved.has(target) &&
              !withAudio.has(target) &&
              !shown.has(target)))
      )
      replaced = [
        ...new Set([
          ...replaced,
          ...marks.filter((mark) => !done.includes(mark)).map((m) => m.target),
        ]),
      ]
      const back = more.length > 0 || restored.size > 0
      if (held.length > 0 || restored.size > 0 || replaced.length > 0)
        stored(read())
      if (back || replaced.length > 0) changed()
      await audio.listed(done.map(({ id }) => id)).catch(failed)
      return withAudio
    },
  }
}

/** An entry as it was put beside its audio; null when this build can't read it. */
function entryOf<T>(
  value: unknown,
  isItem: (value: unknown) => value is T
): HeldEntry<T> | null {
  if (typeof value !== "object" || value === null) return null
  const item: unknown = Reflect.get(value, "item")
  const supersedes: unknown = Reflect.get(value, "supersedes")
  return isItem(item)
    ? {
        item,
        supersedes: typeof supersedes === "string" ? supersedes : null,
        ...(Reflect.get(value, "aside") === true
          ? { aside: true as const }
          : {}),
      }
    : null
}
