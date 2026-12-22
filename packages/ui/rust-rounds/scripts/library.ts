/**
 * What the week's readings are held to (RR39, paulgsc/some-ui#4153), read for
 * `finish` and `fold`: each source page as it answers now, and the chapters
 * Drive holds. It reads Drive with the service account, which can read the
 * readers' folder and create nothing; the routine puts the chapters there
 * with its Drive connector.
 */
import { createHash, createPrivateKey, createSign } from "node:crypto"
import { mkdir, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { setTimeout } from "node:timers/promises"
import { READINGS_FROM } from "@rust-rounds/lib/formats/week-id"
import type {
  Library,
  SourcePage,
  TicketReadings,
} from "@rust-rounds/lib/monday/reader"
import { NO_LIBRARY, chaptersOf, pagesOf } from "@rust-rounds/lib/monday/reader"
import { fail } from "@some-ui/video-render/node"
import { JSDOM } from "jsdom"
import { z } from "zod"

/**
 * `podcast/rust-rounds-readers` on the owner's Drive, by its id; null until
 * the folder is made (#4153), when only `--without-reader` runs.
 */
const READERS_FOLDER: string | null = null

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.readonly"
const TOKEN_URL = "https://oauth2.googleapis.com/token"

/** How long a source or Drive may take to answer. */
const ANSWER_MS = 30_000

/** How long to leave a source or Drive before asking again. */
const RETRY_MS = 3000

const ServiceAccountSchema = z.object({
  client_email: z.string(),
  private_key: z.string(),
})

const DriveListSchema = z.object({
  files: z.array(
    z.object({ id: z.string(), md5Checksum: z.string().optional() })
  ),
  nextPageToken: z.string().optional(),
})

const base64url = (value: unknown): string =>
  Buffer.from(JSON.stringify(value)).toString("base64url")

type Answer =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly why: string }

/** What `url` answers, asked once more when the first try got no answer or a busy one. */
async function ask(url: string, init: RequestInit = {}): Promise<Answer> {
  let why = ""
  for (const wait of [0, RETRY_MS]) {
    await setTimeout(wait)
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(ANSWER_MS),
      })
      if (response.ok) return { ok: true, text: await response.text() }
      why = `it answered ${response.status}`
      if (response.status !== 429 && response.status < 500) break
    } catch (error) {
      const cause = error instanceof Error ? (error.cause ?? error) : error
      why = cause instanceof Error ? cause.message : String(cause)
    }
  }
  return { ok: false, why }
}

/** Stops the run: the chapters can't be looked for. */
const noDrive = (why: string): never =>
  fail([
    `the week's chapters can't be found on Drive: ${why}. Run again with --without-reader, and say so in the summary`,
  ])

/** What Drive answers, read as JSON. */
async function askDrive(url: string, init: RequestInit): Promise<unknown> {
  const answer = await ask(url, init)
  return answer.ok ? JSON.parse(answer.text) : noDrive(answer.why)
}

/** The service account `key` holds. A key that isn't one is never quoted: its own error would print part of it. */
function accountOf(key: string): z.infer<typeof ServiceAccountSchema> {
  try {
    const account = ServiceAccountSchema.parse(
      JSON.parse(Buffer.from(key, "base64").toString("utf8"))
    )
    createPrivateKey(account.private_key)
    return account
  } catch {
    return noDrive("DRIVE_SA_KEY_B64 isn't a service account's key")
  }
}

/** An hour's read-only token for Drive, from the service account's key. */
async function driveToken(
  account: z.infer<typeof ServiceAccountSchema>
): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const claim = `${base64url({ alg: "RS256", typ: "JWT" })}.${base64url({
    iss: account.client_email,
    scope: DRIVE_SCOPE,
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  })}`
  const signature = createSign("RSA-SHA256")
    .update(claim)
    .sign(account.private_key, "base64url")
  const answer = await askDrive(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${claim}.${signature}`,
    }),
  })
  return z.object({ access_token: z.string() }).parse(answer).access_token
}

/** Each file in the readers' folder, its id by its bytes' MD5. */
async function readersOnDrive(): Promise<ReadonlyMap<string, string>> {
  const key = process.env["DRIVE_SA_KEY_B64"]
  if (READERS_FOLDER === null) return noDrive("their folder isn't made yet")
  if (key === undefined || key === "")
    return noDrive("DRIVE_SA_KEY_B64 isn't set")
  const token = await driveToken(accountOf(key))
  const held = new Map<string, string>()
  let page: string | undefined
  do {
    const listed = DriveListSchema.parse(
      await askDrive(
        `https://www.googleapis.com/drive/v3/files?${new URLSearchParams({
          q: `'${READERS_FOLDER}' in parents and trashed = false`,
          fields: "nextPageToken,files(id,md5Checksum)",
          pageSize: "1000",
          ...(page === undefined ? {} : { pageToken: page }),
        }).toString()}`,
        { headers: { authorization: `Bearer ${token}` } }
      )
    )
    for (const file of listed.files)
      if (file.md5Checksum !== undefined) held.set(file.md5Checksum, file.id)
    page = listed.nextPageToken
  } while (page !== undefined)
  return held
}

/** One page of a source, as it answers now. */
async function sourcePage(url: string): Promise<SourcePage> {
  const answer = await ask(url)
  // Read afresh each time: copying a passage takes the page's asides away.
  return answer.ok
    ? { kind: "page", read: () => new JSDOM(answer.text).window.document }
    : { kind: "no-answer", why: answer.why }
}

/**
 * The library for these tickets' readings, with each chapter written to
 * `<run>/reader` for the routine to put on Drive. `without` leaves Drive
 * alone, so each reading opens its source.
 */
export async function libraryFor(
  dir: string,
  tickets: ReadonlyArray<TicketReadings>,
  week: string | null,
  without: boolean
): Promise<Library> {
  const folder = join(dir, "reader")
  await rm(folder, { recursive: true, force: true })
  // `finish` refuses every reading of an earlier week: nothing to fetch.
  if (week === null || week < READINGS_FROM) return NO_LIBRARY
  const pages = pagesOf(tickets)
  if (pages.length === 0) return NO_LIBRARY
  const answered = new Map<string, SourcePage>()
  for (const url of pages) answered.set(url, await sourcePage(url))
  const page: Library["page"] = (url) =>
    answered.get(url) ?? NO_LIBRARY.page(url)
  await mkdir(folder)
  for (const { name, text } of chaptersOf(tickets, week, page))
    await writeFile(join(folder, name), text)
  const onDrive = without ? null : await readersOnDrive()
  return {
    page,
    onDrive: ({ text }): ReturnType<Library["onDrive"]> => {
      if (onDrive === null) return { kind: "without" }
      const id = onDrive.get(createHash("md5").update(text).digest("hex"))
      return id === undefined
        ? { kind: "missing" }
        : { kind: "held", url: `https://drive.google.com/file/d/${id}/view` }
    },
  }
}
