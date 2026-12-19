// The home-owned kinds' table agrees with home's routes (HOME-STATE HS1,
// #4050), as a pure function. `scripts/check-home-kinds.ts` runs it over
// apps/www/src/lib/home-link/kinds.ts and the route snapshot
// (packages/contract-harness/routes.server.json).
//
// What it holds: every write route home serves is one kind's or named in
// NOT_KINDS, never both and never two kinds'; every route the table names is
// one home serves; every read is a GET; every module named as a kind's
// reader exists; and no log has a DELETE route (C2532: a record that can be
// deleted on home is a doc's, so another phone's copy never brings it back). What it cannot hold: that a reader merges what it reads by
// id, or that a screen shows it, which the kind's own tests and review do.
// A new write route on home fails it until it is declared: the route
// snapshot's PR then names the kind it belongs to.

/** A kind as the check reads it. */
export type KindRow = {
  readonly id: string
  /** A log is never deleted from (C2532); a doc may be. */
  readonly shape: "log" | "doc"
  readonly writes: ReadonlyArray<string>
  /** The route a reader reads (null: home serves none yet), and the module that reads it (null: none yet). */
  readonly read: { readonly route: string | null; readonly at: string | null }
}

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
    const { route, at } = kind.read
    if (route !== null && methodOf(route) !== "GET")
      problems.push(`${kind.id} reads by ${route}, which is not a GET.`)
    if (route !== null && !served.has(route))
      problems.push(`${kind.id} reads by ${route}, which home doesn't serve.`)
    if (at !== null && !input.exists(at))
      problems.push(`${kind.id} is read in ${at}, which doesn't exist.`)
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
