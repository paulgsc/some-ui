/**
 * aph kept on home: the record lives on the paired home server
 * (paulgsc/server `handlers/aph.rs`), and the phone keeps only what home has
 * not yet confirmed it holds. Pure: no storage, no network. `store.ts` holds
 * the state, and the app's home link (apps/www `lib/home-link/aph`) sends and
 * reads.
 *
 * What the phone keeps while kept on home (`HomeRecord`, under its own key in
 * `stored.ts`):
 *
 * - the settings, as last read from home or as changed here, because logging
 *   needs the checkpoints and goals even when home cannot be reached;
 * - every entry changed on this phone that home has not confirmed, each as it
 *   was last changed (`pending`), drafts among them: those stay here, out of
 *   the outbox, until submitted, and leave it if deleted;
 * - the ones home refused, with why, so they are not sent again unchanged
 *   until home runs another version (`underHome`, RFA1).
 *
 * An entry leaves `pending` only once home answers with the same entry
 * (`sameEntry`), so the phone never lets go of something home does not hold,
 * or once deleted as a draft, which home never held.
 */
import type { AphSettings, Entry } from "./model"
import { isDraft, sameEntry, violations } from "./model"

export type Refusal = { readonly id: string; readonly why: string }

export type HomeRecord = {
  readonly settings: AphSettings
  /** The settings were changed here and home has not confirmed them. */
  readonly settingsPending: boolean
  readonly pending: ReadonlyArray<Entry>
  readonly refused: ReadonlyArray<Refusal>
  /** The version of home last heard, which refused those; null before any. */
  readonly refusedBy: string | null
}

/** What the phone has to send: what is pending and was not refused. */
export type Outbox = {
  readonly settings: AphSettings | null
  readonly entries: ReadonlyArray<Entry>
  /** The version of home it is for, as last heard. */
  readonly by: string | null
}

/** Home's record as `GET /aph` answers it. */
export type HomeHeld = {
  readonly settings: AphSettings | null
  readonly entries: ReadonlyArray<Entry>
}

/**
 * What a send learned: each entry home now holds, as it answered it; each it
 * refused, as it was sent, with why; and the settings, if home took them.
 */
export type Receipt = {
  readonly settings: AphSettings | null
  readonly held: ReadonlyArray<Entry>
  readonly refused: ReadonlyArray<{
    readonly entry: Entry
    readonly why: string
  }>
  /** The outbox's `by`: another version heard since, nothing is refused by it. */
  readonly by: string | null
}

function canonicalSettings(s: AphSettings): string {
  return JSON.stringify([
    s.checkpoints.map((c) => [c.id, c.label, c.minutes, c.goal]),
    s.labels,
    s.step,
    s.usualLow,
    s.usualHigh,
    s.tolerance,
    s.since,
  ])
}

export function sameSettings(a: AphSettings, b: AphSettings): boolean {
  return canonicalSettings(a) === canonicalSettings(b)
}

/** The first home record: everything this phone holds, not yet sent. */
export function startHome(
  settings: AphSettings,
  entries: ReadonlyArray<Entry>,
  refusedBy: string | null
): HomeRecord {
  return {
    settings,
    settingsPending: true,
    pending: entries,
    refused: [],
    refusedBy,
  }
}

/**
 * `record` once home says it runs `version`: what another version refused
 * waits again, once under each (RFA1, apps/www `lib/home-link/sent`).
 */
export function underHome(record: HomeRecord, version: string): HomeRecord {
  return record.refusedBy === version
    ? record
    : { ...record, refused: [], refusedBy: version }
}

/** What waits to go home: drafts stay on this phone until submitted. */
export function outboxOf(record: HomeRecord): Outbox {
  const refused = new Set(record.refused.map((r) => r.id))
  return {
    settings: record.settingsPending ? record.settings : null,
    entries: record.pending.filter((e) => !refused.has(e.id) && !isDraft(e)),
    by: record.refusedBy,
  }
}

