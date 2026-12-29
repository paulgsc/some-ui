// @vitest-environment node
/**
 * Whether a run's week may hold TypeScript, from the mailbox to what
 * `monday` prints (RR41, #4475). The family: what home's note says, what the
 * server's clone holds of that commit (its half, a home from before, a
 * commit only its origin has, no clone), and whether this machine can prove
 * a program. Both ways through the script itself: open needs root, as the
 * routine has, and runs in `test:apart`.
 */
import { execFileSync, spawnSync } from "node:child_process"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  SAMPLE_BRIEF,
  SAMPLE_RECORDS,
  SAMPLE_TRANSCRIPTS,
  SAMPLE_VALUES,
} from "@rust-rounds/lib/monday/sample"
import { typeScriptTicket } from "@rust-rounds/lib/monday/sample/typescript"
import { ValuesSchema } from "@rust-rounds/lib/monday/values"
import { TALLOWBROOK_WEEK_FILE } from "@rust-rounds/lib/sample-week/tallowbrook"
import { sha256Hex } from "@some-ui/core-utils"
import { NothingRun } from "@some-ui/program-proof/node"
import type { Mailbox } from "@some-ui/video-render/node"
import { list } from "@some-ui/video-render/node"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { Clones } from "."
import { essayWaitsHere, homeIn, mayHoldHere, pullHome, settleHome } from "."

const root = process.getuid?.() === 0
const ROOT = join(import.meta.dirname, "../..")
const READER = "crates/db/rust_round/src/week.rs"
const SCRATCH = mkdtempSync(join(tmpdir(), "rr-home-"))
afterAll(() => {
  rmSync(SCRATCH, { recursive: true, force: true })
})

const git = (dir: string, ...args: ReadonlyArray<string>): string =>
  execFileSync(
    "git",
    [
      ...["-c", "user.name=A test", "-c", "user.email=test@example.com"],
      ...["-c", "commit.gpgsign=false", "-C", dir, ...args],
    ],
    { encoding: "utf8" }
  ).trim()

/** A commit of the server in which its week reader and its release say so. */
function commit(dir: string, reader: string, image: string): string {
  mkdirSync(join(dir, "crates/db/rust_round/src"), { recursive: true })
  mkdirSync(join(dir, "deploy/home"), { recursive: true })
  writeFileSync(join(dir, READER), reader)
  writeFileSync(
    join(dir, "deploy/home/release.json"),
    JSON.stringify({ services: { render: { image } } })
  )
  git(dir, "add", "-A")
  git(dir, "commit", "-q", "-m", "a release")
  return git(dir, "rev-parse", "HEAD")
}

/** some-ui with week-ids as they were (`old`), then as this checkout has them, twice over. */
const ui = join(SCRATCH, "some-ui")
/** A clone of it from before all but the first. */
const uiBehind = join(SCRATCH, "some-ui-behind")
const uiCommit = (text: string): string => {
  const folder = join(ui, "packages/ui/rust-rounds/src/lib/formats")
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, "week-id.ts"), text)
  git(ui, "add", "-A")
  git(ui, "commit", "-q", "-m", "week ids")
  return git(ui, "rev-parse", "HEAD")
}

/** The server's origin, its commits before and with home's half, and a shallow clone of the last. */
const server = join(SCRATCH, "server")
const shallow = join(SCRATCH, "shallow")
let before = ""
let takes = ""
/** A server whose release names a render image that draws TypeScript. */
let draws = ""
beforeAll(() => {
  git(SCRATCH, "init", "-q", "-b", "main", ui)
  const old = uiCommit("export const READINGS_FROM = 1")
  git(SCRATCH, "clone", "-q", `file://${ui}`, uiBehind)
  uiCommit("export const READINGS_FROM = 2")
  const drawn = uiCommit("export const TYPESCRIPT_FROM = 1")
  uiCommit("export const TYPESCRIPT_FROM = 2")
  git(SCRATCH, "init", "-q", "-b", "main", server)
  for (const origin of [ui, server])
    git(origin, "config", "uploadpack.allowAnySHA1InWant", "true")
  const image = (of: string): string => `pgathondu/render:${of}@sha256:1`
  const half = '"typescript" => Some(Self::TypeScript),'
  before = commit(server, '"rust-week/2"', image(old))
  takes = commit(server, half, image(old))
  draws = commit(server, half, image(drawn))
  commit(server, `${half} // later`, image(old))
  git(SCRATCH, "clone", "-q", "--depth=1", `file://${server}`, shallow)
})

