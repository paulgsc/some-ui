/**
 * JG1 (`src/graph.ts`), and how often its rules are wrong, over made-up
 * inboxes: `asked`, one for each shape #4720 names, and two sets written by an
 * author who was not shown the rules (`blind-1`, `blind-2`). The counts are
 * what the rules came to. Never tune the rules to a blind set: a change of
 * rule moves its counts and is judged by them, and one tuned to a set needs a
 * new set, written blind.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { isSameName, nameForms, startsAlike } from "@job-desk/company-name"
import {
  type Employer,
  type Entry,
  graphOf,
  type Placed,
  type Sender,
  type Word,
} from "@job-desk/graph"
import {
  addDays,
  shuffledBySeed,
  unitIntervalsBySeed,
} from "@some-ui/core-utils"
import { describe, expect, it, vi } from "vitest"
import { z } from "zod"

/** An empty column says it isn't known. */
const TextSchema = z.string().transform((said) => (said === "" ? null : said))
const ItemSchema = z.tuple([
  z.string().min(1),
  z.string().min(1),
  z.enum(["application", "message"]),
  z.coerce.number().int(),
  z.string().min(1),
  TextSchema,
  TextSchema,
  TextSchema,
  z.string(),
  z.string().min(1),
  TextSchema,
])
type Item = Omit<Entry, "day" | "job" | "sender" | "keys"> & {
  readonly inbox: string
  readonly day: number
  readonly domain: string | null
  /** Each `<kind> <key>`. */
  readonly keys: ReadonlyArray<string>
  /** The truth: which application it is of; null when no one could tell. */
  readonly application: string | null
}

/** One line of a set: its columns, in the order its first line names them. */
function itemOf(line: string): Item {
  const [
    inbox,
    id,
    kind,
    day,
    company,
    role,
    place,
    domain,
    keys,
    ,
    application,
  ] = ItemSchema.parse(line.split("\t"))
  return {
    inbox,
    id,
    kind,
    day,
    company,
    role,
    place,
    domain,
    keys: keys === "" ? [] : keys.split("; "),
    application,
  }
}
type Inbox = { readonly name: string; readonly items: ReadonlyArray<Item> }

/** Made-up hiring systems, boards and free mail, which are no company's own. */
const SHARED = [
  "greenhost.example",
  "leverly.example",
  "indeed.example",
  "linkedin.example",
  "gmail.example",
]

function senderOf(domain: string | null, company: string): Sender | null {
  if (domain === null) return null
  const site = domain.split(".").slice(-2).join(".")
  const [label = ""] = site.split(".")
  return SHARED.includes(site)
    ? null
    : { site, isLikeName: startsAlike(nameForms(label), nameForms(company)) }
}

const KeySchema = z.enum(["meeting", "posting", "thread", "link"])

const entryOf = (item: Item): Entry => ({
  id: item.id,
  kind: item.kind,
  day: addDays("2027-01-01", item.day),
  company: item.company,
  role: item.role,
  place: item.place,
  job: null,
  sender: senderOf(item.domain, item.company),
  keys: item.keys.map((said) => {
    const [is, ...key] = said.split(" ")
    return { is: KeySchema.parse(is), key: key.join(" ") }
  }),
})

/** What is known of it now: who it names, and nothing of what it shares. */
const keptOf = (item: Item): Entry => ({
  ...entryOf(item),
  sender: null,
  keys: [],
})

function inboxesOf(set: string): ReadonlyArray<Inbox> {
  const [, ...lines] = readFileSync(
    join(import.meta.dirname, "fixtures/graph", `${set}.tsv`),
    "utf8"
  )
    .trimEnd()
    .split("\n")
  const items = lines.map(itemOf)
  return [...new Set(items.map((i) => i.inbox))].map((name) => ({
    name,
    items: items.filter((i) => i.inbox === name),
  }))
}

const placedIn = (graph: ReadonlyArray<Employer>): ReadonlyArray<Placed> =>
  graph.flatMap((e) => [...e.applications.flat(), ...e.unplaced])

