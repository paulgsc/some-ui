import { addDays } from "@some-ui/core-utils"

import {
  isSameName,
  type NameForms,
  nameForms,
  startsAlike,
  wordsOf,
} from "./company-name"

/**
 * Which emails and applications are one company's, and one application's
 * (JC19, #4720, C3177): a view worked out from what is kept, never a record of
 * its own.
 *
 * It decides what is shown together and nothing else. What may be trashed is
 * `./trash`'s, which never reads this. It takes no outcome, so its caller
 * leaves out what only tells of a rejection or a view, and no join can hint
 * at one (C1896).
 *
 * JG1 (promise, Change-Kind: story):
 * - Claim: every entry is in the graph exactly once; the graph is the same
 *   whatever order the entries and my words came in; and the newest of my
 *   words on two entries stands: no rule puts together two I said are apart,
 *   and two I said are the same go together, in one application or as
 *   one of several, but where a newer such word, or two I said are apart,
 *   stands in the way. An application in the record is never unplaced. A key
 *   is given as a reason only where another entry of its application has it
 *   too. Over
 *   the shapes below, what it sorts and its looks at keys stay within the
 *   bounds the test pins.
 * - Family: each inbox of the three sets in `__tests__/fixtures/graph`,
 *   shuffled; every pair in it said to be the same or apart, and then the
 *   other way; and random graphs of up to nine entries over few names, jobs,
 *   places, days, senders, keys and fingerprints, with up to four words,
 *   entries and words shuffled. For the work: 200 entries of many
 *   companies, or through one agency; or all of one company, naming no job, on
 *   one thread, of two places, or over a long silence.
 * - Tolerance: one job sent twice under one fingerprint is one application, as
 *   the record has it. A likely join may be wrong. How often is counted over those
 *   sets, both ways, and pinned in the same test.
 * - Proof: `__tests__/graph.test.ts`.
 */

/** Policy (C771): an application sent again this many days on is another. */
const SENT_AGAIN_DAYS = 30
/** Policy (C771): how long after the last of an application more may be of it. */
const QUIET_DAYS = 120
/** Policy (C771): how long before its confirmation an email may be of an application. */
const EARLY_DAYS = 14
/** One address that this many names unlike its own write from is an agency's. */
const AGENCY_NAMES = 2

/** What two entries may share that is enough alone, the surest first. */
const KEYS = ["meeting", "posting", "thread", "link"] as const
type KeyKind = (typeof KEYS)[number]

export type Sender = {
  /** What tells one site from another; any stable text. */
  readonly site: string
  /** Whether the site's own name reads like the company the email names. */
  readonly isLikeName: boolean
}

export type Entry = {
  readonly id: string
  /** An application in the record, or an email that asks something. */
  readonly kind: "application" | "message"
  readonly day: string
  readonly company: string
  /** The job it names, and its place; null when it names none. */
  readonly role: string | null
  readonly place: string | null
  /** The fingerprint the record holds it under, or null with none. */
  readonly job: string | null
  /** Null when not known, or a hiring system's, a board's or free mail's. */
  readonly sender: Sender | null
  readonly keys: ReadonlyArray<{ readonly is: KeyKind; readonly key: string }>
}

/** What I said of two entries, by their ids; the newest of a pair stands. */
export type Word = {
  readonly id: string
  readonly at: string
  readonly says: "same" | "apart"
  readonly entries: readonly [string, string]
}

/** Why an entry is where it is. */
export type Evidence =
  | KeyKind
  | "said"
  /** The record keeps both under one fingerprint. */
  | "record"
  | "address"
  | "name"
  /** One company's by what others tie to both. */
  | "company"
  | "role"
  /** The only application there. */
  | "only"

type Placement =
  /** The record, or my word, has it in this application, not a rule. */
  | { readonly is: "known" }
  | { readonly is: "likely"; readonly by: ReadonlyArray<Evidence> }
  /** Of one of these, by an entry of each. */
  | { readonly is: "unknown"; readonly among: ReadonlyArray<string> }
  /** Its own application: nothing else is of it. */
  | { readonly is: "alone" }

