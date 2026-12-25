/**
 * What a start believes of each take (KS1, `@some-ui/voice-capture`'s
 * `take-shelf.ts`). A take is said in up to five places: its row in the
 * list, which the device may have saved before what was done last; its entry
 * beside its audio; and one beside each mark that its audio left, or was
 * leaving (`lib/audio-leaves`), and a list a build moved aside (`./aside`),
 * whose copy is the oldest there is. Of the rest none is always the latest, so this alone
 * decides, over all of them at once, and whether a copy may be cleared is
 * read off what it decided.
 */

/** Whether a take is current, or out of view and why; absent, current. */
export type Stood = {
  readonly standing?: "earlier" | "set-aside" | undefined
  /** When it was set aside. */
  readonly setAsideAt?: unknown
}

/** Where an item says how it stands. */
export type Stands<T> = {
  readonly of: (item: T) => Stood
  readonly to: (item: T, stood: Stood) => T
  /** `later` and what `other`, the same item, says besides. */
  readonly both: (later: T, other: T) => T
}

/** What is written beside a take's audio: the take, and the one it supersedes. */
export type HeldEntry<T> = {
  readonly item: T
  readonly supersedes: string | null
  /** From a list a build moved aside: the oldest copy of the take there is. */
  readonly aside?: true
}

/** A take as a start believes it. */
export type Believed<T> = HeldEntry<T> & {
  /** The list was saved with it, and with less of it than this. */
  readonly isBehind: boolean
}

/**
 * Each take the shelf says anything of, by id. `rows` is the list as it was
 * saved, `aside` entries from a list moved aside, older than any row, `marks` the entries beside its marks, `beside` those beside audio,
 * which are written with every change while they are there, so where two say
 * otherwise of one thing they are the later.
 */
export function believe<T extends { readonly id: string }>(
  {
    rows,
    aside,
    marks,
    beside,
  }: {
    readonly rows: ReadonlyMap<string, T>
    readonly aside: ReadonlyArray<HeldEntry<T>>
    readonly marks: ReadonlyArray<HeldEntry<T>>
    readonly beside: ReadonlyArray<HeldEntry<T>>
  },
  stands: Stands<T>
): ReadonlyMap<string, Believed<T>> {
  const believed = new Map<string, Believed<T>>()
  for (const entry of [...aside, ...marks, ...beside]) {
    const { item, supersedes } = entry
    const { id } = item
    const row = rows.get(id)
    const before = believed.get(id)
    const other = before?.item ?? row
    const both =
      other === undefined
        ? item
        : entry.aside === true
          ? latest(other, item, stands)
          : latest(item, other, stands)
    believed.set(id, {
      item: both,
      supersedes: supersedes ?? before?.supersedes ?? null,
      isBehind: row !== undefined && !isSame(both, row),
    })
  }
  return believed
}

/**
 * Two copies of one take as one: a take only gains what it says, so what
 * either says it says. A standing only moves on (current, earlier, set
 * aside), so the further of the two is the later.
 */
export function latest<T>(item: T, other: T, stands: Stands<T>): T {
  const was = stands.of(item).standing
  const now = stands.of(other)
  const further =
    now.standing === "set-aside"
      ? was !== "set-aside"
      : now.standing === "earlier" && was === undefined
  const both = stands.both(item, other)
  return further ? stands.to(both, now) : both
}

/** Whether two copies of a take say the same. */
export function isSame(a: object, b: object): boolean {
  const said = (of: object): string =>
    JSON.stringify(
      Object.entries(of)
        .filter(([, value]) => value !== undefined)
        .sort(([one], [other]) => (one < other ? -1 : 1))
    )
  return said(a) === said(b)
}