/** Which application each entry is shown under; absent for one of several. */
const shownIn = (graph: ReadonlyArray<Employer>): ReadonlyMap<string, string> =>
  new Map(
    graph.flatMap((e) =>
      e.applications.flatMap((a) =>
        a.map(({ id }) => [id, a[0]?.id ?? ""] as const)
      )
    )
  )

const pairs = <T>(all: ReadonlyArray<T>): ReadonlyArray<readonly [T, T]> =>
  all.flatMap((a, i) => all.slice(i + 1).map((b) => [a, b] as const))

type Count = {
  /** Pairs of one application shown apart, of all such pairs. */
  strangers: string
  /** Pairs of two applications shown as one, of all such pairs. */
  merged: string
  /** Entries no one could place, said to be of more than one, of all such. */
  unknown: string
  /** Entries that could be placed and weren't. */
  unplaced: number
}

function countOf(
  inboxes: ReadonlyArray<Inbox>,
  read: (item: Item) => Entry
): Count {
  const n = { same: 0, strangers: 0, two: 0, merged: 0, open: 0, unknown: 0 }
  let unplaced = 0
  for (const { items } of inboxes) {
    const shown = shownIn(graphOf(items.map(read)))
    for (const { id, application } of items) {
      if (application !== null) unplaced += shown.has(id) ? 0 : 1
      else {
        n.open += 1
        n.unknown += shown.has(id) ? 0 : 1
      }
    }
    for (const [a, b] of pairs(items)) {
      if (a.application === null || b.application === null) continue
      const at = shown.get(a.id)
      const isOne = at !== undefined && at === shown.get(b.id)
      if (a.application === b.application) {
        n.same += 1
        n.strangers += isOne ? 0 : 1
      } else {
        n.two += 1
        n.merged += isOne ? 1 : 0
      }
    }
  }
  return {
    strangers: `${String(n.strangers)} of ${String(n.same)}`,
    merged: `${String(n.merged)} of ${String(n.two)}`,
    unknown: `${String(n.unknown)} of ${String(n.open)}`,
    unplaced,
  }
}

const SETS = ["asked", "blind-1", "blind-2"] as const
const ALL = SETS.flatMap(inboxesOf)

/** The application each entry is in, or those it could be of. */
const wherein = (graph: ReadonlyArray<Employer>): ReadonlyMap<string, string> =>
  new Map([
    ...shownIn(graph),
    ...graph.flatMap((e) =>
      e.unplaced.map(
        ({ id, placement }) =>
          [
            id,
            `of ${placement.is === "unknown" ? placement.among.join() : ""}`,
          ] as const
      )
    ),
  ])

const newestOf = (words: ReadonlyArray<Word>): ReadonlyArray<Word> =>
  words.filter(
    (w) =>
      !words.some(
        (o) =>
          w.entries.every((id) => o.entries.includes(id)) &&
          (o.at > w.at || (o.at === w.at && o.id > w.id))
      )
  )

/** The same few values over and over, so that they meet. */
function randomGraph(seed: number): {
  readonly entries: ReadonlyArray<Entry>
  readonly words: ReadonlyArray<Word>
} {
  const next = unitIntervalsBySeed(seed)
  const upTo = (n: number): number => Math.floor(next() * n)
  const one = <T>(...of: ReadonlyArray<T>): T | null =>
    of[upTo(of.length)] ?? null
  const ids = Array.from({ length: 2 + upTo(8) }, (_, i) => `e ${String(i)}`)
  const entries = ids.map((id): Entry => {
    const site = one("a", "b", null, null)
    return {
      id,
      kind: one("application", "message", "message") ?? "message",
      day: addDays("2027-01-01", upTo(5) * 25),
      company: one("Acme", "Acme.ai", "Acme Health", "Bolt") ?? "",
      role: one("Buyer", "Baker", null, null, null),
      place: one("York", "Leeds", null, null),
      job: one("j", "k", null, null, null, null),
      sender: site === null ? null : { site, isLikeName: upTo(2) === 0 },
      keys: (["meeting", "thread"] as const).flatMap((is) =>
        upTo(3) === 0 ? [{ is, key: String(upTo(2)) }] : []
      ),
    }
  })
  const words = Array.from({ length: upTo(5) }, (_, i): Word => {
    const a = upTo(ids.length)
    const b = (a + 1 + upTo(ids.length - 1)) % ids.length
    return {
      id: `w${String(i)}`,
      at: `2027-02-0${String(1 + upTo(3))}T09:00:00Z`,
      says: upTo(3) === 0 ? "apart" : "same",
      entries: [ids[a] ?? "", ids[b] ?? ""],
    }
  })
  return { entries, words }
}