export type Placed = { readonly id: string; readonly placement: Placement }

export type Employer = {
  /** Each application's entries, oldest first. */
  readonly applications: ReadonlyArray<ReadonlyArray<Placed>>
  /** Its entries that could be of more than one. */
  readonly unplaced: ReadonlyArray<Placed>
}

/** Things joined as they are found to be one. */
class Joined {
  private readonly held: Map<string, ReadonlyArray<string>>
  constructor(ids: ReadonlyArray<string>) {
    this.held = new Map(ids.map((id) => [id, [id]]))
  }
  with(id: string): ReadonlyArray<string> {
    return this.held.get(id) ?? [id]
  }
  isOne(a: string, b: string): boolean {
    return this.with(a).includes(b)
  }
  join(a: string, b: string): void {
    if (this.isOne(a, b)) return
    const all = [...this.with(a), ...this.with(b)]
    for (const id of all) this.held.set(id, all)
  }
  /** In the order of each one's first. */
  groups(): ReadonlyArray<ReadonlyArray<string>> {
    return [...new Set(this.held.values())]
  }
}

function pairs<T>(all: ReadonlyArray<T>): ReadonlyArray<readonly [T, T]> {
  return all.flatMap((a, i) => all.slice(i + 1).map((b) => [a, b] as const))
}

/**
 * The pairs of `entries` that share any of what `sharesOf` says of each, in
 * `pairs`' order, without comparing those that share nothing.
 */
function pairsSharing(
  entries: ReadonlyArray<Entry>,
  sharesOf: (e: Entry) => ReadonlyArray<string>
): ReadonlyArray<readonly [Entry, Entry]> {
  const holders = new Map<string, Array<number>>()
  for (const [i, e] of entries.entries())
    for (const share of new Set(sharesOf(e))) {
      const held = holders.get(share)
      if (held === undefined) holders.set(share, [i])
      else held.push(i)
    }
  const found = new Map<number, readonly [Entry, Entry]>()
  for (const held of holders.values())
    for (const [i, j] of pairs(held)) {
      const [a, b] = [entries[i], entries[j]]
      if (a !== undefined && b !== undefined)
        found.set(i * entries.length + j, [a, b])
    }
  return [...found].sort(([x], [y]) => x - y).map(([, pair]) => pair)
}

const byText = (a: string, b: string): number => (a === b ? 0 : a < b ? -1 : 1)

const LEVELS: Readonly<Partial<Record<string, string>>> = {
  sr: "senior",
  jr: "junior",
}
const roleKey = (role: string): string =>
  wordsOf(role)
    .map((word) => LEVELS[word] ?? word)
    .join(" ")

/** Whether two name one job at one company, as the graph reads names. */
export const isSameJob = (
  a: { readonly company: string; readonly role: string },
  b: { readonly company: string; readonly role: string }
): boolean =>
  roleKey(a.role) === roleKey(b.role) &&
  isSameName(nameForms(a.company), nameForms(b.company))

/** `Remote, US` is `Remote`, and `New York, NY` is `New York`. */
const placeKey = (place: string): string => {
  const [first = ""] = place.split(",")
  const words = wordsOf(first)
  return words[0] === "remote" ? "remote" : words.join(" ")
}

/** Entries that are one application for certain, or found to be. */
type Cluster = {
  readonly entries: ReadonlyArray<Entry>
  readonly roles: ReadonlySet<string>
  readonly places: ReadonlySet<string>
  readonly first: string
  readonly last: string
  /** The day it was first sent, or null when the record has no sending of it. */
  readonly sent: string | null
}

const oldestFirst = (a: Entry, b: Entry): number =>
  byText(a.day, b.day) || byText(a.id, b.id)

