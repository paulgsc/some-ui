/**
 * What the screen shows while a tap waits on something we don't own (WT1,
 * docs/monorepo-boundaries.md, "A tap that waits says so"). `callForeign`
 * holds the port's half of the intent contract: it settles once, by a
 * deadline, in our words. This is the screen's half: from the tap until that
 * outcome, the person reads what is being waited on (`said`) and, for a wait
 * that can run long, has a way to stop waiting (`letGo`).
 *
 * A `Waiting` is made only here, so a long wait cannot be written without a
 * way out: `waiting` takes one, and `briefWait`, the only way to say none,
 * refuses a deadline over `BRIEF_WAIT_MS`. `<WaitingNotice>`
 * (`@some-ui/shared`) is the one surface that says it.
 *
 * `Intent`'s `working` arm (`./intent.ts`) says that an effect is under way;
 * a `Waiting` is what the screen says during it, and how to stop. A surface
 * whose intent is `working` on a foreign call should render one for that
 * arm. WT1 counts the phone files that disable a control with no notice
 * (`scripts/waits.allowlist`); #3972 tracks the rest.
 *
 * - WT1: a phone control disabled while a tap waits sits in a file that
 *   renders `<WaitingNotice>`; held as a count by `pnpm check:waits`, over
 *   the surfaces the declaration names.
 */

/** The longest wait that may offer no way out: the person waits it through. */
export const BRIEF_WAIT_MS = 10_000

declare const WAITING: unique symbol

/** What the screen says while a tap waits, and how the person stops waiting. */
export type Waiting = {
  /** What is being waited on, in the person's terms: "Asking Android…". */
  readonly said: string
  /**
   * Stops waiting: the caller abandons the call and the screen returns to
   * where it was. Null only for a wait of at most `BRIEF_WAIT_MS`.
   */
  readonly letGo: (() => void) | null
  readonly [WAITING]: true
}

/**
 * Brands a plain record. The one assertion: the symbol is declared only for
 * the type, so nothing outside this module can write the brand.
 */
function brand(said: string, letGo: (() => void) | null): Waiting {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- the brand is a type-only symbol; this module is its one constructor.
  return { said, letGo } as Waiting
}

/** A wait the person can stop: any deadline. */
export function waiting(said: string, letGo: () => void): Waiting {
  return brand(said, letGo)
}

/**
 * A wait with no way out, for a call whose deadline (the one it hands
 * `callForeign`) is at most `BRIEF_WAIT_MS`. Throws for a longer one: that
 * wait needs `waiting` and a way out.
 */
export function briefWait(said: string, deadlineMs: number): Waiting {
  if (!(deadlineMs > 0 && deadlineMs <= BRIEF_WAIT_MS))
    throw new RangeError(
      `briefWait: a ${String(deadlineMs)} ms wait needs a way out (waiting(said, letGo)); only a wait of at most ${String(BRIEF_WAIT_MS)} ms may offer none`
    )
  return brand(said, null)
}
