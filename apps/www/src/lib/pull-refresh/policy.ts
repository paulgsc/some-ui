/**
 * How long a pull's check may take, and how long its answer lasts: apart
 * from the gesture (`./model`), since the home link reads them too and
 * loads no screen.
 */

/**
 * How long a pull waits on its check before it says how far it got: past most
 * checks' query retries (three, 1 s, 2 s and 4 s apart), but not every retry on
 * a slow connection, whose attempts may take up to 10 s each. What is still
 * being read then is said so, and its page may still update after.
 */
export const CHECK_MS = 20_000
/**
 * How long home's answer to one pull also answers the pulls after it
 * (HERD5, C3103). Policy: long enough that a run of pulls, each after the
 * last ended, reads home about once; short enough that what home changed
 * by itself shows within half a minute.
 */
export const FRESH_MS = 30_000

/** Whether what was read at `at` was read moments ago; never by a clock set back past it. */
export const justRead = (at: number, now: number): boolean =>
  at <= now && now - at < FRESH_MS