const entry = (id: string, more: Partial<Entry>): Entry => ({
  id,
  kind: "message",
  day: "2027-01-05",
  company: "Quillon",
  role: null,
  place: null,
  job: null,
  sender: null,
  keys: [],
  ...more,
})

const word = (
  says: Word["says"],
  entries: Word["entries"],
  at: string
): Word => ({ id: `w-${at}`, at: `2027-02-0${at}T09:00:00Z`, says, entries })

describe("how often the rules are wrong", () => {
  const asked = inboxesOf("asked")

  it("is never, on each shape #4720 names", () => {
    const wrong = asked
      .filter(({ name }) => !name.startsWith("hard: "))
      .flatMap((inbox) => {
        const { strangers, merged, unknown, unplaced } = countOf(
          [inbox],
          entryOf
        )
        const [said, open] = unknown.split(" of ")
        return strangers.startsWith("0 ") &&
          merged.startsWith("0 ") &&
          said === open &&
          unplaced === 0
          ? []
          : [inbox.name]
      })
    expect(wrong).toEqual([])
  })

  it("joins one interview kept under two spellings by the names alone", () => {
    const items = asked.find(
      ({ name }) => name === "one interview, two spellings, never confirmed"
    )?.items
    const [employer, ...others] = graphOf((items ?? []).map(keptOf))
    expect(others).toEqual([])
    expect(employer?.applications.map((a) => a.length)).toEqual([3])
  })

  it("is counted on the sets written blind, by all the evidence and by what is kept now", () => {
    expect(
      Object.fromEntries(
        SETS.map((set) => {
          const inboxes = inboxesOf(set)
          return [
            set,
            { all: countOf(inboxes, entryOf), kept: countOf(inboxes, keptOf) },
          ]
        })
      )
    ).toMatchInlineSnapshot(`
      {
        "asked": {
          "all": {
            "merged": "2 of 47",
            "strangers": "2 of 74",
            "unknown": "3 of 3",
            "unplaced": 0,
          },
          "kept": {
            "merged": "2 of 47",
            "strangers": "13 of 74",
            "unknown": "3 of 3",
            "unplaced": 1,
          },
        },
        "blind-1": {
          "all": {
            "merged": "0 of 491",
            "strangers": "13 of 151",
            "unknown": "4 of 5",
            "unplaced": 0,
          },
          "kept": {
            "merged": "2 of 491",
            "strangers": "49 of 151",
            "unknown": "4 of 5",
            "unplaced": 9,
          },
        },
        "blind-2": {
          "all": {
            "merged": "0 of 476",
            "strangers": "43 of 159",
            "unknown": "4 of 4",
            "unplaced": 4,
          },
          "kept": {
            "merged": "0 of 476",
            "strangers": "72 of 159",
            "unknown": "4 of 4",
            "unplaced": 9,
          },
        },
      }
    `)
  })
})