/** How many changes wait to go home, refused ones included; drafts are not. */
export function unsentCount(record: HomeRecord): number {
  return (
    record.pending.filter((e) => !isDraft(e)).length +
    (record.settingsPending ? 1 : 0)
  )
}

/**
 * `record` with the entries that moved from `before` to `after` pending, as
 * they now are, and no longer refused: a change to a refused entry is a new
 * try. The settings are pending when they changed.
 */
export function recordChange(
  record: HomeRecord,
  before: { settings: AphSettings; entries: ReadonlyArray<Entry> },
  after: { settings: AphSettings; entries: ReadonlyArray<Entry> }
): HomeRecord {
  const was = new Map(before.entries.map((e) => [e.id, e]))
  const changed = after.entries.filter((e) => {
    const old = was.get(e.id)
    return old === undefined || !sameEntry(old, e)
  })
  const settingsChanged = !sameSettings(before.settings, after.settings)
  // A draft deleted outright leaves the phone, and so the outbox.
  const kept = new Set(after.entries.map((e) => e.id))
  const deleted = before.entries.filter((e) => !kept.has(e.id))
  if (changed.length === 0 && deleted.length === 0 && !settingsChanged) {
    return record
  }
  const ids = new Set([...changed, ...deleted].map((e) => e.id))
  return {
    settings: after.settings,
    settingsPending: record.settingsPending || settingsChanged,
    pending: [...record.pending.filter((e) => !ids.has(e.id)), ...changed],
    refused: record.refused.filter((r) => !ids.has(r.id)),
    refusedBy: record.refusedBy,
  }
}

/**
 * `record` after a send: each entry home answered with exactly as it is
 * still pending leaves `pending`, each it refused as it is still pending is
 * marked refused, unless home was heard as another version since, and the settings stop pending when home holds them as they
 * are. Anything changed on the phone since it was sent stays as it is.
 */
export function afterSend(record: HomeRecord, receipt: Receipt): HomeRecord {
  const held = new Map(receipt.held.map((e) => [e.id, e]))
  const pending = record.pending.filter((e) => {
    const home = held.get(e.id)
    return home === undefined || !sameEntry(home, e)
  })
  const stillAsSent = receipt.refused.filter(
    ({ entry }) =>
      receipt.by === record.refusedBy &&
      pending.some((e) => e.id === entry.id && sameEntry(e, entry))
  )
  const refusedIds = new Set(stillAsSent.map(({ entry }) => entry.id))
  return {
    settings: record.settings,
    settingsPending:
      record.settingsPending &&
      !(
        receipt.settings !== null &&
        sameSettings(receipt.settings, record.settings)
      ),
    pending,
    refused: [
      ...record.refused.filter(
        (r) => !refusedIds.has(r.id) && pending.some((e) => e.id === r.id)
      ),
      ...stillAsSent.map(({ entry, why }) => ({ id: entry.id, why })),
    ],
    refusedBy: record.refusedBy,
  }
}

/**
 * What the screens show from home's record: home's settings unless this
 * phone's are pending, and home's entries with each pending one laid over
 * them, every one that keeps the whole valid. Null when home's own record
 * does not pass `violations` against those settings, which would leave the
 * store unable to take any edit.
 */
export function shown(
  record: HomeRecord,
  home: HomeHeld
): {
  settings: AphSettings
  entries: Array<Entry>
  /** Pending entries that conflict with home's record, not shown. */
  hidden: number
} | null {
  const settings =
    record.settingsPending || home.settings === null
      ? record.settings
      : home.settings
  if (violations(settings, home.entries).length > 0) return null
  let entries = [...home.entries]
  let hidden = 0
  for (const mine of record.pending) {
    const next = entries.some((e) => e.id === mine.id)
      ? entries.map((e) => (e.id === mine.id ? mine : e))
      : [...entries, mine]
    if (violations(settings, next).length === 0) entries = next
    else hidden += 1
  }
  return { settings, entries, hidden }
}
