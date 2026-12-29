/**
 * The copy of a device's sessions into an account, shared by the browser's
 * transfer (`lib/tenant/sessions-transfer`, which adds its lock and its
 * authority, and is web-only) and the Android app's copy to its paired home
 * (`copySessionsTo`, from `lib/home-link/sessions`). Nothing calls it but
 * those two (LA2). A copy cannot be taken back (nothing here deletes
 * remotely).
 *
 * **Per account.** The device never learns an account's id, so the receipt
 * records the ids minted for each device session's copies, and asks the
 * account in use: `GET /sessions/:id` answers 404 for another account's
 * session. A second press for one account copies nothing new, but as SCF1
 * says; a press under another account copies again.
 *
 * **Kept current.** A copy is made once, but a session can move on after it
 * (planned when copied, finished later; renamed). A press that finds the
 * account's copy no longer matching the device patches it to match (one that
 * finished otherwise is left, SCF1), so the
 * account never keeps a stale one and the phone can let its own go.
 *
 * **Dated where it was made.** A create sends the session's `createdAt`,
 * which home keeps (paulgsc/server#630), and `sameRecord` compares it. A
 * copy home dated on arrival therefore differs, and is dated by the patch
 * of the next copy that plans it: a let-go's, or the drain's, which sends
 * each finished session drained before then once more (`home-link/sent`'s
 * held entry names `createdAt`). The clear sends nothing, so it frees such
 * a copy only after that.
 *
 * **Resumable.** There is no import endpoint: a copy is a create then a patch.
 * The receipt is written after each (`complete: false`, then `true`), so a
 * retry finishes an incomplete copy rather than creating another.
 *
 * **A create whose answer was lost.** An *unconfirmed attempt* is recorded
 * before `POST /sessions` and cleared on any answer. The phone's copy names
 * the id it creates under in that attempt (`named`): the session's own
 * (C2875), so what else of it goes home, a written reflection, names it as
 * home does; the one an unanswered attempt already named; or a fresh one
 * where that id is taken: another account holds it
 * (`409`), or this one holds something else under it (`isMade`: another
 * phone set up from the same backup changed, let go or finished its own). A
 * session copied before, under an id home didn't share, keeps that copy (the
 * receipt's). Home since paulgsc/server#432 creates once however often it is sent: a retry asks
 * home for that id, adopts it if there, and otherwise sends the same create
 * again. A home that predates it mints its own id, so a retry that does not
 * find the named one, and the browser's transfer, which names none, still
 * adopt an unclaimed account session with the same name, layout, activities,
 * scenes and `createdAt` before creating. That may adopt an identical
 * session the account already held, made at the same instant: it costs a
 * copy. A home that predates paulgsc/server#630 dates a copy on arrival, so
 * there a lost create is made again: a duplicate, never another session's
 * record patched over.
 *
 * **Never over another phone's finish.** A phone set up from another's
 * backup holds its sessions and its receipt, so both can finish one session
 * and find one copy: a copy finished otherwise is left, and this device's
 * session copied beside it.
 *
 * SCF1 (promise):
 * - Claim: a copy never writes over a session in the account that finished
 *   (`completedAt`, `finalElapsedMs`) otherwise than the device's session it
 *   is made from; nor over one only the id its create named says is its
 *   copy, unless it is what that create made or the session as it is
 *   (`isMade`); and once the receipt names that session's own copy, no later
 *   copy makes another unless one of the two finishes otherwise after it.
 * - Family: how the account's session is found (a complete receipt entry, an
 *   incomplete one, the id an unanswered create named, the account's answer
 *   to a create, by content) × what differs there (when it finished, how
 *   long it ran, both, anything else) × when the other finish reaches the
 *   account (before the plan, between it and the write) × how often it is
 *   copied.
 * - Tolerance: one the receipt or its content finds, not finished in the
 *   account, is caught up, whichever phone changed it last. One only its
 *   id finds, changed here since its create, is kept twice. A finish that reaches the account
 *   between the last read of its session and the write that follows at once
 *   is written over: only the account could refuse that write (#4242), and
 *   the phone that lost it offers it again (SCF2, `home-link/offer-again`). A
 *   session finished again here after its copy is kept twice; so is one not
 *   finished here whose copy was finished in the account, once each time a
 *   copy finishes there and it is copied again.
 * - Proof: "SCF1" in `index.test.ts`.
 *
 * It deletes nothing, locally or remotely. The receipt is
 * `lib/tenant/copy-receipt`'s, which forgets a session's entries once it has
 * left this device.
 */

