/**
 * Stops waiting on a call when the person lets it go (C2456), without
 * stopping the call: what it does late stays the caller's to settle, as
 * the home link's pairing signs out a session home makes after a let go
 * (`lib/home-link/runtime`), and a share keeps its folder until its sheet
 * has ended (`lib/share-files`).
 */

/** What `unlessLetGo` settles with when the signal aborts first. */
export const LET_GO: unique symbol = Symbol("let go")

/**
 * `work`'s value, or `LET_GO` once `signal` aborts first (at once if it
 * already has). Rejects as `work` does when it settles first.
 */
export function unlessLetGo<T>(
  work: Promise<T>,
  signal: AbortSignal | undefined
): Promise<T | typeof LET_GO> {
  if (signal === undefined) return work
  if (signal.aborted) return Promise.resolve(LET_GO)
  return new Promise((resolve, reject) => {
    const letGo = (): void => {
      resolve(LET_GO)
    }
    signal.addEventListener("abort", letGo, { once: true })
    work.then(
      (value) => {
        signal.removeEventListener("abort", letGo)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener("abort", letGo)
        reject(error)
      }
    )
  })
}

/** Whether the person has let go, read afresh after each wait. */
export const letGoNow = (signal: AbortSignal | undefined): boolean =>
  signal?.aborted === true

/** A call the person let go of before it was sent; it sent nothing. */
export class LetGoError extends Error {
  constructor() {
    super("let go before it was sent")
    this.name = "LetGoError"
  }
}
