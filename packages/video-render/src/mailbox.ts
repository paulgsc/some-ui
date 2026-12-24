/**
 * The routines' reads and puts on the Jobs mailbox (`apps/mailbox`, README,
 * "The API"), over a `fetch` each is handed, so tests run them against a fake
 * and nothing a test writes reaches the live mailbox (MB1). Rust Rounds'
 * Monday routine (RR18, paulgsc/some-ui#2693) and the interview week's
 * (IW4, #2935) both read and put through these.
 *
 * A listing is `{"items":[{"seq","name","sha256",…}]}`, oldest first, paged
 * by `after`; an item's bytes are checked against the listing's `sha256`; a
 * put answers `201` (added) or `200` (the same bytes were already there).
 */
import { isRecord, sha256Hex } from "@some-ui/core-utils"

/** A transcript's name in the `transcript` folder: `transcript-<note>-<n>.json`. */
const TRANSCRIPT_NAME = /^transcript-(.+)-([1-9]\d{0,18})\.json$/

/**
 * The note and number a transcript's name carries, or null for any other
 * name. A better model's transcript of a note goes under a higher `<n>`.
 */
export function transcriptName(
  name: string
): { readonly note: string; readonly n: bigint } | null {
  const [, note, n] = TRANSCRIPT_NAME.exec(name) ?? []
  return note === undefined || n === undefined ? null : { note, n: BigInt(n) }
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>

export type Mailbox = {
  readonly url: string
  readonly token: string
  readonly fetch: Fetch
}

export type Listed = {
  readonly seq: number
  readonly name: string
  readonly sha256: string
  /** When it was put, as the mailbox's clock had it. */
  readonly putAt?: string
}

const PAGE = 50

function auth(
  mailbox: Mailbox,
  extra: Record<string, string> = {}
): RequestInit {
  return { headers: { Authorization: `Bearer ${mailbox.token}`, ...extra } }
}

/** Every item in `folder`, oldest first: the live ones, or those it has archived. */
export async function list(
  mailbox: Mailbox,
  folder: string,
  which: "items" | "archived" = "items"
): Promise<Array<Listed>> {
  const items: Array<Listed> = []
  let after = 0
  for (;;) {
    const response = await mailbox.fetch(
      `${mailbox.url}/v1/${folder}/${which}?after=${after}&limit=${PAGE}`,
      auth(mailbox)
    )
    if (response.status !== 200) {
      throw new Error(
        `the mailbox's ${folder} listing answered ${response.status}`
      )
    }
    const body: unknown = await response.json()
    const page = isRecord(body) && Array.isArray(body.items) ? body.items : null
    if (page === null)
      throw new Error(`the mailbox's ${folder} listing isn't a listing`)
    if (page.length === 0) return items
    for (const item of page) {
      if (
        !isRecord(item) ||
        typeof item.seq !== "number" ||
        typeof item.name !== "string" ||
        typeof item.sha256 !== "string"
      ) {
        throw new Error(
          `the mailbox's ${folder} listing holds an item it can't read`
        )
      }
      items.push({
        seq: item.seq,
        name: item.name,
        sha256: item.sha256,
        ...(typeof item.putAt === "string" ? { putAt: item.putAt } : {}),
      })
      after = Math.max(after, item.seq)
    }
  }
}

/**
 * The newest of `items` whose name `named` matches: the greatest, since each
 * carries the moment it was put, or `null` with none.
 */
export function newestNamed(
  items: ReadonlyArray<Listed>,
  named: RegExp
): Listed | null {
  return items.reduce<Listed | null>(
    (newest, item) =>
      named.test(item.name) && (newest === null || item.name > newest.name)
        ? item
        : newest,
    null
  )
}

/** One item's body, parsed, once its bytes match the listing's sum. */
export async function get(
  mailbox: Mailbox,
  folder: string,
  item: Listed
): Promise<unknown> {
  const response = await mailbox.fetch(
    `${mailbox.url}/v1/${folder}/items/${encodeURIComponent(item.name)}`,
    auth(mailbox)
  )
  if (response.status !== 200) {
    throw new Error(`${folder}/${item.name} answered ${response.status}`)
  }
  const bytes = await response.arrayBuffer()
  if ((await sha256Hex(bytes)) !== item.sha256) {
    throw new Error(`${folder}/${item.name}'s bytes don't match the listing`)
  }
  const body: unknown = JSON.parse(new TextDecoder().decode(bytes))
  return body
}

/** Puts `body` as `folder/name`; the answer's status and its text. */
export async function put(
  mailbox: Mailbox,
  folder: string,
  name: string,
  body: unknown
): Promise<{ status: number; text: string }> {
  const response = await mailbox.fetch(
    `${mailbox.url}/v1/${folder}/items/${encodeURIComponent(name)}`,
    {
      method: "PUT",
      body: `${JSON.stringify(body, null, 2)}\n`,
      ...auth(mailbox, { "Content-Type": "application/json" }),
    }
  )
  return { status: response.status, text: await response.text() }
}