describe("JG1", () => {
  it("has every entry once, and is the same in any order", () => {
    for (const { items } of ALL) {
      const entries = items.map(entryOf)
      const graph = graphOf(entries)
      expect(
        placedIn(graph)
          .map((p) => p.id)
          .sort()
      ).toEqual(items.map((i) => i.id).sort())
      for (const seed of [1, 2, 3, 4, 5])
        expect(graphOf(shuffledBySeed(entries, seed))).toEqual(graph)
    }
  })

  it("holds over random graphs, with several words at once", () => {
    for (let seed = 1; seed <= 1500; seed += 1) {
      const { entries, words } = randomGraph(seed)
      const graph = graphOf(entries, words)
      const placed = placedIn(graph)
      expect(placed.map((p) => p.id).sort()).toEqual(
        entries.map((e) => e.id).sort()
      )
      expect(
        graphOf(
          shuffledBySeed(entries, seed + 1),
          shuffledBySeed(words, seed + 2)
        ),
        `seed ${String(seed)}`
      ).toEqual(graph)

      const at = wherein(graph)
      for (const { says, entries: pair } of newestOf(words)) {
        const [a, b] = pair.map((id) => at.get(id))
        if (says === "apart" && !a?.startsWith("of ")) expect(a).not.toBe(b)
        if (says === "same" && words.every((w) => w.says === "same"))
          expect(a, `seed ${String(seed)}`).toBe(b)
      }
      for (const application of graph.flatMap((e) => e.applications))
        for (const { id, placement } of application) {
          if (placement.is !== "likely") continue
          const has = (one: string): ReadonlyArray<string> =>
            (entries.find((e) => e.id === one)?.keys ?? [])
              .filter((k) => placement.by.includes(k.is))
              .map((k) => `${k.is} ${k.key}`)
          const theirs = new Set(
            application.flatMap((p) => (p.id === id ? [] : has(p.id)))
          )
          const reasons = new Set(
            has(id)
              .filter((k) => theirs.has(k))
              .map((k) => k.split(" ")[0])
          )
          const given = placement.by.filter(
            (why) => KeySchema.safeParse(why).success
          )
          expect(
            given.filter((why) => !reasons.has(why)),
            `seed ${String(seed)}`
          ).toEqual([])
        }
      for (const { id, placement } of placed) {
        if (placement.is === "likely") expect(placement.by).not.toEqual([])
        const entry = entries.find((e) => e.id === id)
        if (entry?.kind === "application" || entry?.job != null)
          expect(placement.is, `seed ${String(seed)}`).not.toBe("unknown")
      }
    }
  })

  const MANY = 200
  const shapes: Readonly<
    Record<string, readonly [number, (i: number) => Partial<Entry>]>
  > = {
    "of many companies": [
      20 * MANY,
      (i): Partial<Entry> => ({ company: `Company ${String(i % 100)}` }),
    ],
    "of one company, naming no job": [
      6 * MANY ** 2,
      (): Partial<Entry> => ({}),
    ],
    "on one thread": [
      6 * MANY ** 2,
      (): Partial<Entry> => ({ keys: [{ is: "thread", key: "t" }] }),
    ],
    "of two places": [
      6 * MANY ** 2,
      (i): Partial<Entry> => ({ place: i % 2 === 0 ? "York" : "Leeds" }),
    ],
    "over a long silence": [
      6 * MANY ** 2,
      (i): Partial<Entry> => ({
        day: i % 2 === 0 ? "2027-01-05" : "2027-12-05",
      }),
    ],
    "through one agency": [
      6 * MANY ** 2,
      (i): Partial<Entry> => ({
        company: `Company ${String(i)}`,
        sender: { site: "s", isLikeName: false },
      }),
    ],
  }

  /**
   * Two of the steps `graphOf` takes, those that grew out of hand: each look at
   * an email's keys, and each thing it puts in order, which is how it reads an
   * application.
   */
  function stepsOver(entries: ReadonlyArray<Entry>): number {
    let steps = 0
    const sort = Array.prototype.sort
    const some = Array.prototype.some
    const sorts = vi
      .spyOn(Array.prototype, "sort")
      .mockImplementation(function (this: Array<unknown>, by): Array<unknown> {
        steps += this.length
        sort.call(this, by)
        return this
      })
    const looks = entries.map(({ keys }) =>
      vi.spyOn(keys, "some").mockImplementation(function (
        this: Array<unknown>,
        is
      ) {
        steps += 1
        return some.call(this, is)
      })
    )
    try {
      graphOf(entries)
    } finally {
      for (const spy of [sorts, ...looks]) spy.mockRestore()
    }
    return steps
  }

  it.each(Object.entries(shapes))(
    "does no needless work over hundreds of entries %s",
    (_, [most, more]) => {
      const entries = Array.from({ length: MANY }, (_id, i) =>
        entry(`e${String(i)}`, { keys: [], ...more(i) })
      )
      const steps = stepsOver(entries)
      expect(steps).toBeGreaterThan(0)
      expect(steps).toBeLessThanOrEqual(most)
    }
  )

  it("has my newest word on any two entries stand", () => {
    for (const { items } of ALL) {
      const entries = items.map(entryOf)
      for (const [a, b] of pairs(items)) {
        const pair = [a.id, b.id] as const
        const same = word("same", pair, "1")
        const apart = word("apart", [b.id, a.id], "2")
        const after = shownIn(graphOf(entries, [apart, same]))
        const isApart =
          after.get(a.id) === undefined || after.get(a.id) !== after.get(b.id)
        expect(isApart).toBe(true)

        const graph = graphOf(entries, [
          word("apart", [b.id, a.id], "1"),
          word("same", pair, "2"),
        ])
        const again = wherein(graph)
        expect(again.get(a.id)).toBe(again.get(b.id))
      }
    }
  })

  it("splits one off and leaves the rest together", () => {
    const items =
      ALL.find(({ name }) => name === "a moved, then cancelled interview")
        ?.items ?? []
    const [one, ...rest] = items.map((i) => i.id)
    const words = rest.map((id) => word("apart", [one ?? "", id], "1"))
    const [employer] = graphOf(items.map(entryOf), words)
    expect(employer?.applications.map((a) => a.map((p) => p.id))).toEqual([
      [one],
      rest,
    ])
  })
})

