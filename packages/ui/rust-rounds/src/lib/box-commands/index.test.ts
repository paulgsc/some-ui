import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { BoxCommand } from "@rust-rounds/lib/box-commands"
import { boxCommands, shellQuoted } from "@rust-rounds/lib/box-commands"
import {
  COMMANDS_IDLE,
  commandsRuntime,
  stepCommands,
} from "@rust-rounds/lib/box-commands/runtime"
import { describe, expect, it } from "vitest"

/** Runs `command` in bash with Vim and rustc stood in for, under `cache`; prints what was opened. */
function paste(command: string, cache: string): string {
  return execFileSync(
    "bash",
    [
      "-c",
      [
        'vim() { echo "vim $* in $PWD"; [ -z "$2" ] || cat "$2"; }',
        'rustc() { echo "rustc $* in $PWD"; printf "#!/bin/sh\\necho ran\\n" > main; chmod +x main; }',
        command,
      ].join("\n"),
    ],
    {
      env: { ...process.env, XDG_CACHE_HOME: cache, HOME: cache },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }
  )
}

const git = (cwd: string, ...args: Array<string>): string =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@t",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@t",
    },
  }).trim()

const commandFor = (
  commands: ReadonlyArray<BoxCommand>,
  of: BoxCommand["for"]
): string => {
  const found = commands.find((each) => each.for === of)
  if (found === undefined) throw new Error(`no ${of}`)
  return found.command
}

describe("boxCommands", () => {
  it("quotes a word so nothing in it expands", () => {
    expect(paste(`echo ${shellQuoted("it's $HOME `x`")}`, tmpdir())).toBe(
      "it's $HOME `x`\n"
    )
  })

  it("opens real code in Vim at its line, in a checkout of its commit made once", () => {
    const cache = mkdtempSync(join(tmpdir(), "rr-"))
    const origin = join(cache, "origin")
    mkdirSync(join(origin, "a dir"), { recursive: true })
    git(origin, "init", "-q")
    writeFileSync(join(origin, "a dir", "it's.rs"), "fn first() {}\n")
    git(origin, "add", ".")
    git(origin, "commit", "-qm", "first")
    const commit = git(origin, "rev-parse", "HEAD")
    writeFileSync(join(origin, "a dir", "it's.rs"), "fn later() {}\n")
    git(origin, "commit", "-qam", "later")
    // `rr` keeps its own clone, here one of `origin` (the command clones GitHub's when there is none).
    git(
      cache,
      "clone",
      "-q",
      "--no-checkout",
      origin,
      join(cache, "rr", "some-ui")
    )

    const commands = boxCommands({
      kind: "code",
      ref: { repo: "some-ui", commit, path: "a dir/it's.rs", lines: [1, 1] },
    })
    const checkout = join(cache, "rr", `some-ui@${commit.slice(0, 12)}`)
    const opened = paste(commandFor(commands, "openCode"), cache)
    expect(opened).toBe(
      `vim +1 ${checkout}/a dir/it's.rs in ${process.cwd()}\nfn first() {}\n`
    )
    // Pasted again, the checkout is reused as it is.
    expect(paste(commandFor(commands, "openCode"), cache)).toBe(opened)
    expect(paste(`${commandFor(commands, "goToCode")} && pwd`, cache)).toBe(
      `${checkout}\n`
    )
  })

  it("opens nothing when the checkout can't be made", () => {
    const cache = mkdtempSync(join(tmpdir(), "rr-"))
    mkdirSync(join(cache, "rr", "server"), { recursive: true })
    const [open] = boxCommands({
      kind: "code",
      ref: {
        repo: "server",
        commit: "a".repeat(40),
        path: "x.rs",
        lines: [3, 9],
      },
    })
    expect(() => paste(open?.command ?? "", cache)).toThrow()
  })

  it("puts a starter on the desk once, and opens or runs it there", () => {
    const cache = mkdtempSync(join(tmpdir(), "rr-"))
    const starter = 'fn main() {\n    println!("RR_MAIN");\n}\nRR_MAIN\n'
    const commands = boxCommands({
      kind: "starter",
      week: "2026-w53",
      ticket: "QM-311",
      n: 2,
      starter,
    })
    const desk = join(cache, "rr", "desk", "2026-w53-QM-311-2")
    expect(paste(commandFor(commands, "openStarter"), cache)).toBe(
      `vim main.rs in ${desk}\n`
    )
    expect(readFileSync(join(desk, "main.rs"), "utf8")).toBe(starter)
    writeFileSync(join(desk, "main.rs"), "// mine\n")
    expect(paste(commandFor(commands, "runStarter"), cache)).toContain(
      `rustc --edition 2024 -C opt-level=0 main.rs in ${desk}`
    )
    expect(readFileSync(join(desk, "main.rs"), "utf8")).toBe("// mine\n")
  })
})

describe("stepCommands", () => {
  it("says a copy once it lands, and lets a stale answer go", () => {
    const first = stepCommands(COMMANDS_IDLE, { type: "copy", command: "a" })
    const second = stepCommands(first.state, { type: "copy", command: "b" })
    expect(second.effects).toEqual([{ seq: 2, text: "b" }])
    const stale = stepCommands(second.state, { type: "copied", seq: 1 })
    expect(stale.state).toBe(second.state)
    const failed = stepCommands(second.state, {
      type: "copyFailed",
      seq: 2,
      text: "b",
    })
    expect(failed.state.notice).toBe("failed")
    expect(
      stepCommands(failed.state, { type: "noticeDismissed" }).state.notice
    ).toBeNull()
  })

  it("copies through the clipboard it is given", async () => {
    const copied: Array<string> = []
    const runtime = commandsRuntime((text) => {
      copied.push(text)
      return Promise.resolve()
    })
    runtime.dispatch({ type: "copy", command: "vim +1 x" })
    await Promise.resolve()
    await Promise.resolve()
    expect(copied).toEqual(["vim +1 x"])
    expect(runtime.getSnapshot().notice).toBe("copied")
  })
})
