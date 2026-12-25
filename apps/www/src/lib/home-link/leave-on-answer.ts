/**
 * The one rule by which a record leaves this phone once home holds it, for the
 * kinds that leave in a run with home: a session's stops, counts and one-tap
 * answers (`./drain`, SS3) and the sittings of Rust Rounds' cards (`./sittings-let-go`, LG2).
 *
 * **LOA1 (promise): what leaves is what home said it holds in the very run it
 * leaves in.**
 * - _Claim:_ `leaveOnAnswer` lets go by the answers heard while its `send` ran
 *   and by nothing remembered, however that ended; and what was remembered of
 *   each record it sends is forgotten first, so an answer that never comes
 *   leaves the record waiting to go, not held.
 * - _Family:_ what home answers of each (as sent, otherwise, refused, nothing)
 *   × how the sending ends (done, thrown partway) × what was remembered
 *   before (held, nothing).
 * - _Proof:_ `__tests__/leave-on-answer.test.ts`; each caller's own test has a
 *   home put back from an older copy, which lost what it once said it held.
 * - _Tolerance:_ a home that loses one after that answer: only its own second
 *   copy has it then.
 *
 * What may leave, and whether a record is still the version home answered for,
 * is the caller's to say.
 */

/** What home answered of each record in one run, by its key: its fingerprint where home holds it as sent. */
export type Answers = Readonly<Record<string, string>>

export async function leaveOnAnswer<Ended>({
  forget,
  send,
  letGo,
}: {
  /** Forgets that home held any of what `send` sends. */
  readonly forget: () => void
  /** Sends them, telling `heard` each answer as it comes. */
  readonly send: (heard: (key: string, said: string) => void) => Promise<Ended>
  /** Lets go of those `answers` says home holds, each as it is now. */
  readonly letGo: (answers: Answers) => void
}): Promise<Ended> {
  const answers: Record<string, string> = {}
  forget()
  try {
    return await send((key, said) => {
      answers[key] = said
    })
  } finally {
    letGo(answers)
  }
}
