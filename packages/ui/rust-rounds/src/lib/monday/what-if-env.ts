/**
 * The environment a what-if's command runs in (RR38, #4060, C2612). Its
 * output goes into the week, and so to the mailbox, a third party: so its
 * environment holds only what a build needs, by exact name, and no
 * credential. That is the environment's promise only: the command runs as
 * the routine's user, so any file the routine can read it can read too,
 * the routine's own environment under `/proc` included. It is the
 * routine's own text, and this guards against what an accidental dump of
 * the environment would show, never against a command written to look.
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

/** Variables a build needs, by exact name: where the tools are, the proxy, its certificates, the caches. */
const KEPT = [
  "PATH",
  "HOME",
  "USER",
  "LANG",
  "TMPDIR",
  "NODE_EXTRA_CA_CERTS",
  "NODE_OPTIONS",
  "PNPM_HOME",
  "NPM_CONFIG_CAFILE",
  "CURL_CA_BUNDLE",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "GIT_SSL_CAINFO",
  "CARGO_HOME",
  "CARGO_HTTP_CAINFO",
  "CARGO_TARGET_DIR",
  "RUSTUP_HOME",
  "RUSTUP_TOOLCHAIN",
  "XDG_CACHE_HOME",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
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

/** The environment of a what-if's command, from the routine's `env`. */
export function whatIfEnv(env: Env): Env {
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
