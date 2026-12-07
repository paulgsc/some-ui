/**
 * Which grant a request's bearer token presents, compared against every
 * role's secret in constant time, or `null`.
 *
 * - MB2: `ROLES` (`roles.ts`) is the one place a token is mapped to what it
 *   may do; this reads it and no other secret.
 * - MB3: no token reaches the repo or a log.
 */

import { sameDigest, sha256 } from "./digest"
import type { Grant, Tokens } from "./roles"
import { ROLES } from "./roles"

export async function authenticate(
  header: string | null,
  tokens: Tokens
): Promise<Grant | null> {
  const presented = header?.match(/^bearer (\S+)$/i)?.at(1)
  if (presented === undefined) return null
  // One secret set for two roles would hand one the other's rights.
  const grants: ReadonlyArray<Grant> = Object.values(ROLES)
  const set = grants
    .map((grant) => grant.token(tokens))
    .filter((token) => token !== undefined && token !== "")
  if (new Set(set).size !== set.length) return null
  const wanted = await sha256(presented)
  let found: Grant | null = null
  for (const grant of grants) {
    const token = grant.token(tokens)
    if (token === undefined || token === "") continue
    // Every role is compared, so the time does not say which one matched.
    const matches = sameDigest(wanted, await sha256(token))
    if (matches && found === null) found = grant
  }
  return found
}