const proves = (): Promise<void> => Promise.resolve()
const cannot = (): Promise<void> =>
  Promise.reject(new NothingRun(["nothing was run: node is old", "use 22.18"]))

/** A run's folder, where home's note said `commit`. */
function run(home: string | null): string {
  const dir = mkdtempSync(join(SCRATCH, "run-"))
  writeFileSync(join(dir, "home.json"), JSON.stringify({ commit: home }))
  return dir
}

const clones = (clone: string): Clones => ({
  server: { clone, commit: "HEAD" },
})

describe("what home runs", () => {
  it("is kept from its newest phones note", async () => {
    const note = { schema: "some-ui.routine-index/1", routine: "phones" }
    const bodies: Record<string, unknown> = {
      "index-phones-20261228T090000000Z.json": { ...note, home: before },
      "index-phones-20261229T090000000Z.json": { ...note, home: takes },
      "index-rust-20261230T090000000Z.json": {},
    }
    const mailbox: Mailbox = {
      url: "https://mailbox.test",
      token: "t",
      fetch: async (url): Promise<Response> => {
        const { pathname, searchParams } = new URL(url)
        const name = pathname.split("/")[4]
        if (name !== undefined) return Response.json(bodies[name])
        return Response.json({
          items:
            Number(searchParams.get("after")) > 0
              ? []
              : await Promise.all(
                  Object.entries(bodies).map(async ([item, body], i) => ({
                    seq: i + 1,
                    name: item,
                    putAt: "2026-12-30T00:00:00.000Z",
                    sha256: await sha256Hex(JSON.stringify(body)),
                  }))
                ),
        })
      },
    }
    const dir = mkdtempSync(join(SCRATCH, "run-"))
    const indexes = await list(mailbox, "index")
    await pullHome(dir, mailbox, indexes)
    expect((await homeIn(dir)).commit).toBe(takes)
    await pullHome(dir, mailbox, [])
    expect((await homeIn(dir)).commit).toBeNull()
  })
})

