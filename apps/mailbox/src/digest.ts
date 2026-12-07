/** SHA-256 digests: made, written as hex, and compared in constant time. */

export async function sha256(data: string | Uint8Array): Promise<Uint8Array> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
}

export function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    ""
  )
}

/**
 * Compares two digests without stopping at the first difference. Tokens are
 * hashed first, so what is compared is always 32 bytes, whatever the token's
 * length. (`crypto.subtle.timingSafeEqual` is Workers-only, so it is not used.)
 */
export function sameDigest(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let difference = 0
  for (const [index, byte] of a.entries()) {
    difference |= byte ^ (b.at(index) ?? 0)
  }
  return difference === 0
}