import type { KeyedStorage } from "@some-ui/core-utils"
import { canonicalJson, writeKept } from "@some-ui/core-utils"

import { StaleAuthorityError } from "@/lib/authority"
import { FileHostResponseError } from "@/lib/file-host-config/client"
import type { Copy } from "@/lib/tenant/copy-receipt"
import { readCopies, readReceipt, RECEIPT_KEY } from "@/lib/tenant/copy-receipt"
import { isFinishedOtherwise, sameStamp } from "@/lib/tenant/finish"
import type { SessionId } from "@/lib/tenant/session-id"
import { isSessionId, newSessionId } from "@/lib/tenant/session-id"
import type { SessionsStore } from "@/lib/tenant/sessions-repository"
import { keptSessions } from "@/lib/tenant/sessions-repository"
import { browserLocalStorage, NotKeptError } from "@/lib/tenant/storage"
import type { SessionRecord } from "@/lib/tenant/types"

export type TransferPlan = {
  /** On the device and nowhere in this account yet. */
  readonly create: ReadonlyArray<SessionRecord>
  /**
   * Started in this account by an earlier try and never finished, or
   * finished and changed on the device since: one patch each.
   */
  readonly finish: ReadonlyArray<{
    readonly session: SessionRecord
    readonly remoteId: string
    /** Found only by the id its unanswered create named (`isMade`). */
    readonly byId: boolean
  }>
  /** On the device and already complete in this account. */
  readonly alreadyThere: number
}

export type TransferOutcome =
  | { readonly kind: "copied"; readonly copied: number }
  /** Some landed, some did not; pressing again carries on where this stopped. */
  | {
      readonly kind: "partial"
      readonly copied: number
      readonly remaining: number
      readonly error: unknown
    }
  /** The authority changed mid-way. What was done is recorded; nothing more was sent. */
  | { readonly kind: "stale"; readonly copied: number }
  | { readonly kind: "not-on-account" }
  /** Another tab is copying right now; nothing was planned or sent. */
  | { readonly kind: "busy" }

/**
 * Whether `there`, what home holds under the id `session`'s create named, is
 * what that create made (a draft of the same plan, never patched since) or
 * `session` as it is. Nothing but the id says so, so anything else, a
 * session another phone changed or let go unfinished, is that phone's.
 */
const isMade = (session: SessionRecord, there: SessionRecord): boolean =>
  sameRecord(session, there) ||
  (there.status === "draft" && sameContent(session, there))

/** What `create` is given, which is what a copy made from it still carries. */
function sameContent(a: SessionRecord, b: SessionRecord): boolean {
  const content = (session: SessionRecord): string =>
    canonicalJson([
      session.name,
      session.layoutMode,
      session.activities,
      session.scenes,
    ])
  return content(a) === content(b)
}

/**
 * What the account does and does not already hold of the device's sessions
 * (`local`: this browser's, unless the phone passes its own). Asks the
 * account about each session this device has copied before, and, only for
 * one whose create went unanswered, for its list of sessions. One of
 * `offered` is sent only to stand beside another finish (SCF2,
 * `home-link/offer-again`): once the account no longer holds its last copy,
 * the owner deleted it there, and it counts as already there.
 */
