/**
 * What the week's readings are held to (RR39, paulgsc/some-ui#4153), read for
 * `finish` and `fold`: each source page as it answers now, and the chapters
 * Drive holds. It reads Drive with the service account, which can read the
 * readers' folder and create nothing; the routine puts the chapters there
 * with its Drive connector.
 */
import { createHash, createSign } from "node:crypto"
import { mkdir, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { READINGS_FROM } from "@rust-rounds/lib/formats/week-id"
import type { Library, SourcePage } from "@rust-rounds/lib/monday/reader"
import { NO_LIBRARY, readerOf } from "@rust-rounds/lib/monday/reader"
import { fail } from "@some-ui/video-render/node"
import { z } from "zod"

/** `Rust Rounds/readers` on the owner's Drive (the Drive SOP's section names it). */
const READERS_FOLDER = "FOLDER_ID"

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.readonly"
const TOKEN_URL = "https://oauth2.googleapis.com/token"

/** How long a source or Drive may take to answer. */
const ANSWER_MS = 30_000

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

/** An hour's read-only token for Drive, from the service account's key. */
async function driveToken(key: string): Promise<string> {
  const account = ServiceAccountSchema.parse(
    JSON.parse(Buffer.from(key, "base64").toString("utf8"))
  )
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
  const answer = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${claim}.${signature}`,
    }),
    signal: AbortSignal.timeout(ANSWER_MS),
  })
  if (!answer.ok)
    fail([`Drive gave the service account no token: ${answer.status}`])
  return z.object({ access_token: z.string() }).parse(await answer.json())
    .access_token
}

/** Each file in the readers' folder, its id by its bytes' MD5. */
async function readersOnDrive(): Promise<ReadonlyMap<string, string>> {
  const key = process.env["DRIVE_SA_KEY_B64"]
  if (key === undefined || key === "")
    fail([
      "DRIVE_SA_KEY_B64 isn't set, so the week's chapters can't be found on Drive: run again with --without-reader, and say so in the summary",
    ])
  const token = await driveToken(key)
  const held = new Map<string, string>()
  let page: string | undefined
  do {
    const answer = await fetch(
      `https://www.googleapis.com/drive/v3/files?${new URLSearchParams({
        q: `'${READERS_FOLDER}' in parents and trashed = false`,
        fields: "nextPageToken,files(id,md5Checksum)",
        pageSize: "1000",
        ...(page === undefined ? {} : { pageToken: page }),
      }).toString()}`,
      {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(ANSWER_MS),
      }
    )
    if (!answer.ok)
      fail([
        `Drive didn't list the readers' folder: ${answer.status}. Run again, or with --without-reader and say so in the summary`,
      ])
    const listed = DriveListSchema.parse(await answer.json())
    for (const file of listed.files)
      if (file.md5Checksum !== undefined) held.set(file.md5Checksum, file.id)
    page = listed.nextPageToken
  } while (page !== undefined)
  return held
}

/** One page of a source, as it answers now. */
async function sourcePage(url: string): Promise<SourcePage> {
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(ANSWER_MS) })
    return answer.ok
      ? { kind: "page", html: await answer.text() }
      : { kind: "no-answer", why: `it answered ${answer.status}` }
  } catch (cause) {
    return {
      kind: "no-answer",
      why: cause instanceof Error ? cause.message : String(cause),
    }
  }
}

/**
 * The library for these tickets' readings, with each chapter written to
 * `<run>/reader` for the routine to put on Drive. `without` leaves Drive
 * alone, so each reading opens its source.
 */
export async function libraryFor(
  dir: string,
  tickets: Parameters<typeof readerOf>[0],
  week: string | null,
  without: boolean
): Promise<Library> {
  const folder = join(dir, "reader")
  await rm(folder, { recursive: true, force: true })
  // `finish` refuses every reading of an earlier week: nothing to fetch.
  if (week === null || week < READINGS_FROM) return NO_LIBRARY
  const { pages, chapters } = readerOf(tickets, week)
  if (chapters.length === 0) return NO_LIBRARY
  await mkdir(folder)
  for (const { name, text } of chapters)
    await writeFile(join(folder, name), text)
  const answered = new Map<string, SourcePage>()
  for (const url of pages) answered.set(url, await sourcePage(url))
  const onDrive = without ? null : await readersOnDrive()
  return {
    page: (url) => answered.get(url) ?? NO_LIBRARY.page(url),
    onDrive: ({ text }): ReturnType<Library["onDrive"]> => {
      if (onDrive === null) return { kind: "without" }
      const id = onDrive.get(createHash("md5").update(text).digest("hex"))
      return id === undefined
        ? { kind: "missing" }
        : { kind: "held", url: `https://drive.google.com/file/d/${id}/view` }
    },
  }
}
