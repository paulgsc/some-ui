/**
 * The files of paulgsc/testing the tests read at a pinned commit, since data
 * lives there and not here: the call's weeks. They come from GitHub's host of
 * raw files, which now and then answers 503, or 429 when it is busy.
 *
 * Under CI a file that can't be read throws, never a skip that proved
 * nothing, and it is asked for as RDL1 says
 * (`packages/ui/resume/scripts/download.mjs`, whose rule this is; that one
 * runs in the résumé's image with no package beside it, so it can't be
 * shared). Anywhere else it is asked for once, and null says to skip.
 */

const ATTEMPTS = 3
const BACKOFF_MS = 1_000
/** After a 429, which asks to be asked later: 15 s, then 30 s. */
const BUSY_BACKOFF_MS = 15_000
/** The longest one ask may take. */
const ASK_MS = 10_000

/** A limit for the hook or test that reads one: every ask, and every wait. */
export const PINNED_LIMIT_MS = 90_000

/** The week of 2026-10-30, whose call is rendered whole (CV1). */
export const OCT_30_WEEK =
  "https://raw.githubusercontent.com/paulgsc/testing/aecb9131591e1ee443f34caff32ae564af569844/call/2026-10-30.json"

/** The week of 2026-11-06 (#2918), the first captioned week too long for the call's frame. */
export const NOV_6_WEEK =
  "https://raw.githubusercontent.com/paulgsc/testing/85b89d83a67eff2ffd04c7198afd06e7b9c6d692/call/2026-11-06.json"

class Answered extends Error {
  constructor(
    url: string,
    readonly status: number
  ) {
    super(`${url}: ${String(status)}`)
  }
}

async function ask(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(ASK_MS) })
  if (!response.ok) throw new Answered(url, response.status)
  // The body too: a connection can break off in the middle of it.
  return await response.text()
}

/** How long to wait before asking again after `error`; null when it is an answer. */
function waitAfter(error: unknown, attempt: number): number | null {
  const status = error instanceof Answered ? error.status : null
  if (status !== null && status < 500 && status !== 429) return null
  return (status === 429 ? BUSY_BACKOFF_MS : BACKOFF_MS) * 2 ** (attempt - 1)
}

async function text(url: string): Promise<string> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await ask(url)
    } catch (error) {
      const wait = waitAfter(error, attempt)
      if (wait === null) throw error
      if (attempt === ATTEMPTS)
        throw new Error(
          `${url} couldn't be read: ${String(error)} (gave up after ${String(attempt)} attempts)`,
          { cause: error }
        )
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
}

/** `url`'s JSON, or null where it can't be read outside CI. */
export async function readPinned(url: string): Promise<unknown> {
  const isCI = Boolean(process.env["CI"])
  try {
    const json: unknown = JSON.parse(await (isCI ? text(url) : ask(url)))
    return json
  } catch (error) {
    if (isCI) throw error
    return null
  }
}
