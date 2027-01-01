/**
 * Which asks of the record are one company's, and of which application (JC19,
 * #4720): the job desk's `graphOf` over what the record has. A view, and the
 * part of a company's page (`./companies`) that Today's own sorting reads too.
 */
import { pacificDay } from "@some-ui/core-utils"
import type { Entry, Evidence, JobBrief, Placed } from "@some-ui/job-desk"
import { graphOf, NOT_STATED, standingBriefs } from "@some-ui/job-desk"

import { BRIEF_WORDS } from "./brief-words"
import { namesOf } from "./briefs"
import type { Application } from "./course"
import { applicationsOf, isYours, standingOutcomes } from "./course"
import type { JobsState } from "./model"
import { debriefOf } from "./standing"

/** A job, as the record names it. */
export type Job = {
  readonly role: string | null
  readonly place: string | null
  /** The day I sent it, when I said I did or my mail confirmed it. */
  readonly applied: string | null
}

/** One company that asked something, with every job of mine there. */
export type Company = {
  /** Its name, as my application has it, else as it first wrote. */
  readonly name: string
  readonly jobs: ReadonlyArray<Job>
  /** Every other way it signs. */
  readonly alsoAs: ReadonlyArray<string>
  /** Why what is here is together. */
  readonly by: ReadonlyArray<Evidence>
  /** Its asks, by id, whatever became of them, each with its job; null for one that could be about several. */
  readonly asks: ReadonlyMap<string, Job | null>
}

const stated = (part: string): string | null =>
  part === "" || part === "-" || part === NOT_STATED ? null : part

/** A company's name, or empty where none was given: two with none aren't one. */
const named = (company: string): string =>
  company === BRIEF_WORDS.noName ? "" : (stated(company) ?? "")

/** What tells companies apart in the record: applications, and what emails ask; never what one turned down. */
function entriesOf(state: JobsState): ReadonlyArray<Entry> {
  const applications = applicationsOf(state)
  const byJob = new Map(applications.map((a) => [a.fingerprint, a]))
  const briefs = standingBriefs(state.briefs)
  const namesFor = (
    id: string,
    of: Application | undefined,
    brief: JobBrief | undefined
  ): { company: string; role: string | null } | null =>
    of === undefined
      ? namesOf(state, applications, id)
      : { company: brief?.company ?? of.company, role: of.title }
  const asked = (
    id: string,
    at: string,
    job: string | null
  ): ReadonlyArray<Entry> => {
    const names = namesFor(
      id,
      job === null ? undefined : byJob.get(job),
      briefs.get(id)
    )
    if (names === null) return []
    return [
      {
        id,
        kind: "message",
        day: pacificDay(new Date(at)),
        company: named(names.company),
        role: names.role === null ? null : stated(names.role),
        place: null,
        job,
        sender: null,
        keys: [],
      },
    ]
  }
  return [
    ...applications.map((a): Entry => ({
      id: a.key,
      kind: "application",
      day: a.day,
      company: named(a.company),
      role: stated(a.title),
      place: stated(a.via === "mail" ? a.location : a.pick.posting.location),
      job: a.fingerprint,
      sender: null,
      keys: [],
    })),
    ...standingOutcomes(state.log).flatMap((e) =>
      isYours(e.event) ? asked(e.id, e.at, e.fingerprint) : []
    ),
    ...state.log.flatMap((e) =>
      e.type === "mail-waiting" ? asked(e.id, e.at, null) : []
    ),
  ]
}

const readings = new WeakMap<JobsState, ReadonlyArray<Company>>()

/** The day `a` was sent: by what I said, else by its confirmation; null with neither. */
function sentOn(state: JobsState, a: Application): string | null {
  if (a.via === "mail") return a.day
  const debrief = debriefOf(state, a.day, a.pick.id)
  return debrief?.result === "submitted"
    ? pacificDay(new Date(debrief.at))
    : (state.log
        .flatMap((e) =>
          e.type === "applied" &&
          e.fingerprint === a.fingerprint &&
          e.on >= a.day
            ? [e.on]
            : []
        )
        .sort()
        .at(0) ?? null)
}

/** Every company that asked something: worked out once for each `state`. */
export function companiesOf(state: JobsState): ReadonlyArray<Company> {
  const known = readings.get(state)
  if (known !== undefined) return known
  const entries = new Map(entriesOf(state).map((e) => [e.id, e]))
  const sent = new Map(
    applicationsOf(state).map((a) => [a.key, sentOn(state, a)])
  )
  const read = (placed: ReadonlyArray<Placed>): ReadonlyArray<Entry> =>
    placed.flatMap(({ id }) => entries.get(id) ?? [])
  const isAsk = (e: Entry): boolean => e.kind === "message"
  const jobOf = (of: ReadonlyArray<Entry>): Job => ({
    role: of.find((e) => e.role !== null)?.role ?? null,
    place: of.find((e) => e.place !== null)?.place ?? null,
    applied: of.flatMap((e) => sent.get(e.id) ?? []).at(0) ?? null,
  })
  const found = graphOf([...entries.values()]).flatMap(
    ({ applications, unplaced }): ReadonlyArray<Company> => {
      const jobs = applications.map((placed) => {
        const own = read(placed)
        return { own, job: jobOf(own) }
      })
      const all = [...jobs.flatMap(({ own }) => own), ...read(unplaced)]
      const head =
        all.find((e) => e.kind === "application" && e.company !== "") ??
        all.find((e) => e.company !== "")
      if (!all.some(isAsk)) return []
      const by = [...applications.flat(), ...unplaced].flatMap(
        ({ placement }) => (placement.is === "likely" ? placement.by : [])
      )
      const name = head?.company ?? BRIEF_WORDS.noName
      const same = (other: string): boolean =>
        other.toLowerCase() === name.toLowerCase()
      return [
        {
          name,
          jobs: jobs.map(({ job }) => job),
          alsoAs: [...new Set(all.map((e) => e.company))].filter(
            (other) => other !== "" && !same(other)
          ),
          by: [...new Set(by)],
          asks: new Map([
            ...jobs.flatMap(({ own, job }) =>
              own.filter(isAsk).map((e) => [e.id, job] as const)
            ),
            ...read(unplaced).map((e) => [e.id, null] as const),
          ]),
        },
      ]
    }
  )
  readings.set(state, found)
  return found
}

/** The asks that could be about more than one job at their company, one only an email names too, by id. */
export const unplacedIn = (state: JobsState): ReadonlySet<string> =>
  new Set(
    companiesOf(state).flatMap((c) =>
      [...c.asks].flatMap(([id, job]) => (job === null ? [id] : []))
    )
  )