describe("what the record already says", () => {
  it("stands: an email kept under an application is known to be of it", () => {
    const [employer] = graphOf([
      entry("a", { kind: "application", role: "Buyer", job: "q|buyer|york" }),
      entry("b", { kind: "application", role: "Baker", job: "q|baker|york" }),
      entry("c", { job: "q|baker|york" }),
      entry("d", {}),
    ])
    expect(employer?.applications).toEqual([
      [{ id: "a", placement: { is: "alone" } }],
      [
        { id: "b", placement: { is: "known" } },
        { id: "c", placement: { is: "known" } },
      ],
    ])
    expect(employer?.unplaced).toEqual([
      { id: "d", placement: { is: "unknown", among: ["a", "b"] } },
    ])
  })

  it("isn't claimed for a guess beside it", () => {
    const [employer] = graphOf(
      [
        entry("h1", { kind: "application", role: "Buyer", job: "j" }),
        entry("h2", { job: "j" }),
        entry("m1", { day: "2027-01-04" }),
        entry("m2", {}),
      ],
      [word("same", ["m1", "m2"], "1")]
    )
    const likely = { is: "likely", by: ["name", "only", "said"] }
    expect(employer?.applications.flat().map((p) => p.placement)).toEqual([
      likely,
      { is: "known" },
      { is: "known" },
      likely,
    ])
  })

  it("gives no thread as a reason where no two share one", () => {
    const [employer] = graphOf(
      ["a", "b", "c"].map((id) =>
        entry(id, { keys: [{ is: "thread", key: id }] })
      )
    )
    expect(employer?.applications.flat().map((p) => p.placement)).toEqual(
      ["a", "b", "c"].map(() => ({ is: "likely", by: ["name"] }))
    )
  })

  it("says why, for what is only likely", () => {
    const keys = [{ is: "meeting", key: "m" }] as const
    const [employer] = graphOf([
      entry("a", { role: "Buyer", keys }),
      entry("b", { company: "Q Group", keys }),
      entry("c", { company: "Quillon.io" }),
    ])
    expect(employer?.applications.flat().map((p) => p.placement)).toEqual([
      { is: "likely", by: ["meeting", "name"] },
      { is: "likely", by: ["meeting"] },
      { is: "likely", by: ["name", "only"] },
    ])
  })
})