export async function planTransfer(
  remote: SessionsStore,
  storage: KeyedStorage,
  isCurrent: () => boolean = () => true,
  local: ReadonlyArray<SessionRecord> = keptSessions(storage),
  offered: ReadonlySet<string> = new Set()
): Promise<TransferPlan> {
  const receipt = readReceipt(storage)
  const create: Array<SessionRecord> = []
  const finish: Array<TransferPlan["finish"][number]> = []
  let alreadyThere = 0

  /** Every id any device session has been copied to, in any account. */
  const claimed = new Set(
    Object.values(receipt).flatMap((copies) =>
      copies.flatMap((copy) => (copy.remoteId === null ? [] : [copy.remoteId]))
    )
  )
  /** Ids attempts named: each is its own session's to find, never matched. */
  const named = new Set<string>(
    Object.values(receipt).flatMap((copies) =>
      copies.flatMap((copy) => (copy.named === undefined ? [] : [copy.named]))
    )
  )
  let inAccount: Array<SessionRecord> | null = null

  for (const session of local) {
    let unfinished: string | null = null
    let complete = false
    let unconfirmed = false
    let byId = false
    let own: string | undefined
    let isLastGone = false
    for (const copy of receipt[session.id] ?? []) {
      if (!isCurrent()) throw new StaleAuthorityError("a transfer")
      if (copy.remoteId === null) {
        unconfirmed = true
        own ??= copy.named
        continue
      }
      const there = await remote.get(copy.remoteId)
      isLastGone = there === null
      if (there === null || isFinishedOtherwise(session, there)) continue
      if (copy.complete) {
        if (sameRecord(session, there)) complete = true
        else unfinished = copy.remoteId
        break
      }
      unfinished ??= copy.remoteId
    }
    if (!complete && unfinished === null && own !== undefined) {
      // A create named its id and nobody heard back: home holds it, or not.
      const there = claimed.has(own) ? null : await remote.get(own)
      if (there !== null && isMade(session, there)) {
        claimed.add(own)
        unfinished = own
        byId = true
      }
    }
    if (!complete && unfinished === null && unconfirmed) {
      // A create went out and nobody heard back: look for it before sending another.
      const held: Array<SessionRecord> = inAccount ?? (await remote.list())
      inAccount = held
      const found = held.find(
        (candidate) =>
          !claimed.has(candidate.id) &&
          !named.has(candidate.id) &&
          !isFinishedOtherwise(session, candidate) &&
          sameContent(session, candidate) &&
          // A session is dated where it was made (#630), so this is never
          // the copy of another session with the same plan, one that has
          // left this device and is no longer claimed (`forgetCopies`).
          sameStamp(session.createdAt, candidate.createdAt)
      )
      if (found !== undefined) {
        claimed.add(found.id)
        unfinished = found.id
      }
    }
    if (unfinished === null && isLastGone && offered.has(session.id))
      complete = true
    if (complete) alreadyThere += 1
    else if (unfinished !== null)
      finish.push({ session, remoteId: unfinished, byId })
    else create.push(session)
  }
  return { create, finish, alreadyThere }
}

/** Everything a copy carries, for a copy that may not hold it yet. */
function caughtUp(
  session: SessionRecord
): Parameters<SessionsStore["update"]>[1] {
  return {
    createdAt: session.createdAt,
    name: session.name,
    activities: session.activities,
    scenes: session.scenes,
    layoutMode: session.layoutMode,
    ...restoration(session),
  }
}

/** Restores everything `create` is not allowed to accept, in one patch. */
function restoration(
  session: SessionRecord
): Parameters<SessionsStore["update"]>[1] {
  // `status` and the stamps are what the nudge policy reads; dropping them
  // would make a copied history invisible to it. `totalDurationMs` is a value
  // the device already stored, copied as it was, not one this computes.
  return {
    status: session.status,
    totalDurationMs: session.totalDurationMs,
    ...(session.layout === undefined ? {} : { layout: session.layout }),
    ...(session.startedAt === undefined
      ? {}
      : { startedAt: session.startedAt }),
    ...(session.completedAt === undefined
      ? {}
      : { completedAt: session.completedAt }),
    ...(session.finalElapsedMs === undefined
      ? {}
      : { finalElapsedMs: session.finalElapsedMs }),
  }
}

/**
 * Send what `plan` says is missing. Progress is written after each step, which
 * is the whole duplicate guard: a run that stops anywhere resumes there. With
 * `named`, each create names its id, kept in its attempt until answered: the
 * session's own, else, where that is taken, a fresh one.
 */
