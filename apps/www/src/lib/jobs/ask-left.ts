/**
 * Whether to say that an email asking something of me couldn't be kept, and is
 * still in my inbox (C3221). The mail check decides it, home passes it on as
 * one yes, and nothing else of the email comes: no sender, no day, no count.
 * The check never says it of anything that may turn me down (C1896).
 *
 * It ends by home's answer, the next time the phone reads home after a mail
 * check found the email replied to, archived, kept or past its day. I can also
 * put it aside here, which ends with home's answer too.
 */
import type { JobsState } from "./model"

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Policy (C3227): how long it stays put aside while home goes on saying it.
 * Home's yes doesn't tell one email from another, so a second one behind the
 * first is told of within this.
 */
export const ASIDE_DAYS = 3

/**
 * Whether home said so, no longer than a day before `now`, as home itself lets
 * go of a yes a day old: a phone away from home doesn't know if it still is.
 * Not while I put it aside.
 */
export function isAskLeft(
  { home }: Pick<JobsState, "home">,
  now: Date
): boolean {
  // Either way from now: a clock set back since leaves neither standing for long.
  const since = (at: string): number => Math.abs(now.getTime() - Date.parse(at))
  const { asksLeftAt, asksLeftAside } = home
  if (asksLeftAt === null || since(asksLeftAt) >= DAY_MS) return false
  return asksLeftAside === null || since(asksLeftAside) >= ASIDE_DAYS * DAY_MS
}
