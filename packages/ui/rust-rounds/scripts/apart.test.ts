// @vitest-environment node
import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { apart } from "./apart"

/**
 * PA1 (paulgsc/some-ui#4116). Run as root, as the routine is: `pnpm test:apart`,
 * which CI runs. As anyone else, only the refusal can be shown.
 */
const root = process.getuid?.() === 0

/** Every environment a process can see: its own, and each one in `/proc`. */
const LOOK = `env; cat /proc/[0-9]*/environ /proc/[0-9]*/task/*/environ 2>/dev/null | tr '\\0' '\\n'`
const HELD = "RUST_ROUNDS_MADE_UP=held-by-the-routine"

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
    const child = spawnSync("bash", ["-c", LOOK], { encoding: "utf8" })
    expect(child.stdout).toContain(HELD)
    const seen = await said(LOOK)
    expect(seen).toContain("PATH=")
    expect(seen).not.toContain("RUST_ROUNDS_MADE_UP")
  })

  it("can't uncover the routine's /proc, home or /tmp, or become root again", async () => {
    const seen = await said(
      `for over in /proc /tmp "$HOME"; do umount -l "$over" && echo uncovered; done
       nsenter -t 1 -m -p true && echo entered
       unshare --mount true && echo unshared
       sudo -n true && echo sudo
       grep -E '^(Uid|CapPrm|CapBnd|NoNewPrivs):' /proc/self/status
       ${LOOK}`
    )
    expect(seen).not.toMatch(/uncovered|entered|unshared|sudo\n/)
    expect(seen).not.toContain("RUST_ROUNDS_MADE_UP")
    expect(seen).toMatch(/^Uid:\s+65534\s+65534\s+65534\s+65534$/m)
    expect(seen).toMatch(/^CapPrm:\s+0+$/m)
    expect(seen).toMatch(/^CapBnd:\s+0+$/m)
    expect(seen).toMatch(/^NoNewPrivs:\s+1$/m)
  })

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
    await apart(({ run }) => {
      expect(run(["bash", "-c", "echo out; echo err >&2; exit 7"], 20)).toEqual(
        {
          status: 7,
          stopped: null,
          stdout: "out\n",
          stderr: "err\n",
        }
      )
      expect(
        run(["bash", "-c", "setsid sleep 987 & sleep 987"], 1)
      ).toMatchObject({ status: null, stopped: "time" })
    })
    const left = spawnSync(
      "bash",
      ["-c", `cat /proc/[0-9]*/cmdline 2>/dev/null | tr '\\0' ' '`],
      { encoding: "utf8" }
    )
    expect(left.stdout).toContain("cat ")
    expect(left.stdout).not.toContain("sleep 987 ")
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