export async function runTransfer(
  plan: TransferPlan,
  remote: SessionsStore,
  storage: KeyedStorage,
  isCurrent: () => boolean = () => true,
  named: "own" | "unnamed" = "unnamed"
): Promise<Exclude<TransferOutcome, { kind: "not-on-account" }>> {
  const total = plan.create.length + plan.finish.length
  let copied = 0

  // Re-read for every write, never held: a stale snapshot written over another
  // tab's entries is how a duplicate would survive a failed lock.
  const write = (
    localId: string,
    next: (known: Array<Copy>) => Array<Copy>
  ): void => {
    const receipt = readReceipt(storage)
    receipt[localId] = next(receipt[localId] ?? [])
    if (!writeKept(storage, RECEIPT_KEY, receipt, readCopies)) {
      throw new NotKeptError()
    }
  }

  const remember = (localId: string, copy: Copy): void => {
    // A real copy supersedes any unconfirmed attempt, and replaces itself.
    write(localId, (known) => [
      ...known.filter(
        (other) => other.remoteId !== null && other.remoteId !== copy.remoteId
      ),
      copy,
    ])
  }

  /**
   * Written before a create goes out, so a lost answer is not forgotten; the
   * id it names, the same on every retry until home answers.
   */
  const attempting = (
    localId: string,
    id: SessionId | undefined
  ): SessionId | undefined => {
    let asked: SessionId | undefined
    write(localId, (known) => {
      const pending = known.find((copy) => copy.remoteId === null)
      asked = pending?.named ?? id
      return [
        ...known.filter((copy) => copy !== pending),
        {
          remoteId: null,
          complete: false,
          ...(asked === undefined ? {} : { named: asked }),
        },
      ]
    })
    return asked
  }

  /** The attempt is over: refused, or answered with another's session. */
  const forgetAttempt = (localId: string): void => {
    write(localId, (known) => known.filter((copy) => copy.remoteId !== null))
  }

  /** One create under `id`, its attempt kept until home answers. */
  const create = async (
    session: SessionRecord,
    id: SessionId | undefined
  ): Promise<SessionRecord> => {
    const asked = attempting(session.id, id)
    try {
      return await remote.create({
        ...(asked === undefined ? {} : { id: asked }),
        name: session.name,
        activities: session.activities,
        scenes: session.scenes,
        layoutMode: session.layoutMode,
        createdAt: session.createdAt,
      })
    } catch (error) {
      if (error instanceof FileHostResponseError) forgetAttempt(session.id)
      throw error
    }
  }

  /**
   * `session` made under its own id, or null where that is taken: another
   * account holds it (`409`), or this one does, and answered with what it
   * holds, which isn't what this create made (`isMade`).
   */
  const underOwn = async (
    session: SessionRecord
  ): Promise<SessionRecord | null> => {
    try {
      const created = await create(
        session,
        isSessionId(session.id) ? session.id : newSessionId()
      )
      if (isMade(session, created)) return created
      forgetAttempt(session.id)
      return null
    } catch (error) {
      if (error instanceof FileHostResponseError && error.status === 409)
        return null
      throw error
    }
  }

  const copyNew = async (session: SessionRecord): Promise<void> => {
    const created =
      named === "unnamed"
        ? await create(session, undefined)
        : ((await underOwn(session)) ?? (await create(session, newSessionId())))
    // Written before the patch: a failure after this finishes this copy next
    // time instead of creating a second.
    remember(session.id, { remoteId: created.id, complete: false })
    if (!isCurrent()) throw new StaleAuthorityError("a transfer")
    await remote.update(created.id, restoration(session))
    remember(session.id, { remoteId: created.id, complete: true })
  }

  const steps: Array<() => Promise<void>> = [
    ...plan.finish.map(
      ({ session, remoteId, byId }) =>
        async (): Promise<void> => {
          // Read again: every step ahead of this one ran since the plan read it.
          const there = await remote.get(remoteId)
          if (!isCurrent()) throw new StaleAuthorityError("a transfer")
          if (
            there !== null &&
            (byId
              ? !isMade(session, there)
              : isFinishedOtherwise(session, there))
          )
            return copyNew(session)
          // Adopted from the account's list, left unfinished by an earlier try,
          // or changed on the device since: it is this device session's copy
          // from here on, and now holds what the device does.
          remember(session.id, { remoteId, complete: false })
          await remote.update(remoteId, caughtUp(session))
          remember(session.id, { remoteId, complete: true })
        }
    ),
    ...plan.create.map((session) => (): Promise<void> => copyNew(session)),
  ]

  for (const step of steps) {
    if (!isCurrent()) return { kind: "stale", copied }
    try {
      await step()
      copied += 1
    } catch (error) {
      if (error instanceof StaleAuthorityError) return { kind: "stale", copied }
      return { kind: "partial", copied, remaining: total - copied, error }
    }
  }
  return { kind: "copied", copied }
}

