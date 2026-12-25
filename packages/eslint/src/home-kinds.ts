// The home-owned kinds' table agrees with home's routes (HOME-STATE HS1,
// #4050), as a pure function. `scripts/check-home-kinds.ts` runs it over
// apps/www/src/lib/home-link/kinds.ts and the route snapshot
// (packages/contract-harness/routes.server.json).
//
// What it holds: every write route home serves is one kind's or named in
// NOT_KINDS, never both and never two kinds'; every route the table names is
// one home serves; every read is a GET; every module named as a kind's
// reader exists; no log has a DELETE route (C2532: a record that can be
// deleted on home is a doc's, so another phone's copy never brings it back);
// each copy of home's has one kind, and each kind read back as a copy has one;
// and no kind is kept whole on the phone that the base branch didn't keep so
// (C2923). What it cannot hold: that a reader merges what it reads by id,
// that a screen shows it, or that the test a kind names shows its records leave, which the
// kind's own tests and review do.
// A new write route on home fails it until it is declared: the route
// snapshot's PR then names the kind it belongs to.

/** A kind as the check reads it. */
export type KindRow = {
  readonly id: string
  /** A log is never deleted from (C2532); a doc may be. */
  readonly shape: "log" | "doc"
  readonly writes: ReadonlyArray<string>
  /** The route a reader reads (null: home serves none yet), and the module that reads it (null: none yet). */
  readonly read: {
    readonly route: string | null
    readonly at: string | null
    /** Whether it is kept beside the phone's own as a copy: always (`by: "copy"`), at will (`"exchange"`) or never. */
    readonly copied: "always" | "may" | "never"
  }
  /** Whether the phone keeps every record for good (`own.by: "all"`). */
  readonly keepsAll: boolean
  /** The copy it is kept in, by its id, and the modules named as its cache's. */
  readonly copy: string | null
  readonly cachedIn: ReadonlyArray<string>
  /** Home's answer over all of its history that it keeps too, with its route and reader; null when it keeps none. */
  readonly answer: {
    readonly copy: string
    readonly route: string
    readonly at: string
  } | null
  /** What the table has to say in words, and doesn't (`waits`, `loses`, an empty `at`). */
  readonly unsaid: ReadonlyArray<string>
  /** The tests that show a record leave the phone once home holds it; null where the kind doesn't say one does. */
  readonly proof: ReadonlyArray<string> | null
}

const NO_READ = { route: null, at: null } as const

const WRITES = new Set(["PUT", "POST", "PATCH", "DELETE"])

const methodOf = (route: string): string => route.split(" ", 1)[0] ?? ""

export function findHomeKindDrift(input: {
  readonly kinds: ReadonlyArray<KindRow>
  /** Write routes named as no kind, each with why. */
  readonly notKinds: Readonly<Record<string, string | undefined>>
  /** Every route home serves, as `METHOD /path`. */
  readonly served: ReadonlyArray<string>
  /** Whether a path from the repository root exists. */
  readonly exists: (path: string) => boolean
  /** Every copy of home's the phone keeps, by its id. */
  readonly copies: ReadonlyArray<string>
  /** The kinds the base branch keeps whole; null where it can't say (no base, or one from before kinds said). */
  readonly baseKeepsAll: ReadonlySet<string> | null
}): ReadonlyArray<string> {
  const problems: Array<string> = []
  const served = new Set(input.served)
  const claimed = new Map<string, Array<string>>()
  const claim = (route: string, by: string): void => {
    claimed.set(route, [...(claimed.get(route) ?? []), by])
  }
  for (const kind of input.kinds) {
    for (const route of kind.writes) {
      if (!WRITES.has(methodOf(route)))
        problems.push(`${kind.id} writes by ${route}, which is not a write.`)
      claim(route, kind.id)
      if (kind.shape === "log" && methodOf(route) === "DELETE")
        problems.push(
          `${kind.id} is a log, which is never deleted from, but deletes by ${route}: make it a doc, whose state is home's answer (C2532).`
        )
    }
    for (const { route, at } of [kind.read, kind.answer ?? NO_READ]) {
      if (route !== null && methodOf(route) !== "GET")
        problems.push(`${kind.id} reads by ${route}, which is not a GET.`)
      if (route !== null && !served.has(route))
        problems.push(`${kind.id} reads by ${route}, which home doesn't serve.`)
      if (at !== null && !input.exists(at))
        problems.push(`${kind.id} is read in ${at}, which doesn't exist.`)
    }
    if (
      kind.copy === null
        ? kind.read.copied === "always"
        : kind.read.copied === "never"
    )
      problems.push(
        kind.copy === null
          ? `${kind.id} is read back as a copy, but its cache names none in COPIES.`
          : `${kind.id} is not read back as a copy, but its cache names ${String(kind.copy)}.`
      )
    for (const path of kind.cachedIn)
      if (!input.exists(path))
        problems.push(`${kind.id} is cached in ${path}, which doesn't exist.`)
    for (const path of kind.proof ?? [])
      if (!/\.test\.tsx?$/.test(path) || !input.exists(path))
        problems.push(
          `${kind.id} proves by ${path} that a record leaves once home holds it, which is no test here.`
        )
    if (kind.proof?.length === 0)
      problems.push(
        `${kind.id} says the phone keeps only the unsent, and names no test that shows a record leave once home holds it.`
      )
    for (const field of kind.unsaid)
      problems.push(`${kind.id} leaves its ${field} empty.`)
    if (
      !kind.keepsAll &&
      kind.proof === null &&
      input.baseKeepsAll?.has(kind.id) === true
    )
      problems.push(
        `${kind.id} was kept whole on the phone at the base branch, and now names no test that shows a record leave once home holds it.`
      )
    if (kind.keepsAll && input.baseKeepsAll?.has(kind.id) === false)
      problems.push(
        `${kind.id} keeps every record on the phone for good, which the base branch doesn't: home is the store, and a phone keeps what it hasn't sent and a capped cache (C2923).`
      )
  }
  for (const id of input.copies) {
    const by = input.kinds.filter(
      (kind) => kind.copy === id || kind.answer?.copy === id
    )
    if (by.length !== 1)
      problems.push(
        `COPIES' ${id} is the cache of ${by.length === 0 ? "no kind" : by.map((kind) => kind.id).join(" and ")}: one kind each.`
      )
  }
  for (const [route, why] of Object.entries(input.notKinds)) {
    if (why === undefined || why.trim() === "")
      problems.push(`NOT_KINDS names ${route} without why.`)
    claim(route, "NOT_KINDS")
  }
  for (const [route, by] of claimed) {
    if (!served.has(route))
      problems.push(
        `${by.join(" and ")} name ${route}, which home doesn't serve.`
      )
    if (by.length > 1)
      problems.push(`${route} is named by ${by.join(" and ")}: one place only.`)
  }
  for (const route of input.served)
    if (WRITES.has(methodOf(route)) && !claimed.has(route))
      problems.push(
        `${route} is a write home serves that no kind declares: add it to its kind in HOME_KINDS, or to NOT_KINDS with why.`
      )
  return problems
}
