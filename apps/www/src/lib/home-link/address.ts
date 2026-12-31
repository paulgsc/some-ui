/**
 * What a person types to pair, read strictly: an `https:` address (a bare
 * host becomes one, `http://` is refused, since the pairing's credential
 * travels over https only; LA22), and a code read the way the server reads
 * it (Crockford base32: case, spaces and dashes ignored, `I`/`L` as `1`,
 * `O` as `0`).
 */
import { homeApiBase } from "@/lib/device-backend/home-sync"
import { FILE_HOST_API_PATH } from "@/lib/file-host-config"

/** Where the phone is paired to: the API base, and the host to show. */
export type HomeAddress = { base: string; host: string }

export type AddressProblem = "empty" | "not-https" | "invalid"

/**
 * `file-host.home.example`, `https://host/api/file-host`, or a full
 * `.../api/v1`, as the API base (`homeApiBase`, the sync's own reading).
 * Never `http:`.
 */
export function pairingAddress(input: string): HomeAddress | AddressProblem {
  const typed = input.trim()
  if (typed === "") return "empty"
  let url: URL
  try {
    url = new URL(
      /^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`
    )
  } catch {
    return "invalid"
  }
  if (url.protocol !== "https:") return "not-https"
  return { base: homeApiBase(`${url.origin}${url.pathname}`), host: url.host }
}

/**
 * A stored base as the address to type again (SIGNIN3's Pair again): its
 * scheme, host and any path a proxy serves home under, without the API's
 * own path, which `pairingAddress` adds back.
 */
export function addressOf(base: string): string {
  return base.replace(/\/api\/v1\/?$/, "")
}

/** Home's own name on its proxy, with the API at its root: what is after it is home's domain. */
const HOME_ITSELF = /^https:\/\/file-host\.([^/:]+)\/api\/v1$/

/**
 * A page of home's web app, from the paired base (C1163, C3143). A phone pairs
 * with either address home answers at: the web app's own origin plus the path
 * its proxy serves home under, or home itself at `file-host.`, beside which the
 * same proxy serves the web app at `www.` (as `grafanaBeside` finds Grafana).
 * `null` for any other base (home's port, another name), whose web app the
 * phone can't know, and for any but https.
 */
export function homeWebPage(base: string, path: `/${string}`): string | null {
  const trimmed = base.replace(/\/+$/, "")
  const domain = HOME_ITSELF.exec(trimmed)?.[1]
  if (domain !== undefined) return `https://www.${domain}${path}`
  const served = FILE_HOST_API_PATH
  if (!trimmed.startsWith("https://") || !trimmed.endsWith(served)) return null
  return `${trimmed.slice(0, -served.length)}${path}`
}

/** The host of a stored base, for every line that says where data goes. */
export function hostOf(base: string): string {
  return new URL(base).host
}

const CROCKFORD = /^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/

/** The code as the server reads it, or `null` while it cannot be one. */
export function typedCode(text: string): string | null {
  const code = text
    .replace(/[\s-]/g, "")
    .toUpperCase()
    .replace(/[IL]/g, "1")
    .replace(/O/g, "0")
  return CROCKFORD.test(code) ? code : null
}
