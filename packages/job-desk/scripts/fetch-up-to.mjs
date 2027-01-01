const TIMEOUT_MS = 15_000

/**
 * One GET, its body read to `max` bytes as they are unpacked and no further, so
 * a small answer that unpacks to gigabytes is dropped. `isWhole` fails one
 * longer than that, where part of it would be no use.
 */
export async function fetchUpTo(
  url,
  { redirect, max, isWhole = false, ms = TIMEOUT_MS }
) {
  const answer = await fetch(url, {
    redirect,
    signal: AbortSignal.timeout(ms),
  })
  const chunks = []
  let left = max
  for await (const chunk of answer.body ?? []) {
    chunks.push(chunk.subarray(0, left))
    if (chunk.length > left) {
      if (isWhole) throw new Error(`it is longer than ${max} bytes`)
      break
    }
    left -= chunk.length
  }
  return {
    status: answer.status,
    body: Buffer.concat(chunks).toString("utf8"),
    location: answer.headers.get("location"),
  }
}
