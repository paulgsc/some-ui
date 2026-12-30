import { execFileSync, spawnSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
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

/** The environment with nothing of git's own: a hook's `GIT_DIR` never reaches the test's repositories. */
const clean = (): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_"))
  )

const dataOf = (cache: string): string => join(cache, "data")

/**
 * Runs `command` in bash with Vim and rustc stood in for, under `cache`,
 * with GitHub's address for each of `origins` read as that local
 * repository; prints what was opened.
 */
function pasted(
  command: string,
  cache: string,
  origins: Readonly<Record<string, string>> = {}
): {
  readonly status: number | null
  readonly stdout: string
  readonly stderr: string
} {
  const redirects = Object.entries(origins)
  return spawnSync(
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
      env: {
        ...clean(),
        XDG_CACHE_HOME: cache,
        XDG_DATA_HOME: dataOf(cache),
        HOME: cache,
        GIT_CEILING_DIRECTORIES: cache,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_COUNT: String(redirects.length),
        ...Object.fromEntries(
          redirects.flatMap(([repo, local], i) => [
            [`GIT_CONFIG_KEY_${i}`, `url.file://${local}.insteadOf`],
            [`GIT_CONFIG_VALUE_${i}`, `https://github.com/${repo}`],
          ])
        ),
      },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }
  )
}

/** `pasted`, which must succeed: its output, or a throw saying what it said. */
function paste(
  command: string,
  cache: string,
  origins: Readonly<Record<string, string>> = {}
): string {
  const { status, stdout } = pasted(command, cache, origins)
  if (status !== 0) throw new Error(`exit ${String(status)}: ${stdout}`)
  return stdout
}

const git = (cwd: string, ...args: Array<string>): string =>
  execFileSync("git", ["-c", "commit.gpgsign=false", ...args], {
    cwd,
    encoding: "utf8",
    env: {
      ...clean(),
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@t",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@t",
    },
  }).trim()

