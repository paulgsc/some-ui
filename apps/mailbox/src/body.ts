/**
 * The body of a put, read up to `MAX_BODY_BYTES` and checked as every put is:
 * a name its folder takes, JSON under the kind's schema, past the kind's own
 * refusal, and its SHA-256.
 */

import { refuse } from "./answer"
import { hex, sha256 } from "./digest"
import type { FolderRules } from "./folders"
import { kindOf } from "./folders"
import { isRecord } from "./shape-checks"

/** Most bytes one item may hold, far above any real file (README, "What a put must satisfy"); D1's row cap is 2 MB. */
export const MAX_BODY_BYTES = 1_048_576

function isJsonType(contentType: string | null): boolean {
  const mediaType = contentType?.split(";").at(0)?.trim().toLowerCase()
  return mediaType === "application/json"
}

/** The body's bytes, or `null` as soon as it is past `cap`. */
async function readCapped(
  body: ReadableStream<Uint8Array> | null,
  cap: number
): Promise<Uint8Array | null> {
  if (body === null) return new Uint8Array(0)
  const reader = body.getReader()
  const chunks: Array<Uint8Array> = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > cap) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

function parseJson(
  bytes: Uint8Array
):
  | { readonly ok: true; readonly value: unknown; readonly text: string }
  | { readonly ok: false } {
  try {
    // A byte-order mark stays in the text, where JSON.parse refuses it: the
    // stored bytes are exactly what was sent.
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(bytes)
    return { ok: true, value: JSON.parse(text), text }
  } catch {
    return { ok: false }
  }
}

type Body = { readonly bytes: Uint8Array; readonly sha256: string }

/** The bytes of a put, read up to `cap`, or the refusal. */
async function cappedBody(
  request: Request,
  cap: number
): Promise<Uint8Array | Response> {
  // The declared length refuses before a byte is read; the capped read below
  // covers a body that declares nothing or lies.
  const declared = request.headers.get("content-length")
  if (declared !== null && Number(declared) > cap) {
    return refuse(413, "too_big")
  }
  let bytes: Uint8Array | null
  try {
    bytes = await readCapped(request.body, cap)
  } catch {
    return refuse(422, "the body could not be read")
  }
  if (bytes === null) return refuse(413, "too_big")
  return bytes
}

/** The body of a put, checked as every put is, or the refusal. */
export async function bodyOf(
  request: Request,
  rules: FolderRules,
  name: string
): Promise<Body | Response> {
  const kind = kindOf(rules, name)
  if (kind === null) {
    return refuse(422, "the name does not fit this folder")
  }
  if (!isJsonType(request.headers.get("content-type"))) {
    return refuse(422, "the content type must be application/json")
  }
  const bytes = await cappedBody(request, MAX_BODY_BYTES)
  if (bytes instanceof Response) return bytes

  const parsed = parseJson(bytes)
  if (!parsed.ok) return refuse(422, "the body is not JSON")
  const schemas: ReadonlyArray<string> =
    typeof kind.schema === "string" ? [kind.schema] : kind.schema
  if (
    !isRecord(parsed.value) ||
    typeof parsed.value.schema !== "string" ||
    !schemas.includes(parsed.value.schema)
  ) {
    return refuse(422, `the body's schema must be ${schemas.join(" or ")}`)
  }
  const refusal = kind.refuses?.(parsed.value, parsed.text, name) ?? null
  if (refusal !== null) return refuse(422, refusal)
  return { bytes, sha256: hex(await sha256(bytes)) }
}