describe("whether a run's week may hold TypeScript", () => {
  it("is open where home takes it and it's proved here, and kept for finish", async () => {
    const dir = run(takes)
    expect(await settleHome(dir, clones(server), proves)).toEqual({ may: true })
    expect(await homeIn(dir)).toEqual({
      commit: takes,
      typescript: { may: true },
    })
  })

  it("brings home's commit into a clone too shallow to hold it", async () => {
    expect(await mayHoldHere(run(takes), clones(shallow), proves)).toEqual({
      may: true,
    })
  })

  it("is shut by an old home, an unread one, or no clone, with nothing proved", async () => {
    const never = (): Promise<void> => {
      throw new Error("asked this machine for nothing")
    }
    for (const [home, code] of [
      [before, clones(server)],
      ["f".repeat(40), clones(server)],
      [null, clones(server)],
      [takes, {}],
    ] as const)
      expect((await mayHoldHere(run(home), code, never)).may).toBe(false)
  })

  it("is shut by a machine that can't prove it, in words that don't stop the routine", async () => {
    const dir = run(takes)
    const shut = {
      may: false,
      why: "TypeScript can't be proved here: node is old; use 22.18",
    }
    expect(await settleHome(dir, clones(server), cannot)).toEqual(shut)
    expect((await homeIn(dir)).typescript).toEqual(shut)
    await expect(
      mayHoldHere(dir, clones(server), () => Promise.reject(new Error("full")))
    ).rejects.toThrow("full")
  })

  it("says when the release's render image can't draw it, and leaves a checkout behind it able to pull", () => {
    const at = (head: string): Clones => ({
      server: { clone: server, commit: head },
      "some-ui": { clone: uiBehind, commit: "HEAD" },
    })
    expect(essayWaitsHere(at(takes))).toMatch(/from before TypeScript$/)
    expect(essayWaitsHere(at(draws))).toBeNull()
    git(uiBehind, "pull", "-q", "--ff-only")
    expect(git(uiBehind, "rev-list", "--count", "HEAD")).toBe("4")
    expect(
      essayWaitsHere({ server: { clone: server, commit: draws } })
    ).toMatch(/can't be read here$/)
    expect(essayWaitsHere({})).toContain("doesn't say")
  })
})

/** `monday <command>` on the sample, on the Monday that writes 2027-w01. */
function monday(
  dir: string,
  command: "prepare" | "finish" | "fold",
  now = "2027-01-04T18:00:00Z"
): { readonly said: string; readonly status: number | null } {
  const { stdout, stderr, status } = spawnSync(
    join(ROOT, "node_modules/.bin/tsx"),
    [
      "scripts/monday.ts",
      command,
      "--from",
      dir,
      ...(command === "finish"
        ? []
        : [
            "--now",
            now,
            "--repo",
            `paulgsc/server=${server}`,
            "--repo",
            `paulgsc/some-ui=${ui}`,
          ]),
    ],
    { cwd: ROOT, encoding: "utf8" }
  )
  return { said: stdout + stderr, status }
}

function sampled(home: string): string {
  const dir = run(home)
  for (const [folder, files] of [
    ["brief", SAMPLE_BRIEF],
    [
      "records",
      SAMPLE_RECORDS.map((body) => ({ name: "2026-w46.json", body })),
    ],
    ["transcript", SAMPLE_TRANSCRIPTS],
  ] as const) {
    mkdirSync(join(dir, folder))
    for (const { name, body } of files)
      writeFileSync(join(dir, folder, name), JSON.stringify(body))
  }
  return dir
}

const nextIn = (dir: string): unknown =>
  JSON.parse(readFileSync(join(dir, "bundle.json"), "utf8")).next

describe("monday, on the week TypeScript starts", { timeout: 120_000 }, () => {
  it("writes a week of Rust while home is from before, says so first, and finish refuses TypeScript with that reason", () => {
    const dir = sampled(before)
    const prepared = monday(dir, "prepare")
    expect(prepared.said).toMatch(
      new RegExp(`^NO TYPESCRIPT IN 2027-w01: home runs ${before}`)
    )
    expect(nextIn(dir)).toMatchObject({ typescript: false })
    const values = ValuesSchema.parse(SAMPLE_VALUES)
    writeFileSync(
      join(dir, "values.json"),
      JSON.stringify({
        ...values,
        week: {
          ...values.week,
          tickets: [typeScriptTicket("apps/www/src/main.tsx")],
        },
      })
    )
    const finished = monday(dir, "finish")
    expect(finished.status).not.toBe(0)
    expect(finished.said).toContain(
      `TB-104: this week can't hold TypeScript (home runs ${before}`
    )
  })

  it.runIf(root)("asks for a TypeScript ticket once home takes it", () => {
    const dir = sampled(takes)
    const { said } = monday(dir, "prepare")
    expect(said).not.toContain("NO TYPESCRIPT")
    expect(said).toContain("TypeScript: a ticket at least")
    expect(said).toContain("ITS ESSAY CAN'T BE DRAWN YET")
    expect(nextIn(dir)).toMatchObject({ typescript: true, noTypeScript: null })
  })

  // No root, no box: nothing can be proved, which is a machine that can't.
  it.skipIf(root)("writes a week of Rust where it can't be proved", () => {
    const dir = sampled(takes)
    expect(monday(dir, "prepare").said).toMatch(
      /^NO TYPESCRIPT IN 2027-w01: TypeScript can't be proved here: /
    )
    expect(nextIn(dir)).toMatchObject({ typescript: false })
  })

  it("folds no TypeScript into a week home couldn't take, or one from before it", () => {
    for (const [home, week, opens, sunday, why] of [
      [before, "2027-w01", "2027-01-04", "2027-01-10", `home runs ${before}`],
      [
        takes,
        "2026-w52",
        "2026-12-21",
        "2026-12-27",
        "TypeScript starts with 2027-w01",
      ],
    ] as const) {
      const dir = run(home)
      mkdirSync(join(dir, "brief"))
      const open = {
        ...TALLOWBROOK_WEEK_FILE,
        id: week,
        opens: `${opens}T00:00:00-08:00`,
        due: `${sunday}T23:59:00-08:00`,
      }
      writeFileSync(
        join(dir, "brief", `rust-week-${week}.json`),
        JSON.stringify(open)
      )
      writeFileSync(
        join(dir, "fold.json"),
        JSON.stringify({
          schema: "some-ui.rust-fold-values/1",
          ask: "rust-20270104T175500000Z",
          week,
          focus: `${week}:FOCUS:${opens}T17:54:00.000Z`,
          sla: [],
          tickets: [typeScriptTicket("apps/www/src/main.tsx")],
        })
      )
      const folded = monday(dir, "fold", `${opens}T18:00:00Z`)
      expect(folded.status).not.toBe(0)
      expect(folded.said).toContain(
        `TB-104: this week can't hold TypeScript (${why}`
      )
    }
  })
})