/** A repository with two commits of one file, serving filtered clones; and its first commit. */
function origin(at: string): { dir: string; first: string } {
  const dir = join(at, "origin")
  mkdirSync(join(dir, "a dir"), { recursive: true })
  git(dir, "init", "-q")
  git(dir, "config", "uploadpack.allowFilter", "true")
  git(dir, "config", "uploadpack.allowAnySHA1InWant", "true")
  writeFileSync(join(dir, "a dir", "it's.rs"), "fn first() {}\n")
  git(dir, "add", ".")
  git(dir, "commit", "-qm", "first")
  const first = git(dir, "rev-parse", "HEAD")
  writeFileSync(join(dir, "a dir", "it's.rs"), "fn later() {}\n")
  git(dir, "commit", "-qam", "later")
  return { dir, first }
}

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
    const { dir, first } = origin(cache)
    const origins = { "paulgsc/some-ui": dir }
    const commands = boxCommands({
      kind: "code",
      ref: {
        repo: "some-ui",
        commit: first,
        path: "a dir/it's.rs",
        lines: [1, 1],
      },
    })
    const checkout = join(cache, "rr", `some-ui@${first.slice(0, 12)}`)
    // The first paste clones, fetches the commit and makes its checkout.
    const opened = paste(commandFor(commands, "openCode"), cache, origins)
    expect(opened).toBe(
      `vim +1 ${checkout}/a dir/it's.rs in ${process.cwd()}\nfn first() {}\n`
    )
    // Pasted again, the checkout is reused as it is.
    expect(paste(commandFor(commands, "openCode"), cache, origins)).toBe(opened)
    expect(
      paste(`${commandFor(commands, "goToCode")} && pwd`, cache, origins)
    ).toBe(`${checkout}\n`)
  })

  it("makes a checkout deleted by hand again", () => {
    const cache = mkdtempSync(join(tmpdir(), "rr-"))
    const { dir, first } = origin(cache)
    const origins = { "paulgsc/some-ui": dir }
    const [open] = boxCommands({
      kind: "code",
      ref: {
        repo: "some-ui",
        commit: first,
        path: "a dir/it's.rs",
        lines: [1, 1],
      },
    })
    const opened = paste(open?.command ?? "", cache, origins)
    rmSync(join(cache, "rr", `some-ui@${first.slice(0, 12)}`), {
      recursive: true,
      force: true,
    })
    // The clone still lists it until pruned: pasted again, it opens as before.
    expect(paste(open?.command ?? "", cache, origins)).toBe(opened)
  })

  it("opens nothing when the clone doesn't hold the commit", () => {
    const cache = mkdtempSync(join(tmpdir(), "rr-"))
    const { dir } = origin(cache)
    const [open] = boxCommands({
      kind: "code",
      ref: {
        repo: "some-ui",
        commit: "a".repeat(40),
        path: "x.rs",
        lines: [3, 9],
      },
    })
    expect(() =>
      paste(open?.command ?? "", cache, { "paulgsc/some-ui": dir })
    ).toThrow()
  })

  it("never acts on a folder in the clone's place that isn't one", () => {
    const cache = mkdtempSync(join(tmpdir(), "rr-"))
    const { first } = origin(cache)
    mkdirSync(join(cache, "rr", "server", "kept"), { recursive: true })
    const [open] = boxCommands({
      kind: "code",
      ref: { repo: "server", commit: first, path: "x.rs", lines: [1, 1] },
    })
    // Its clone refuses the folder already there, and nothing goes on.
    expect(() => paste(open?.command ?? "", cache)).toThrow()
  })

  it("makes a what-if's branch from its patch on the box, once, and runs it there (RR38)", () => {
    const cache = mkdtempSync(join(tmpdir(), "rr-"))
    const { dir, first } = origin(cache)
    const origins = { "paulgsc/some-ui": dir }
    const patch = [
      "--- a/a dir/it's.rs",
      "+++ b/a dir/it's.rs",
      "@@ -1 +1 @@",
      "-fn first() {}",
      "+fn what_if() {}",
      "",
    ].join("\n")
    const commands = boxCommands({
      kind: "whatIf",
      week: "2027-w02",
      repo: "some-ui",
      base: first,
      name: "no-stale-guard",
      patch,
      run: "cat 'a dir/it'\\''s.rs'",
    })
    const checkout = join(
      cache,
      "rr",
      "some-ui@academy-2027-w02-no-stale-guard"
    )
    const there = `${commandFor(commands, "switchWhatIf")} && pwd && git branch --show-current`
    const made = paste(there, cache, origins)
    expect(made).toBe(`${checkout}\nacademy/2027-w02/no-stale-guard\n`)
    // Pasted again, the branch is gone to as it is: the patch isn't applied twice.
    expect(paste(there, cache, origins)).toBe(made)
    expect(paste(commandFor(commands, "runWhatIf"), cache, origins)).toBe(
      "fn what_if() {}\n"
    )
  })

  it("takes a what-if's checkout back when its patch won't apply, so no paste runs on the base (RR38)", () => {
    const cache = mkdtempSync(join(tmpdir(), "rr-"))
    const { dir, first } = origin(cache)
    const origins = { "paulgsc/some-ui": dir }
    const [made] = boxCommands({
      kind: "whatIf",
      week: "2027-w02",
      repo: "some-ui",
      base: first,
      name: "wont-apply",
      patch: "--- a/nothing\n+++ b/nothing\n@@ -1 +1 @@\n-x\n+y\n",
      run: "true",
    })
    expect(() => paste(made?.command ?? "", cache, origins)).toThrow()
    // Its run, several commands, runs none of them anywhere.
    const ran = boxCommands({
      kind: "whatIf",
      week: "2027-w02",
      repo: "some-ui",
      base: first,
      name: "wont-apply",
      patch: "--- a/nothing\n+++ b/nothing\n@@ -1 +1 @@\n-x\n+y\n",
      run: "echo first; echo second # a comment",
    })[1]
    const said = pasted(ran?.command ?? "", cache, origins)
    expect(said.status).not.toBe(0)
    // A new branch's patch that won't apply says why.
    expect(said.stderr).toMatch(/nothing/)
    expect(said.stdout).not.toMatch(/first|second/)
    const clone = join(cache, "rr", "some-ui")
    expect(git(clone, "worktree", "list").split("\n")).toHaveLength(1)
    expect(git(clone, "branch", "--list", "academy/*")).toBe("")
  })

  it("checks out a branch of that name again, patched once, and never takes it away (RR38)", () => {
    const cache = mkdtempSync(join(tmpdir(), "rr-"))
    const { dir, first } = origin(cache)
    const origins = { "paulgsc/some-ui": dir }
    const clone = join(cache, "rr", "some-ui")
    const patch = [
      "--- a/a dir/it's.rs",
      "+++ b/a dir/it's.rs",
      "@@ -1 +1 @@",
      "-fn first() {}",
      "+fn what_if() {}",
      "",
    ].join("\n")
    const [made] = boxCommands({
      kind: "whatIf",
      week: "2027-w02",
      repo: "some-ui",
      base: first,
      name: "kept",
      patch,
      run: "true",
    })
    const checkout = join(cache, "rr", "some-ui@academy-2027-w02-kept")
    const file = join(checkout, "a dir", "it's.rs")
    const there = `${made?.command ?? ""} && git branch --show-current`
    expect(paste(there, cache, origins)).toBe("academy/2027-w02/kept\n")
    // Its checkout deleted by hand, the patch never committed: made again on
    // the branch, and patched again.
    rmSync(checkout, { recursive: true, force: true })
    expect(paste(there, cache, origins)).toBe("academy/2027-w02/kept\n")
    expect(readFileSync(file, "utf8")).toBe("fn what_if() {}\n")
    // The owner committed the patch and more; deleted again, the paste
    // checks out their branch as it is, and keeps it.
    writeFileSync(file, "fn mine() {}\n")
    git(checkout, "commit", "-qam", "mine")
    rmSync(checkout, { recursive: true, force: true })
    const reused = pasted(made?.command ?? "", cache, origins)
    expect(reused.status).toBe(0)
    // The patch not applying here is expected, so the paste says nothing of it.
    expect(reused.stderr).not.toMatch(/patch/)
    expect(readFileSync(file, "utf8")).toBe("fn mine() {}\n")
    expect(git(clone, "branch", "--list", "academy/*")).toContain(
      "academy/2027-w02/kept"
    )
  })

  it("clears other weeks' checkouts, and keeps the week's and any not as it was made (#4117)", () => {
    const cache = mkdtempSync(join(tmpdir(), "r r@-"))
    const { dir, first } = origin(cache)
    const file = join("a dir", "it's.rs")
    const checkout = (commit: string): string =>
      join(cache, "rr", `some-ui@${commit.slice(0, 12)}`)
    /** A checkout of a commit of its own, then `work` done in it. */
    const made = (work: (at: string) => void): string => {
      writeFileSync(join(dir, file), `${String(Math.random())}\n`)
      git(dir, "commit", "-qam", "more")
      const commit = git(dir, "rev-parse", "HEAD")
      goTo(commit)
      work(checkout(commit))
      return checkout(commit)
    }
    const goTo = (commit: string): string =>
      paste(
        commandFor(
          boxCommands({
            kind: "code",
            ref: { repo: "some-ui", commit, path: file, lines: [1, 1] },
          }),
          "goToCode"
        ),
        cache,
        { "paulgsc/some-ui": dir }
      )
    const commitIn = (at: string): void => {
      writeFileSync(join(at, file), "mine\n")
      git(at, "commit", "-qam", "mine")
    }
    goTo(first)
    const untouched = made(() => undefined)
    const worked = [
      made((at) => writeFileSync(join(at, file), "mine\n")),
      made((at) => writeFileSync(join(at, "mine.rs"), "")),
      // An ignored file, which `git worktree remove` alone would take away.
      made((at) => {
        writeFileSync(
          join(cache, "rr", "some-ui", ".git", "info", "exclude"),
          "kept.env\n"
        )
        writeFileSync(join(at, "kept.env"), "")
      }),
      made(commitIn),
      // A commit moved back from, which only this checkout's reflog names.
      made((at) => {
        commitIn(at)
        git(at, "checkout", "-q", "--detach", "HEAD~1")
      }),
      made((at) => rmSync(join(at, ".git"))),
    ]
    const others = ["desk", "some-ui@academy-2027-w02-kept"].map((name) =>
      join(cache, "rr", name)
    )
    for (const other of others) mkdirSync(other)

    const command = commandFor(
      boxCommands({
        kind: "checkouts",
        keep: [{ repo: "some-ui", commit: first }],
      }),
      "clearCheckouts"
    )
    // Standing in one keeps it, however the cache's path is written.
    for (const slash of ["", "/"])
      expect(
        paste(
          `cd ${shellQuoted(untouched)} && XDG_CACHE_HOME="$XDG_CACHE_HOME${slash}" && ${command}`,
          cache
        )
      ).toMatch(/^kept .*: you are in it/m)
    expect(existsSync(untouched)).toBe(true)
    const said = paste(command, cache).trimEnd().split("\n")
    expect(new Set(said)).toEqual(
      new Set([
        `cleared ${untouched}`,
        ...worked.map(
          (at) => `kept ${at}: you are in it, or it is not as it was made`
        ),
      ])
    )
    expect(existsSync(untouched)).toBe(false)
    for (const kept of [checkout(first), ...worked, ...others])
      expect(existsSync(kept)).toBe(true)
  })

  it("clears nothing, and says nothing, with no cache", () => {
    const cache = mkdtempSync(join(tmpdir(), "rr-"))
    const [clear] = boxCommands({ kind: "checkouts", keep: [] })
    expect(paste(clear?.command ?? "", cache)).toBe("")
  })

  it("puts a starter on the desk once, and opens or runs it there", () => {
    const cache = mkdtempSync(join(tmpdir(), "rr-"))
    const starter = 'fn main() {\n    println!("RR_MAIN");\n}\nRR_MAIN\n'
    const commands = boxCommands({
      kind: "starter",
      week: "2026-w53",
      ticket: "QM-311",
      n: 2,
      language: "rust",
      starter,
    })
    const desk = join(dataOf(cache), "rr", "desk", "2026-w53-QM-311-2")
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

describe("a desk folder an older command left in the cache (C3132)", () => {
  const NAME = "2026-w53-QM-311-2"
  const open = commandFor(
    boxCommands({
      kind: "starter",
      week: "2026-w53",
      ticket: "QM-311",
      n: 2,
      language: "rust",
      starter: "fn main() {}\n",
    }),
    "openStarter"
  )
  const main = (...folder: ReadonlyArray<string>): string =>
    readFileSync(join(...folder, "main.rs"), "utf8")
  /** A cache holding the folder, its program saying `old`, and where it goes. */
  const left = (): { cache: string; before: string; desk: string } => {
    const cache = mkdtempSync(join(tmpdir(), "rr-"))
    const before = join(cache, "rr", "desk", NAME)
    mkdirSync(before, { recursive: true })
    writeFileSync(join(before, "main.rs"), "// old\n")
    return { cache, before, desk: join(dataOf(cache), "rr", "desk", NAME) }
  }

  it("is moved, once, with the work in it", () => {
    const { cache, before, desk } = left()
    expect(paste(open, cache)).toBe(`vim main.rs in ${desk}\n`)
    expect(main(desk)).toBe("// old\n")
    expect(existsSync(before)).toBe(false)
    expect(paste(open, cache)).toBe(`vim main.rs in ${desk}\n`)
    expect(main(desk)).toBe("// old\n")
  })

  it("is put beside a newer one, and neither is written over", () => {
    const { cache, before, desk } = left()
    mkdirSync(desk, { recursive: true })
    writeFileSync(join(desk, "main.rs"), "// new\n")
    paste(open, cache)
    expect([main(desk), main(`${desk}-from-cache`)]).toEqual([
      "// new\n",
      "// old\n",
    ])
    mkdirSync(before, { recursive: true })
    writeFileSync(join(before, "main.rs"), "// older\n")
    paste(open, cache)
    expect([main(desk), main(`${desk}-from-cache`), main(before)]).toEqual([
      "// new\n",
      "// old\n",
      "// older\n",
    ])
  })

  it("is used where it is while it holds a Vim's swap file, or is a link", () => {
    const swap = left()
    writeFileSync(join(swap.before, ".main.rs.swp"), "")
    const link = left()
    renameSync(link.before, `${link.before}-kept`)
    symlinkSync(`${NAME}-kept`, link.before)
    for (const { cache, before, desk } of [swap, link]) {
      expect(paste(open, cache)).toBe(`vim main.rs in ${before}\n`)
      expect(main(before)).toBe("// old\n")
      expect(existsSync(desk)).toBe(false)
    }
  })

  it("is left alone when both places are one folder", () => {
    const { cache, before, desk } = left()
    mkdirSync(join(dataOf(cache), "rr"), { recursive: true })
    symlinkSync(join(cache, "rr", "desk"), join(dataOf(cache), "rr", "desk"))
    expect(paste(open, cache)).toBe(`vim main.rs in ${desk}\n`)
    expect(main(before)).toBe("// old\n")
    expect(existsSync(`${desk}-from-cache`)).toBe(false)
  })

  const OTHER_DISK = 'mv() { [ "$2" != --no-copy ] && command mv "$@"; }'
  it.each([
    [
      "copied whole",
      `${OTHER_DISK}; cp() { mkdir -p "$3"; echo cut > "$3/main.rs"; return 1; }`,
    ],
    ["put in place", "mv() { return 1; }"],
  ])("opens nothing when it can't be %s, and loses nothing", (_, broken) => {
    const { cache, before, desk } = left()
    const { status, stdout } = pasted(`${broken}\n${open}`, cache)
    expect([status, stdout]).toEqual([1, ""])
    expect(main(before)).toBe("// old\n")
    expect(readdirSync(join(dataOf(cache), "rr", "desk"))).toEqual([])
    expect(paste(open, cache)).toBe(`vim main.rs in ${desk}\n`)
    expect(main(desk)).toBe("// old\n")
  })

  it("is moved across disks too, leaving nothing behind", () => {
    const { cache, before, desk } = left()
    const { status, stdout } = pasted(`${OTHER_DISK}\n${open}`, cache)
    expect([status, stdout]).toEqual([0, `vim main.rs in ${desk}\n`])
    expect(main(desk)).toBe("// old\n")
    expect(existsSync(before)).toBe(false)
    expect(readdirSync(join(desk, ".."))).toEqual([NAME])
  })

  it("takes an open editor's file with it", () => {
    const { cache, before, desk } = left()
    const typing = `exec 3>>"${join(before, "main.rs")}"`
    expect(pasted(`${typing}\n${open}\necho typed >&3`, cache).status).toBe(0)
    expect(main(desk)).toBe("// old\ntyped\n")
  })

  it("never goes where a broken link is", () => {
    const { cache, before, desk } = left()
    mkdirSync(join(desk, ".."), { recursive: true })
    symlinkSync("nowhere", desk)
    expect(pasted(open, cache).status).not.toBe(0)
    expect(main(`${desk}-from-cache`)).toBe("// old\n")
    expect(existsSync(before)).toBe(false)
  })
})

describe("a TypeScript starter's commands (RR41)", () => {
  it("writes main.ts once, and checks and runs it as the routine did", () => {
    const cache = mkdtempSync(join(tmpdir(), "rr-"))
    const commands = boxCommands({
      kind: "starter",
      week: "2027-w02",
      ticket: "TB-104",
      n: 1,
      language: "typescript",
      starter: "console.log(1)\n",
    })
    const desk = join(dataOf(cache), "rr", "desk", "2027-w02-TB-104-1")
    expect(paste(commandFor(commands, "openTypeScriptStarter"), cache)).toBe(
      `vim main.ts in ${desk}\n`
    )
    expect(readFileSync(join(desk, "main.ts"), "utf8")).toBe("console.log(1)\n")
    const run = commandFor(commands, "runTypeScriptStarter")
    expect(run).toContain(
      "npx --yes -p typescript@7 tsc main.ts --ignoreConfig --noEmit --strict "
    )
    expect(run).toMatch(/ && node main\.ts$/)
    // The check in it, on this node and on one that doesn't erase types.
    const check = run.match(/node -e '([^']+)'/)?.[1] ?? ""
    const checked = (before: string): ReturnType<typeof spawnSync> =>
      spawnSync(process.execPath, ["-e", before + check], { encoding: "utf8" })
    expect(checked("").status).toBe(0)
    const old = checked(
      "Object.defineProperty(process, 'features', { value: {} });"
    )
    expect(old.status).toBe(1)
    expect(old.stderr).toContain("This needs node 22.18 or later")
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