function clusterOf(of: ReadonlyArray<Entry>): Cluster {
  const entries = [...of].sort(oldestFirst)
  return {
    entries,
    roles: new Set(entries.flatMap((e) => e.role ?? [])),
    places: new Set(entries.flatMap((e) => e.place ?? [])),
    first: entries.at(0)?.day ?? "",
    last: entries.at(-1)?.day ?? "",
    sent: entries.find((e) => e.kind === "application")?.day ?? null,
  }
}

const overlaps = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  [...a].some((x) => b.has(x))

const isWithin = (days: number, a: string, b: string): boolean =>
  a <= addDays(b, days) && b <= addDays(a, days)

/** Whether both were sent, too many days apart to be one sending. */
const isSentAgain = (a: Cluster, b: Cluster): boolean =>
  a.sent !== null &&
  b.sent !== null &&
  !isWithin(SENT_AGAIN_DAYS, a.sent, b.sent)

const namesAnother = (a: Cluster, b: Cluster): boolean =>
  a.roles.size > 0 && b.roles.size > 0 && !overlaps(a.roles, b.roles)

const isElsewhere = (a: Cluster, b: Cluster): boolean =>
  a.places.size > 0 && b.places.size > 0 && !overlaps(a.places, b.places)

/** Whether nothing the two say of themselves makes them two applications. */
const canBeOne = (a: Cluster, b: Cluster): boolean =>
  !namesAnother(a, b) && !isElsewhere(a, b) && !isSentAgain(a, b)

/** Whether `unit` is near enough in days to be of the application `held`. */
const isNear = (held: Cluster, unit: Cluster): boolean =>
  (held.sent !== null && unit.sent !== null) ||
  (unit.first <= addDays(held.last, QUIET_DAYS) &&
    held.first <= addDays(unit.last, EARLY_DAYS))

/** Whether the record has it as an application, so it is always shown as one. */
const isRecorded = ({ entries }: Cluster): boolean =>
  entries.some((e) => e.kind === "application" || e.job !== null)

/** The sites several unlike names write from, and the names that are the agency's own. */
function agenciesIn(
  entries: ReadonlyArray<Entry>,
  formsOf: (e: Entry) => NameForms
): { readonly sites: ReadonlySet<string>; readonly names: NameForms } {
  const sites = new Set<string>()
  const names = new Set<string>()
  for (const site of new Set(entries.flatMap((e) => e.sender?.site ?? []))) {
    const from = entries.filter((e) => e.sender?.site === site)
    const one = new Joined(from.map((e) => e.id))
    for (const [a, b] of pairs(from)) {
      const [x, y] = [formsOf(a), formsOf(b)]
      if (isSameName(x, y) || startsAlike(x, y)) one.join(a.id, b.id)
    }
    const known = from.filter((e) => e.sender?.isLikeName === true)
    const others = one
      .groups()
      .filter((ids) => !known.some((e) => ids.includes(e.id)))
    if (others.length < AGENCY_NAMES) continue
    sites.add(site)
    for (const e of known) for (const form of formsOf(e)) names.add(form)
  }
  return { sites, names }
}

/** The newest of my words on each pair, newest first, so what I said last is what takes effect. */
function standingWords(words: ReadonlyArray<Word>): ReadonlyArray<Word> {
  const standing = new Map<string, Word>()
  const inOrder = [...words].sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at) || byText(b.id, a.id)
  )
  for (const word of inOrder) {
    const pair = JSON.stringify([...word.entries].sort(byText))
    if (!standing.has(pair)) standing.set(pair, word)
  }
  return [...standing.values()]
}

