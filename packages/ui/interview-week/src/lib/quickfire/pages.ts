/**
 * The documentation pages a run reads (#4474), each asked for once: several
 * quotes rest on one page, and a site asked too often answers with a check
 * for bots instead, as react.dev and nextjs.org have. Such an answer isn't
 * the page and says nothing of a card, so it is never read as one, and
 * nothing here tries to get past it.
 */
import type { Proving } from "@interview-week/lib/quickfire/finish"

/** How long to leave a site before each try, in milliseconds. */
const TRIES = [0, 3_000] as const

/** How a site marks an answer that is a check for bots: Vercel's and Cloudflare's. */
const CHECKS = ["x-vercel-mitigated", "cf-mitigated"] as const

/** A site's word that it has no page at an address, which asking again won't change. */
const GONE: ReadonlySet<number> = new Set([404, 410])

type Page = Awaited<ReturnType<Proving["page"]>>

/** Reads pages through `ask`, each address once, its answer kept for the run. */
export function pageReader(
  ask: (url: string) => Promise<Response>,
  wait: (ms: number) => Promise<unknown>
): Proving["page"] {
  const read = async (url: string): Promise<Page> => {
    let why = ""
    for (const ms of TRIES) {
      await wait(ms)
      try {
        const response = await ask(url)
        if (CHECKS.some((name) => response.headers.has(name)))
          why = "the site answered with a check for bots"
        else if (response.ok)
          return { ok: true, html: await response.text(), at: response.url }
        else {
          why = `it answered ${response.status}`
          if (GONE.has(response.status)) return { ok: false, why, isGone: true }
        }
      } catch (error) {
        const cause = error instanceof Error ? (error.cause ?? error) : error
        why = cause instanceof Error ? cause.message : String(cause)
      }
    }
    return { ok: false, why }
  }
  const kept = new Map<string, Promise<Page>>()
  return (address) => {
    // A page is the same whichever of its headings a link opens on.
    const [url = address] = address.split("#")
    const page = kept.get(url) ?? read(url)
    kept.set(url, page)
    return page
  }
}
