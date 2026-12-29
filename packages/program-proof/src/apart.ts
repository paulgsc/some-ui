/**
 * Runs a program the routine was given (a ticket's program, an academy
 * starter, a what-if's command) where the routine's own environment is out
 * of reach (paulgsc/some-ui#4116, C2761). What a program prints goes into the
 * week, and so to the mailbox, a third party; the routine's environment holds
 * the mailbox's token. A compile goes through here too, since `env!` and
 * `include_str!` read at compile time.
 *
 * PA1: a program run here reads no variable the routine holds, except the
 * ones `programEnv` names. `apart.test.ts` proves it as root, which is how the
 * routine runs and how CI runs that file (`test:apart`).
 *
 * That needs root. Where it can't be had, nothing runs and the command stops,
 * saying so. The network stays shared, since a what-if installs what it
 * needs, and so does any file outside the routine's home and `/tmp` that
 * every user may read.
 */
import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"

import { CERTIFICATES, programEnv } from "./program-env"

/** Nothing was run, and no program is to blame: why, for a person to put right. */
export class NothingRun extends Error {
  constructor(lines: ReadonlyArray<string>) {
    super(lines.filter((line) => line !== "").join("\n"))
  }
}

/**
 * The first process of the program's own tree, still root: it covers the
 * routine's home and `/tmp` with the box's, says `ready` on descriptor 3,
 * then runs the program as `nobody` and ends as it did.
 *
 * The box is the program's before anything of the routine's is mounted in it,
 * so the `chown` never reaches a real toolchain. Its home is new for each
 * run: root writes nowhere a program has been, so no link left there can
 * lead a write out of the box. The mounts are this process's own and end
 * with it.
 */
const COVER = `
set -e
box=$1 home=$2 rustup=$3 certificates=$4
shift 4
rm -rf "$box/home"
mkdir -p "$box/home/.cargo/bin" "$box/home/.rustup/toolchains"
if [ -e "$rustup/settings.toml" ]; then cp "$rustup/settings.toml" "$box/home/.rustup/"; fi
chown -hR nobody: "$box/home" "$box/tmp"
if [ -d "$home/.cargo/bin" ]; then mount --bind "$home/.cargo/bin" "$box/home/.cargo/bin"; fi
for from in "$rustup"/toolchains/*; do
  if [ ! -d "$from" ]; then continue; fi
  to=$box/home/.rustup/toolchains/\${from##*/}
  mkdir -p "$to"
  mount --bind "$from" "$to"
done
while IFS= read -r from; do
  case $from in "$home"/*) ;; *) continue ;; esac
  to=$box/home/\${from#"$home"/}
  mkdir -p "$(dirname "$to")"
  : >>"$to"
  mount --bind "$from" "$to"
done <<<"$certificates"
mount --rbind "$box/home" "$home"
mount --bind "$box/tmp" /tmp
cd /tmp/work
as_nobody=(setpriv --reuid=nobody --regid="$(id -g nobody)" --clear-groups
  --no-new-privs --bounding-set=-all --)
"\${as_nobody[@]}" true
echo ready >&3
exec 3>&-
status=0
# The shell's own word on a program ended by a signal is no output of its.
{ "\${as_nobody[@]}" "$@" 2>&4 4>&-; } 4>&2 2>/dev/null || status=$?
exit "$status"
`

/** How a program ended, and what it printed. */
type Ended = {
  /** Its exit status, or null when it was stopped. */
  readonly status: number | null
  /** What stopped it: its time, or more output than is kept. */
  readonly stopped: "time" | "output" | null
  readonly stdout: string
  readonly stderr: string
}

export type Apart = {
  /** The folder a program starts in, as the routine fills it: `/tmp/work` to the program. */
  readonly work: string
  /** Runs `command` in `work`, stopped with all it started after `seconds`. */
  readonly run: (command: ReadonlyArray<string>, seconds: number) => Ended
}

/** Gives `job` a box of its own to run programs in, taken away once done. */
export async function apart<T>(
  job: (box: Apart) => T | Promise<T>
): Promise<T> {
  const box = await mkdtemp(join(tmpdir(), "rust-apart-"))
  const work = join(box, "tmp", "work")
  try {
    await mkdir(work, { recursive: true })
    return await job({
      work,
      run: (command, seconds) => runIn(box, command, seconds),
    })
  } finally {
    await rm(box, { recursive: true, force: true })
  }
}

function runIn(
  box: string,
  command: ReadonlyArray<string>,
  seconds: number
): Ended {
  const home = homedir()
  const env = programEnv(process.env)
  const ran = spawnSync(
    "unshare",
    [
      "--mount",
      "--pid",
      "--ipc",
      "--fork",
      "--kill-child",
      "--mount-proc",
      "bash",
      "-c",
      COVER,
      "cover",
      box,
      home,
      process.env.RUSTUP_HOME ?? join(home, ".rustup"),
      CERTIFICATES.flatMap((name) => env[name] ?? [])
        .filter((path) => existsSync(path))
        .join("\n"),
      ...command,
    ],
    {
      encoding: "utf8",
      env: { ...env, HOME: home, USER: "nobody", TMPDIR: "/tmp" },
      input: "",
      killSignal: "SIGKILL",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe", "pipe"],
      timeout: seconds * 1000,
    }
  )
  const error =
    ran.error !== undefined && "code" in ran.error ? ran.error.code : null
  const stopped =
    error === "ETIMEDOUT" ? "time" : error === "ENOBUFS" ? "output" : null
  // `unshare` itself missing leaves an error and no output at all.
  const missing = ran.error !== undefined && stopped === null
  if (missing || ran.output[3] !== "ready\n")
    throw new NothingRun([
      "nothing was run: a program can't be kept from the routine's own environment here",
      "that takes root, and unshare and setpriv (util-linux); what stopped it:",
      missing ? String(ran.error) : ran.stderr.trim(),
    ])
  return {
    status: ran.status,
    stopped,
    stdout: ran.stdout,
    stderr: ran.stderr,
  }
}
