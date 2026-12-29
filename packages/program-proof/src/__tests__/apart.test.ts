// @vitest-environment node
import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { apart } from "@program-proof/apart"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

/**
 * PA1 (paulgsc/some-ui#4116). Run as root, as the routine is: `pnpm test:apart`,
 * which CI runs. As anyone else, only the refusal can be shown.
 */
const root = process.getuid?.() === 0

/**
 * How many environments a process can see hold the made-up variable: its own,
 * and each one in `/proc`. A count, so a failure never prints an environment.
 */
const COUNT = `cat /proc/[0-9]*/environ /proc/[0-9]*/task/*/environ 2>/dev/null | grep -zc '^RUST_ROUNDS_MADE_UP='; true`

/** Whether there is a rustc to compile with, as the routine has. */
const rustc = root && spawnSync("rustc", ["--version"]).status === 0

describe.runIf(root)("a program run apart (PA1)", () => {
  beforeEach(() => {
    vi.stubEnv("RUST_ROUNDS_MADE_UP", "held-by-the-routine")
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  /** What a shell command prints when run apart. */
  const said = (command: string): Promise<string> =>
    apart(({ run }) => run(["bash", "-c", command], 20).stdout)

  it("can't read a variable the routine holds, though the routine's own child can", async () => {
    const child = spawnSync("bash", ["-c", COUNT], { encoding: "utf8" })
    expect(Number(child.stdout)).toBeGreaterThan(0)
    expect(await said(COUNT)).toBe("0\n")
    expect(await said("printenv RUST_ROUNDS_MADE_UP; echo looked")).toBe(
      "looked\n"
    )
    // Its /proc is its own: the first process there is the one that made it.
    expect(await said("tr '\\0' '\\n' </proc/1/cmdline | grep -x cover")).toBe(
      "cover\n"
    )
  })

  it("can't uncover the routine's /proc, home or /tmp, or become root again", async () => {
    const seen = await said(
      `for over in /proc /tmp "$HOME"; do umount -l "$over" && echo uncovered; done
       nsenter -t 1 -m -p true && echo entered
       unshare --mount true && echo unshared
       sudo -n true && echo sudo
       grep -E '^(Uid|CapPrm|CapBnd|NoNewPrivs):' /proc/self/status
       ${COUNT}`
    )
    expect(seen).not.toMatch(/uncovered|entered|unshared|sudo\n/)
    expect(seen).toMatch(/^0$/m)
    expect(seen).toMatch(/^Uid:\s+65534\s+65534\s+65534\s+65534$/m)
    expect(seen).toMatch(/^CapPrm:\s+0+$/m)
    expect(seen).toMatch(/^CapBnd:\s+0+$/m)
    expect(seen).toMatch(/^NoNewPrivs:\s+1$/m)
  })

  it.runIf(rustc)(
    "can't compile one in either",
    async () => {
      await apart(async ({ work, run }) => {
        await writeFile(
          join(work, "main.rs"),
          'const _: () = assert!(option_env!("RUST_ROUNDS_MADE_UP").is_none());\nfn main() {}\n'
        )
        // Metadata alone, which needs no linker.
        const compiled = run(["rustc", "--emit=metadata", "main.rs"], 60)
        expect(compiled.status).toBe(0)
      })
    },
    60_000
  )

  it("sees a home and a /tmp of its own, and keeps its folder between runs", async () => {
    await apart(async ({ work, run }) => {
      await writeFile(join(work, "given"), "from the routine\n")
      const first = run(
        [
          "bash",
          "-c",
          `cat given; echo made >made; ls -A /tmp; stat -c %U /tmp "$HOME"`,
        ],
        20
      )
      expect(first.stdout).toBe("from the routine\nwork\nnobody\nnobody\n")
      expect(run(["cat", "made"], 20).stdout).toBe("made\n")
    })
  })

  it("ends as the program did, and stops all it started at its time", async () => {
    // A length of its own, so another run's sleep is never taken for this one's.
    const nap = String(100_000 + process.pid)
    await apart(({ run }) => {
      expect(run(["bash", "-c", "echo out; echo err >&2; exit 7"], 20)).toEqual(
        {
          status: 7,
          stopped: null,
          stdout: "out\n",
          stderr: "err\n",
        }
      )
      expect(run(["bash", "-c", "kill -ABRT $$"], 20)).toEqual({
        status: 134,
        stopped: null,
        stdout: "",
        stderr: "",
      })
      expect(
        run(["bash", "-c", `setsid sleep ${nap} & sleep ${nap}`], 1)
      ).toMatchObject({ status: null, stopped: "time" })
    })
    const left = spawnSync(
      "bash",
      ["-c", "cat /proc/[0-9]*/cmdline 2>/dev/null | tr '\\0' ' '"],
      { encoding: "utf8" }
    )
    expect(left.stdout.includes(`sleep ${nap} `)).toBe(false)
  })
})

describe("where a program can't be run apart", () => {
  it("runs nothing, and says so", async () => {
    const ran = join("/var/tmp", `rust-apart-ran-${String(process.pid)}`)
    if (root) vi.stubEnv("PATH", "/nowhere")
    await expect(apart(({ run }) => run(["touch", ran], 20))).rejects.toThrow(
      "nothing was run"
    )
    vi.unstubAllEnvs()
    expect(existsSync(ran)).toBe(false)
  })
})