/** Every company, its applications and what could be of more than one, oldest first. */
export function graphOf(
  given: ReadonlyArray<Entry>,
  said: ReadonlyArray<Word> = []
): ReadonlyArray<Employer> {
  // Each job and place by its key, read once: nothing here says their words.
  const entries = given
    .map((e) => ({
      ...e,
      role: e.role === null ? null : roleKey(e.role),
      place: e.place === null ? null : placeKey(e.place),
    }))
    .sort(oldestFirst)
  const ids = entries.map((e) => e.id)
  const byId = new Map(entries.map((e) => [e.id, e]))
  const forms = new Map(entries.map((e) => [e.id, nameForms(e.company)]))
  const formsOf = (e: Entry): NameForms => forms.get(e.id) ?? new Set()

  /** Each group read once: what joins one makes another list of it. */
  const read = new WeakMap<ReadonlyArray<string>, Cluster>()
  const readOf = (group: ReadonlyArray<string>): Cluster => {
    const known = read.get(group)
    if (known !== undefined) return known
    const cluster = clusterOf(group.flatMap((id) => byId.get(id) ?? []))
    read.set(group, cluster)
    return cluster
  }
  const idsOf = (c: Cluster): ReadonlyArray<string> =>
    c.entries.map((e) => e.id)
  const oldestOf = (group: ReadonlyArray<string>): ReadonlyArray<string> =>
    idsOf(readOf(group))

  const words = standingWords(said).filter((w) =>
    w.entries.every((id) => byId.has(id))
  )
  const apart = words.filter((w) => w.says === "apart")
  const mayJoin = (
    a: ReadonlyArray<string>,
    b: ReadonlyArray<string>
  ): boolean =>
    !apart.some(
      ({ entries: [x, y] }) =>
        (a.includes(x) && b.includes(y)) || (a.includes(y) && b.includes(x))
    )

  const applications = new Joined(ids)
  const why = new Map(ids.map((id) => [id, new Set<Evidence>()]))
  /** Joins two applications unless I said they are apart; whether they are one now. */
  const join = (a: string, b: string, by: ReadonlyArray<Evidence>): boolean => {
    if (!applications.isOne(a, b)) {
      if (!mayJoin(applications.with(a), applications.with(b))) return false
      applications.join(a, b)
    }
    for (const id of [a, b]) for (const e of by) why.get(id)?.add(e)
    return true
  }

  // What needs no rule: my word, then the record's own fingerprint.
  for (const { says, entries: pair } of words) {
    if (says === "same") join(...pair, ["said"])
  }
  for (const [a, b] of pairsSharing(entries, (e) =>
    e.job === null ? [] : [e.job]
  ))
    join(a.id, b.id, ["record"])

  const agencies = agenciesIn(entries, formsOf)
  const isAgencyOwn = (e: Entry): boolean =>
    isSameName(formsOf(e), agencies.names)
  const hasOneRole = (a: Entry, b: Entry): boolean =>
    a.role !== null && a.role === b.role
  const isOneSite = (a: Entry, b: Entry): boolean =>
    a.sender !== null && a.sender.site === b.sender?.site
  /** What makes two entries one company's, by who they name and who wrote. */
  const alike = (a: Entry, b: Entry): Evidence | null => {
    if (isSameName(formsOf(a), formsOf(b)))
      return isAgencyOwn(a) && !hasOneRole(a, b) ? null : "name"
    return isOneSite(a, b) && !agencies.sites.has(a.sender?.site ?? "")
      ? "address"
      : null
  }
  /**
   * The surest key two entries share: void between unlike names, but for one
   * meeting, or names that start alike and write from one address.
   */
  const shared = (a: Entry, b: Entry): KeyKind | null => {
    const is = KEYS.find((kind) =>
      a.keys.some(
        (k) =>
          k.is === kind && b.keys.some((l) => l.is === kind && l.key === k.key)
      )
    )
    if (is === undefined) return null
    return is === "meeting" ||
      alike(a, b) !== null ||
      isSameName(formsOf(a), formsOf(b)) ||
      (isOneSite(a, b) && startsAlike(formsOf(a), formsOf(b)))
      ? is
      : null
  }

  // What the record or my word holds together already; the rules join these.
  const certain = new Map(ids.map((id) => [id, applications.with(id)]))
  const employers = new Joined(ids)
  for (const [first = "", ...others] of applications.groups())
    for (const other of others) employers.join(first, other)
  for (const [a, b] of pairsSharing(entries, (e) => [
    ...[...formsOf(e)].map((form) => `name ${form}`),
    ...(e.sender === null ? [] : [`site ${e.sender.site}`]),
    ...e.keys.map(({ is, key }) => `${is} ${key}`),
  ])) {
    if (alike(a, b) !== null || shared(a, b) !== null)
      employers.join(a.id, b.id)
  }

  /** The application `id` is in, as it stands now. */
  const nowOf = (id: string): Cluster => readOf(applications.with(id))
  const evidenceOf = (a: Entry, b: Entry): ReadonlyArray<Evidence> =>
    [shared(a, b), alike(a, b)].filter((e) => e !== null)
  /** Joins `unit` to `home`, by `by` and what each entry shares there: `by` says why the unit's are there. */
  const settle = (
    home: Cluster,
    unit: Cluster,
    by: ReadonlyArray<Evidence>
  ): void => {
    for (const x of home.entries)
      for (const y of unit.entries) {
        if (!join(x.id, y.id, evidenceOf(x, y))) continue
        for (const e of by) why.get(y.id)?.add(e)
      }
  }

  const unknown = new Map<string, ReadonlyArray<string>>()
  /** Puts together what is one application, of the entries `own` of one company. */
  const placeWithin = (own: ReadonlyArray<string>): void => {
    const units = [...new Set(own.map((id) => certain.get(id)))].map((group) =>
      nowOf(group?.[0] ?? "")
    )
    /** One entry of each application found so far. */
    const homes: Array<string> = []
    const openTo = (unit: Cluster): ReadonlyArray<Cluster> =>
      homes
        .map(nowOf)
        .filter((h) => mayJoin(idsOf(h), idsOf(unit)) && canBeOne(h, unit))
    /** Of `open`, those that share the surest key anything there shares with `unit`. */
    const sharing = (
      open: ReadonlyArray<Cluster>,
      unit: Cluster
    ): ReadonlyArray<Cluster> | undefined =>
      KEYS.map((kind) =>
        open.filter((h) =>
          h.entries.some((x) => unit.entries.some((y) => shared(x, y) === kind))
        )
      ).find((some) => some.length > 0)
    /** The applications `unit` can be of, and why: by a key, else by who sent it and when. */
    const fitsOf = (
      unit: Cluster,
      otherwise: Evidence
    ): {
      readonly fits: ReadonlyArray<Cluster>
      readonly by: ReadonlyArray<Evidence>
    } => {
      const open = openTo(unit)
      const keyed = sharing(open, unit)
      return keyed === undefined
        ? {
            fits: open.filter((h) => isNear(h, unit)),
            by: [otherwise],
          }
        : { fits: keyed, by: [] }
    }

    // Those that name a job: one job at one place, days near, is one application.
    // Those that say a place come first, so that none without bridges two.
    const loose: Array<Cluster> = []
    for (const unit of units
      .filter((u) => u.roles.size > 0)
      .sort(
        (a, b) => Number(a.places.size === 0) - Number(b.places.size === 0)
      )) {
      const { fits, by } = fitsOf(unit, "role")
      // Of one job sent twice, an email is of the last sent before it.
      const places = new Set(fits.map((h) => [...h.places].sort(byText).join()))
      const before = fits.filter((h) => h.first <= unit.first)
      const latest = [...(before.length > 0 ? before : fits)].sort((a, b) =>
        byText(b.first, a.first)
      )
      const [home, another] =
        places.size === 1 && unit.sent === null ? latest.slice(0, 1) : fits
      if (home === undefined) homes.push(unit.entries[0]?.id ?? "")
      else if (another === undefined) settle(home, unit, by)
      else loose.push(unit)
    }

    // The rest, those that share a key together: to the one application each can be of.
    const rest = [...units.filter((u) => u.roles.size === 0), ...loose].flatMap(
      (u) => u.entries
    )
    const bundled = new Joined(rest.map((e) => e.id))
    const bundleOf = (id: string): Cluster => readOf(bundled.with(id))
    for (const [a, b] of pairs(rest))
      if (applications.isOne(a.id, b.id)) bundled.join(a.id, b.id)
    for (const [a, b] of pairs(rest)) {
      if (
        !bundled.isOne(a.id, b.id) &&
        shared(a, b) !== null &&
        mayJoin(bundled.with(a.id), bundled.with(b.id)) &&
        canBeOne(bundleOf(a.id), bundleOf(b.id))
      )
        bundled.join(a.id, b.id)
    }
    const bundles = bundled.groups().map(([first = ""]) => bundleOf(first))
    for (const { entries: both } of bundles)
      for (const [a, b] of pairs(both))
        if (shared(a, b) !== null) join(a.id, b.id, evidenceOf(a, b))

    // The record's own applications first: what follows may be of them.
    for (const unit of bundles.filter(isRecorded)) {
      const { fits, by } = fitsOf(unit, "only")
      const [home, another] = fits
      if (home !== undefined && another === undefined) settle(home, unit, by)
      else homes.push(unit.entries[0]?.id ?? "")
    }
    // One that finds its place can open or close another's, so look until none does.
    let open = bundles.filter((unit) => !isRecorded(unit))
    for (let left = open.length + 1; open.length < left;) {
      left = open.length
      open = open.filter((unit) => {
        const { fits, by } = fitsOf(unit, "only")
        const [home, another] = fits
        if (home === undefined || another !== undefined) return true
        settle(home, unit, by)
        return false
      })
    }
    const lone: Array<string> = []
    for (const unit of open) {
      const { fits } = fitsOf(unit, "only")
      const among = fits.map((h) => h.entries[0]?.id ?? "")
      if (among.length === 0) lone.push(unit.entries[0]?.id ?? "")
      else for (const { id } of unit.entries) unknown.set(id, among)
    }

    // Where none names a job, what one company sends is one application.
    for (const [x, y] of pairs(lone)) {
      if (applications.isOne(x, y)) continue
      const [a, b] = [nowOf(x), nowOf(y)]
      if (
        canBeOne(a, b) &&
        a.first <= addDays(b.last, QUIET_DAYS) &&
        b.first <= addDays(a.last, QUIET_DAYS)
      )
        settle(a, b, [])
    }
  }
  for (const group of employers.groups()) placeWithin(oldestOf(group))

  /** Whether the record or my word alone has `id` beside what its application is known by. */
  const isKnown = (id: string): boolean => {
    const { entries: all } = nowOf(id)
    const head = all.find((e) => e.kind === "application") ?? all[0]
    const group = certain.get(id) ?? []
    return group.length > 1 && head !== undefined && group.includes(head.id)
  }
  const placementOf = (id: string): Placement => {
    const among = unknown.get(id)
    if (among !== undefined) return { is: "unknown", among }
    if (isKnown(id)) return { is: "known" }
    if (applications.with(id).length === 1) return { is: "alone" }
    const by = [...(why.get(id) ?? [])].sort(byText)
    return { is: "likely", by: by.length === 0 ? ["company"] : by }
  }
  const placedOf = (group: ReadonlyArray<string>): ReadonlyArray<Placed> =>
    oldestOf(group).map((id) => ({ id, placement: placementOf(id) }))
  return employers.groups().map((group) => {
    const own = oldestOf(group)
    const placed = own.filter((id) => !unknown.has(id))
    return {
      applications: [...new Set(placed.map((id) => applications.with(id)))].map(
        placedOf
      ),
      unplaced: placedOf(own.filter((id) => unknown.has(id))),
    }
  })
}