/** A copy's end, and how many the account already held. */
export type CopyResult = {
  readonly outcome: Exclude<
    TransferOutcome,
    { kind: "not-on-account" } | { kind: "busy" } | { kind: "stale" }
  >
  readonly alreadyThere: number
}

/**
 * Copy the Android app's own sessions (`local`) into the account `remote`
 * answers for: its paired home. Call it from one place, the Home server
 * block's confirmed copy (`lib/home-link/sessions`, LA2 and LA23). The plan
 * and receipt are the browser's, so a second press sends nothing new. No
 * lock and no authority: the phone's link runs one thing at a time, and the
 * pairing is the account. Each create names its id: the session's own.
 */
export async function copySessionsTo(
  local: ReadonlyArray<SessionRecord>,
  remote: SessionsStore,
  storage: KeyedStorage = browserLocalStorage,
  offered?: ReadonlySet<string>
): Promise<CopyResult> {
  const plan = await planTransfer(remote, storage, () => true, local, offered)
  const outcome = await runTransfer(plan, remote, storage, () => true, "own")
  if (outcome.kind === "stale" || outcome.kind === "busy") {
    throw new Error(`a phone copy cannot be ${outcome.kind}`)
  }
  return { outcome, alreadyThere: plan.alreadyThere }
}

/**
 * What `confirmHeld` found, filled as it goes so a stop keeps what it had
 * already confirmed.
 */
export type HeldReport = {
  /** Device sessions the account holds exactly as the device does. */
  held: Array<string>
  /** Copied, but the account's copy no longer matches the device's. */
  differs: Array<string>
  /** No complete copy the account still holds. */
  notThere: Array<string>
}

export function emptyHeldReport(): HeldReport {
  return { held: [], differs: [], notThere: [] }
}

/**
 * Everything a copy carries: its content, when it was made, and what
 * `restoration` restores.
 */
export function sameRecord(
  device: SessionRecord,
  account: SessionRecord
): boolean {
  return (
    sameContent(device, account) &&
    sameStamp(device.createdAt, account.createdAt) &&
    device.status === account.status &&
    device.totalDurationMs === account.totalDurationMs &&
    (device.finalElapsedMs ?? null) === (account.finalElapsedMs ?? null) &&
    canonicalJson(device.layout) === canonicalJson(account.layout) &&
    sameStamp(device.startedAt, account.startedAt) &&
    sameStamp(device.completedAt, account.completedAt)
  )
}

/**
 * Which of `local` the account `remote` holds as the device does now: a
 * complete copy in the receipt, read back (`GET /sessions/:id`) and
 * matching. Reads only. Throws what a read throws, with `report` holding
 * what was confirmed before it.
 */
export async function confirmHeld(
  local: ReadonlyArray<SessionRecord>,
  remote: SessionsStore,
  report: HeldReport,
  storage: KeyedStorage = browserLocalStorage
): Promise<void> {
  const receipt = readReceipt(storage)
  for (const session of local) {
    const copies = (receipt[session.id] ?? []).filter(
      (copy): copy is Copy & { remoteId: string } =>
        copy.complete && copy.remoteId !== null
    )
    let verdict: "held" | "differs" | "notThere" = "notThere"
    for (const copy of copies) {
      const there = await remote.get(copy.remoteId)
      if (there === null) continue
      if (sameRecord(session, there)) {
        verdict = "held"
        break
      }
      verdict = "differs"
    }
    report[verdict].push(session.id)
  }
}
