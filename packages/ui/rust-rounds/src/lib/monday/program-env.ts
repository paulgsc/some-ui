/**
 * The environment every program the routine runs is given (RR38, #4060,
 * C2612; #4116, C2761): only what a build needs, by exact name, and no
 * credential. What keeps the routine's own environment out of its reach is
 * the runner's (`scripts/apart.ts`), which also sets its home and `/tmp`.
 *
 * An allowlist of exact names, not a denylist of patterns: a credential
 * under a name nobody foresaw (`FOO_KEY_B64`) is left out because it isn't
 * listed, not kept because no pattern caught it. A name a build needs and
 * this list lacks breaks the run: `finish` refuses it when the what-if was
 * said to pass; when it was said to fail, the routine reads the tail and
 * holds it to the question (ROUTINE.md). Either way the routine names the
 * missing setting in its summary, for a session to add here. Values
 * that can carry a password in themselves (a proxy's URL, a git URL
 * rewrite) are kept only with no user information in them.
 */

/**
 * An environment, as a process holds it: names and their values. Plain, so
 * this module reads in a build with no Node types.
 */
type Env = Readonly<Record<string, string | undefined>>

/** Variables naming a file of certificates, which the runner shows the program when it is under its home. */
export const CERTIFICATES = [
  "NODE_EXTRA_CA_CERTS",
  "NPM_CONFIG_CAFILE",
  "CURL_CA_BUNDLE",
  "SSL_CERT_FILE",
  "GIT_SSL_CAINFO",
  "CARGO_HTTP_CAINFO",
] as const

/** Variables a build needs, by exact name: where the tools are, the proxy, its certificates. */
const KEPT = [
  ...CERTIFICATES,
  "PATH",
  "LANG",
  "NODE_OPTIONS",
  "SSL_CERT_DIR",
  "RUSTUP_TOOLCHAIN",
  "HTTPS_PROXY",
  "HTTP_PROXY",
  "NO_PROXY",
  "https_proxy",
  "http_proxy",
  "no_proxy",
] as const

/** Whether `value` holds a URL with user information (`scheme://user:pass@host`). */
const carriesUser = (value: string): boolean =>
  /[a-z][a-z0-9+.-]*:\/\/[^/?#\s]*@/i.test(value)

/**
 * Git's settings from the environment (`GIT_CONFIG_COUNT` and its pairs),
 * renumbered: only URL rewrites (`url.<base>.insteadOf`, which route
 * GitHub through the proxy), and only those with no user information.
 */
function gitConfigOf(env: Env): Env {
  const count = Number(env.GIT_CONFIG_COUNT ?? "0")
  const pairs: Array<[string, string]> = []
  for (let i = 0; Number.isInteger(count) && i < count; i += 1) {
    const key = env[`GIT_CONFIG_KEY_${String(i)}`]
    const value = env[`GIT_CONFIG_VALUE_${String(i)}`]
    if (key === undefined || value === undefined) continue
    if (!/^url\..+\.(push)?insteadof$/i.test(key)) continue
    if (carriesUser(key) || carriesUser(value)) continue
    pairs.push([key, value])
  }
  return {
    GIT_CONFIG_COUNT: String(pairs.length),
    ...Object.fromEntries(
      pairs.flatMap(([key, value], i) => [
        [`GIT_CONFIG_KEY_${String(i)}`, key],
        [`GIT_CONFIG_VALUE_${String(i)}`, value],
      ])
    ),
  }
}

/** The environment of a program, from the routine's `env`. */
export function programEnv(env: Env): Env {
  return {
    ...gitConfigOf(env),
    ...Object.fromEntries(
      KEPT.flatMap((name) => {
        const value = env[name]
        return value === undefined || carriesUser(value) ? [] : [[name, value]]
      })
    ),
    CI: "1",
    RUST_BACKTRACE: "0",
  }
}