describe("what is no guess", () => {
  const [m, t] = [
    { is: "meeting", key: "m" },
    { is: "thread", key: "t" },
  ] as const
  const apart = (...entries: Word["entries"]): Word =>
    word("apart", entries, "1")
  const groups = (
    entries: ReadonlyArray<Entry>,
    words: ReadonlyArray<Word> = []
  ): ReadonlyArray<ReadonlyArray<string>> =>
    graphOf(entries, words).flatMap((e) =>
      e.applications.map((a) => a.map((p) => p.id))
    )

  it("keeps an application the record has, though it could be one of two", () => {
    const at = (id: string, place: string | null): Entry =>
      entry(id, { kind: "application", role: "Buyer", place })
    expect(groups([at("a", "York"), at("b", "Leeds"), at("c", null)])).toEqual([
      ["a"],
      ["b"],
      ["c"],
    ])
  })

  it("keeps one thread together when I split it from an application", () => {
    expect(
      groups(
        [
          entry("h", { role: "Buyer" }),
          entry("m1", {}),
          entry("n1", { keys: [t] }),
          entry("n2", { keys: [t] }),
        ],
        [apart("m1", "n1"), apart("m1", "n2")]
      )
    ).toEqual([
      ["h", "m1"],
      ["n1", "n2"],
    ])
  })

  it("offers none I ruled out, whichever came first", () => {
    expect(
      groups(
        [
          entry("h1", { role: "Buyer", keys: [m] }),
          entry("h2", { role: "Baker" }),
          entry("m1", { day: "2027-01-06" }),
          entry("m2", { day: "2027-01-07", keys: [m] }),
        ],
        [apart("m1", "m2")]
      )
    ).toEqual([
      ["h1", "m2"],
      ["h2", "m1"],
    ])
  })

  it("keeps apart two I split on one thread, each with its own", () => {
    expect(
      groups(
        [
          entry("h1", { role: "Buyer", keys: [m] }),
          entry("h2", { role: "Baker", keys: [{ is: "meeting", key: "n" }] }),
          entry("m1", { keys: [m, t] }),
          entry("m2", { keys: [{ is: "meeting", key: "n" }, t] }),
        ],
        [apart("m1", "m2")]
      )
    ).toEqual([
      ["h1", "m1"],
      ["h2", "m2"],
    ])
  })

  it("joins nothing over a long silence, whichever was ruled out first", () => {
    const n = { is: "meeting", key: "n" } as const
    expect(
      groups(
        [
          entry("h1", { role: "Buyer", keys: [m], day: "2027-01-01" }),
          entry("h2", { role: "Baker", keys: [n], day: "2027-01-01" }),
          entry("b", { day: "2027-01-02" }),
          entry("a1", { keys: [m] }),
          entry("a2", { keys: [n] }),
          entry("c", { day: "2027-11-01" }),
        ],
        [apart("b", "a1"), apart("b", "a2")]
      )
    ).toEqual([["h1", "a1"], ["h2", "a2"], ["b"], ["c"]])
  })

  it("brings in an earlier one by an email that found its place", () => {
    expect(
      groups([
        entry("h", { role: "Buyer", day: "2027-07-20" }),
        entry("m1", { day: "2027-06-30" }),
        entry("m2", { day: "2027-07-10" }),
      ])
    ).toEqual([["m1", "m2", "h"]])
  })

  it("splits one thread by the places its emails say", () => {
    expect(
      groups([
        entry("h1", { role: "Buyer", place: "York" }),
        entry("h2", { role: "Buyer", place: "Leeds" }),
        entry("m1", { place: "York, UK", keys: [t] }),
        entry("m2", { place: "Leeds", keys: [t] }),
      ])
    ).toEqual([
      ["h1", "m1"],
      ["h2", "m2"],
    ])
  })

  it("bridges no two places by one that says none, though it came first", () => {
    const [employer] = graphOf([
      entry("a", { role: "Buyer", day: "2027-01-01" }),
      entry("b", { role: "Buyer", place: "York" }),
      entry("c", { role: "Buyer", place: "Leeds" }),
    ])
    expect(employer?.unplaced).toEqual([
      { id: "a", placement: { is: "unknown", among: ["b", "c"] } },
    ])
  })

  it("offers an application that names no job beside those that do", () => {
    const [employer] = graphOf([
      entry("a", { role: "Buyer" }),
      entry("b", { role: "Baker" }),
      entry("c", { kind: "application", day: "2027-01-09" }),
      entry("d", {}),
    ])
    expect(employer?.unplaced).toEqual([
      { id: "d", placement: { is: "unknown", among: ["a", "b", "c"] } },
    ])
  })

  it("goes by the thread before the day, whether or not it names the job", () => {
    const sent = (id: string, day: string, more: Partial<Entry>): Entry =>
      entry(id, { kind: "application", role: "Buyer", day, ...more })
    for (const role of ["Buyer", null])
      expect(
        groups([
          sent("a", "2027-01-01", { keys: [t] }),
          sent("b", "2027-03-01", {}),
          entry("m1", { role, day: "2027-03-05", keys: [t] }),
        ])
      ).toEqual([["a", "m1"], ["b"]])
  })

  it.each([["2027-01-26", [["a", "b"]]]])(
    "measures two sendings by their days, whichever says a place (%s)",
    (day, is) => {
      expect(
        groups([
          entry("a", { kind: "application", role: "Buyer", day: "2027-01-01" }),
          entry("b", {
            kind: "application",
            role: "Buyer",
            place: "York",
            day,
          }),
        ])
      ).toEqual(is)
    }
  )

  it("joins nothing over a long silence by the name alone", () => {
    expect(
      groups([
        entry("a", { day: "2027-01-01" }),
        entry("b", { day: "2027-06-01" }),
      ])
    ).toEqual([["a"], ["b"]])
  })

  it("takes an email for the last sent before it, not one sent soon after", () => {
    const sent = (id: string, day: string): Entry =>
      entry(id, { kind: "application", role: "Buyer", place: "York", day })
    expect(
      groups([
        sent("a", "2027-01-01"),
        entry("m1", { role: "Buyer", day: "2027-02-05" }),
        sent("b", "2027-02-10"),
      ])
    ).toEqual([["a", "m1"], ["b"]])
  })

  it("knows an agency's own emails by their thread, never by its name", () => {
    const from = (id: string, company: string, more: Partial<Entry>): Entry =>
      entry(id, {
        company,
        sender: { site: "s", isLikeName: company === "Brindle" },
        ...more,
      })
    expect(
      groups([
        from("a", "Brindle", { keys: [t] }),
        from("b", "Ostrel", {}),
        from("c", "Veldt", {}),
        from("d", "Brindle", { keys: [t], sender: null }),
        from("e", "Brindle", {}),
      ])
    ).toEqual([["a", "d"], ["b"], ["c"], ["e"]])
  })

  it("tells my words on two pairs apart, whatever their ids hold", () => {
    expect(
      groups(
        [
          entry("a b", {}),
          entry("c", { company: "Bolt" }),
          entry("a", { company: "Tarn" }),
          entry("b c", { company: "Veldt" }),
        ],
        [word("same", ["a b", "c"], "1"), word("apart", ["a", "b c"], "2")]
      )
    ).toContainEqual(["a b", "c"])
  })

  // Apart always holds, and of the two that say same, the one I said last.
  it.each([
    [
      ["a-b", "b-c", "a|c"],
      [["a"], ["b", "c"]],
    ],
    [
      ["b-c", "a-b", "a|c"],
      [["a", "b"], ["c"]],
    ],
    [
      ["a-b", "a|c", "b-c"],
      [["a"], ["b", "c"]],
    ],
    [
      ["b-c", "a|c", "a-b"],
      [["a", "b"], ["c"]],
    ],
    [
      ["a|c", "a-b", "b-c"],
      [["a"], ["b", "c"]],
    ],
    [
      ["a|c", "b-c", "a-b"],
      [["a", "b"], ["c"]],
    ],
  ])(
    "gives one answer to words that contradict: %j, oldest first",
    (said, want) => {
      const words = said.map(([a = "", how, b = ""], i) =>
        word(how === "|" ? "apart" : "same", [a, b], String(i + 1))
      )
      const entries = ["a", "b", "c"].map((id) => entry(id, { company: id }))
      for (const order of [words, [...words].reverse()])
        expect(groups(entries, order)).toEqual(want)
    }
  )

  it("keeps apart two I split though everything else ties them", () => {
    const shared: Partial<Entry> = {
      role: "Data Analyst",
      sender: { site: "s", isLikeName: true },
      keys: KeySchema.options.map((is) => ({ is, key: "one" })),
    }
    const entries = ["a", "b"].map((id) => entry(id, shared))
    expect(groups(entries)).toEqual([["a", "b"]])
    expect(groups(entries, [word("apart", ["a", "b"], "1")])).toEqual([
      ["a"],
      ["b"],
    ])
  })

  it("counts a word said again by when I said it last", () => {
    expect(
      groups(
        ["a", "b", "c"].map((id) => entry(id, { company: id })),
        [
          word("same", ["a", "b"], "1"),
          word("same", ["b", "c"], "2"),
          word("apart", ["a", "c"], "3"),
          word("same", ["b", "a"], "4"),
        ]
      )
    ).toEqual([["a", "b"], ["c"]])
  })

  it("keeps two places apart where none names a job", () => {
    expect(
      groups([entry("a", { place: "York" }), entry("b", { place: "Leeds" })])
    ).toEqual([["a"], ["b"]])
  })

  it("goes by a thread from the company's own address, whatever it signs", () => {
    const sender = { site: "s", isLikeName: true }
    expect(
      groups([
        entry("h1", { role: "Buyer", sender, keys: [t] }),
        entry("h2", { role: "Baker", sender }),
        entry("m1", {
          company: "QW Labs",
          sender: { site: "s", isLikeName: false },
          keys: [t],
        }),
      ])
    ).toEqual([["h1", "m1"], ["h2"]])
  })

  it("never joins two jobs by a thread", () => {
    expect(
      groups([
        entry("a", { role: "Buyer", keys: [t] }),
        entry("b", { role: "Baker", place: "York" }),
        entry("c", { role: "Baker", place: "Leeds" }),
        entry("d", { role: "Baker", keys: [t] }),
      ])
    ).toEqual([["a"], ["b"], ["c"]])
  })

  it.each([["Buyer"], [null]])(
    "takes one sent again long after for another (%s)",
    (role) => {
      const sent = (id: string, day: string): Entry =>
        entry(id, { kind: "application", role, day })
      expect(
        groups([sent("a", "2027-01-01"), sent("b", "2027-04-01")])
      ).toEqual([["a"], ["b"]])
    }
  )
})

describe("company names", () => {
  const isOne = (a: string, b: string): boolean =>
    isSameName(nameForms(a), nameForms(b))

  it.each([
    ["Pinewell.ai", "PINE-WELL"],
    ["Pinewell.ai, Inc.", "Pinewell Recruiting Team"],
    ["Pinewell.ai GmbH", "Pinewell"],
    ["(Pinewell)", "(Pinewell)"],
    ["Pinewell Inc - Careers", "Pinewell"],
    ["Pinewell.ai | Hiring", "Pinewell"],
    ["Café Sorrél", "The Cafe Sorrel Co."],
    ["Pim & Larkin", "Pim and Larkin LLC"],
  ])("%s and %s are one", (a, b) => {
    expect(isOne(a, b)).toBe(true)
  })

  it.each([
    ["Northgate Health", "Northgate Robotics"],
    ["Northgate", "Northgate Health"],
    ["The Company", "The Team"],
    ["-", "!"],
  ])("%s and %s are not, by the names alone", (a, b) => {
    expect(isOne(a, b)).toBe(false)
  })
})
