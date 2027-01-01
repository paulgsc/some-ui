import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { ARCHIVE_MIN_AGE_DAYS } from "@mailbox/archiving"
import { MAX_BODY_BYTES } from "@mailbox/body"
import { handle } from "@mailbox/core"
import type { Deps } from "@mailbox/deps"
import { LIST_LIMIT_MAX } from "@mailbox/listing"
import {
  isKeyOpen,
  KINDS,
  LANGUAGES,
  LEVELS,
  TOPICS,
} from "@mailbox/quickfire-shapes"
import { ringMessage, RINGS } from "@mailbox/ring"
import { isRecord } from "@mailbox/shape-checks"
import { stayOf } from "@mailbox/stays"
import type { Folder, Store } from "@mailbox/store"
import { describe, expect, it } from "vitest"

import { failing, memoryStore, untouchable } from "./stores"

const ROUTINE = "test-routine-token"
const HOME = "test-home-token"
const ARCHIVE = "test-archive-token"
const NOW = new Date("2026-10-21T14:52:00.000Z")

const DIGEST = JSON.stringify({ schema: "some-ui.job-digest/1", picks: [] })
const DECISIONS = JSON.stringify({
  schema: "some-ui.job-decisions/1",
  events: [],
})
const SCOUTS = JSON.stringify({ schema: "some-ui.job-scouts/1", scouts: [] })

const DIGEST_NAME = "digest-2026-10-21.json"
const DECISIONS_NAME = "decisions-2026-10-21.json"
const SCOUTS_NAME = "scouts-20261021T145200.json"

/** A bell that records what rang; Node cannot answer `101`, so listening answers `200`. */
function recordingBell(rings: Array<Folder> = []): Deps["bell"] {
  return {
    listen: (): Promise<Response> =>
      Promise.resolve(new Response("listening", { status: 200 })),
    ring: (folder): void => {
      rings.push(folder)
    },
  }
}

function deps(
  store: Store = memoryStore(),
  reported: Array<unknown> = [],
  rings: Array<Folder> = []
): Deps {
  return {
    tokens: { routine: ROUTINE, home: HOME, archive: ARCHIVE },
    store,
    now: () => NOW,
    report: (error): void => {
      reported.push(error)
    },
    bell: recordingBell(rings),
  }
}

type Init = {
  readonly token?: string | null
  readonly body?: string
  readonly type?: string | null
  readonly headers?: Record<string, string>
}

function send(
  d: Deps,
  method: string,
  path: string,
  { token = ROUTINE, body, type = "application/json", headers = {} }: Init = {}
): Promise<Response> {
  const all = new Headers(headers)
  if (token !== null) all.set("authorization", `Bearer ${token}`)
  if (type !== null && body !== undefined) all.set("content-type", type)
  return handle(
    new Request(`https://mailbox.test${path}`, { method, headers: all, body }),
    d
  )
}

function put(
  d: Deps,
  folder: Folder,
  name: string,
  init: Init = {}
): Promise<Response> {
  return send(d, "PUT", `/v1/${folder}/items/${name}`, init)
}

async function json(response: Response): Promise<unknown> {
  return response.json()
}

/** A request whose body is a stream, with a count of how often it was pulled. */
function streamed(
  d: Deps,
  chunks: ReadonlyArray<Uint8Array>,
  headers: Record<string, string>
): { response: Promise<Response>; pulls: () => number } {
  const queue = [...chunks]
  let pulls = 0
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller): void {
        pulls += 1
        const next = queue.shift()
        if (next === undefined) controller.close()
        else controller.enqueue(next)
      },
    },
    { highWaterMark: 0 }
  )
  // `duplex` is not in Workers' RequestInit; Node requires it for a stream.
  const init = {
    method: "PUT",
    headers: {
      authorization: `Bearer ${ROUTINE}`,
      "content-type": "application/json",
      ...headers,
    },
    body,
    duplex: "half",
  }
  return {
    response: handle(
      new Request(`https://mailbox.test/v1/brief/items/${DIGEST_NAME}`, init),
      d
    ),
    pulls: () => pulls,
  }
}

describe("authentication", () => {
  it("a request without a token is refused before the store is touched", async () => {
    const { store, touched } = untouchable()
    const d = deps(store)
    for (const path of [
      "/v1/brief/items",
      `/v1/brief/items/${DIGEST_NAME}`,
      "/v1/nowhere",
      "/",
    ]) {
      const response = await send(d, "GET", path, { token: null })
      expect(response.status).toBe(401)
      expect(response.headers.get("www-authenticate")).toBe("Bearer")
      expect(await json(response)).toEqual({ error: "unauthorized" })
    }
    const put401 = await put(d, "brief", DIGEST_NAME, {
      token: null,
      body: DIGEST,
    })
    expect(put401.status).toBe(401)
    for (const header of [
      "Basic dGVzdA==",
      "Bearer",
      "Bearer ",
      "Bearer a b",
    ]) {
      const response = await send(d, "GET", "/v1/brief/items", {
        token: null,
        headers: { authorization: header },
      })
      expect(response.status).toBe(401)
    }
    expect(touched()).toBe(0)
  })

  it("a wrong token is refused", async () => {
    const { store, touched } = untouchable()
    const d = deps(store)
    for (const token of ["wrong", `${ROUTINE}x`, ROUTINE.slice(1), ""]) {
      const response = await send(d, "GET", "/v1/brief/items", { token })
      expect(response.status).toBe(401)
    }
    expect(touched()).toBe(0)
  })

  it("the scheme is case-insensitive and the token is exact", async () => {
    const d = deps()
    const response = await send(d, "GET", "/v1/brief/items", {
      token: null,
      headers: { authorization: `bearer ${ROUTINE}` },
    })
    expect(response.status).toBe(200)
  })

  it("a secret that is unset or empty authenticates no one", async () => {
    const { store, touched } = untouchable()
    const d: Deps = {
      ...deps(store),
      tokens: { routine: undefined, home: "", archive: undefined },
    }
    for (const token of ["", "undefined", "null", "empty"]) {
      const response = await send(d, "GET", "/v1/brief/items", { token })
      expect(response.status).toBe(401)
    }
    expect(touched()).toBe(0)
  })

  it("one secret set for two roles authenticates no one", async () => {
    const { store, touched } = untouchable()
    const shared = "test-shared-token"
    for (const tokens of [
      { routine: shared, home: shared, archive: ARCHIVE },
      { routine: ROUTINE, home: shared, archive: shared },
      { routine: shared, home: HOME, archive: shared },
    ]) {
      const d: Deps = { ...deps(store), tokens }
      for (const token of [shared, ROUTINE, HOME, ARCHIVE]) {
        const response = await send(d, "GET", "/v1/brief/items", { token })
        expect(response.status).toBe(401)
      }
    }
    expect(touched()).toBe(0)
  })
})

describe("roles", () => {
  it("the routine may put a digest and read every folder", async () => {
    const d = deps()
    expect(
      (
        await put(d, "decisions", DECISIONS_NAME, {
          token: HOME,
          body: DECISIONS,
        })
      ).status
    ).toBe(201)
    expect(
      (await put(d, "scout", SCOUTS_NAME, { token: HOME, body: SCOUTS })).status
    ).toBe(201)

    const added = await put(d, "brief", DIGEST_NAME, { body: DIGEST })
    expect(added.status).toBe(201)

    const held: ReadonlyArray<readonly [Folder, string]> = [
      ["brief", DIGEST_NAME],
      ["decisions", DECISIONS_NAME],
      ["scout", SCOUTS_NAME],
    ]
    for (const [folder, name] of held) {
      const listing = await send(d, "GET", `/v1/${folder}/items`)
      expect(listing.status).toBe(200)
      const item = await send(d, "GET", `/v1/${folder}/items/${name}`)
      expect(item.status).toBe(200)
    }
  })

  it("home may read brief, not decisions or scouts, and put only decisions and scouts", async () => {
    const d = deps()
    expect((await put(d, "brief", DIGEST_NAME, { body: DIGEST })).status).toBe(
      201
    )

    expect(
      (await send(d, "GET", "/v1/brief/items", { token: HOME })).status
    ).toBe(200)
    expect(
      (await send(d, "GET", `/v1/brief/items/${DIGEST_NAME}`, { token: HOME }))
        .status
    ).toBe(200)
    expect(
      (
        await put(d, "decisions", DECISIONS_NAME, {
          token: HOME,
          body: DECISIONS,
        })
      ).status
    ).toBe(201)
    expect(
      (await put(d, "scout", SCOUTS_NAME, { token: HOME, body: SCOUTS })).status
    ).toBe(201)

    expect(
      (
        await put(d, "brief", "digest-2026-10-22.json", {
          token: HOME,
          body: DIGEST,
        })
      ).status
    ).toBe(403)
    for (const folder of ["decisions", "scout"] as const) {
      expect(
        (await send(d, "GET", `/v1/${folder}/items`, { token: HOME })).status
      ).toBe(403)
    }
    expect(
      (
        await send(d, "GET", `/v1/decisions/items/${DECISIONS_NAME}`, {
          token: HOME,
        })
      ).status
    ).toBe(403)
    expect(
      (await send(d, "GET", `/v1/scout/items/${SCOUTS_NAME}`, { token: HOME }))
        .status
    ).toBe(403)

    expect(
      (
        await put(d, "decisions", "decisions-2026-10-22.json", {
          body: DECISIONS,
        })
      ).status
    ).toBe(403)
    expect(
      (await put(d, "scout", "scouts-20261022T000000.json", { body: SCOUTS }))
        .status
    ).toBe(403)
  })
})

describe("the routine's backfill of files only Drive holds (MB2)", () => {
  const OLD_DECISIONS = "decisions-2026-10-20.json"
  const OLD_SCOUTS = "scouts-20261022T235959.json"

  it("the routine puts a decisions or scouts file only Drive holds in brief, once, and home reads it", async () => {
    const d = deps()
    // The days from the phone's first share (2026-10-17) to the last before
    // it filed every Jobs file home (DRIVE_ONLY_ENDED, 2026-11-04).
    for (const [name, body] of [
      [OLD_DECISIONS, DECISIONS],
      ["decisions-2026-10-17.json", DECISIONS],
      ["decisions-2026-10-20-2.json", DECISIONS],
      ["decisions-2026-10-22-99.json", DECISIONS],
      ["decisions-2026-10-23.json", DECISIONS],
      ["decisions-2026-10-26-5.json", DECISIONS],
      ["decisions-2026-11-03.json", DECISIONS],
      ["scouts-20261017T000000.json", SCOUTS],
      [OLD_SCOUTS, SCOUTS],
      ["scouts-20261103T235959.json", SCOUTS],
    ] as const) {
      expect([name, (await put(d, "brief", name, { body })).status]).toEqual([
        name,
        201,
      ])
      expect((await put(d, "brief", name, { body })).status).toBe(200)
      const read = await send(d, "GET", `/v1/brief/items/${name}`, {
        token: HOME,
      })
      expect(read.status).toBe(200)
      expect(await read.text()).toBe(body)
    }
    expect(
      (
        await put(d, "brief", OLD_DECISIONS, {
          body: JSON.stringify({ schema: "some-ui.job-decisions/1", x: 1 }),
        })
      ).status
    ).toBe(409)
  })

  it("takes only a name the phone could have written before it filed every Jobs file home, and holds each to its own schema", async () => {
    const d = deps()
    for (const [name, body] of [
      // From the day the phone files every Jobs file home.
      ["decisions-2026-11-04.json", DECISIONS],
      ["decisions-2026-11-09-3.json", DECISIONS],
      ["scouts-20261104T000000.json", SCOUTS],
      // Before the phone could share one, or in no year it could.
      ["decisions-2026-10-16.json", DECISIONS],
      ["scouts-20261016T235959.json", SCOUTS],
      ["decisions-2025-10-20.json", DECISIONS],
      ["decisions-0000-00-00-99999.json", DECISIONS],
      // No day on the calendar, or no time on the clock.
      ["decisions-2026-09-99.json", DECISIONS],
      ["decisions-2026-02-30.json", DECISIONS],
      ["decisions-2026-10-00.json", DECISIONS],
      ["scouts-20261020T240000.json", SCOUTS],
      ["scouts-20261020T126000.json", SCOUTS],
      // A share number the phone never writes.
      ["decisions-2026-10-20-1.json", DECISIONS],
      ["decisions-2026-10-20-02.json", DECISIONS],
      ["decisions-2026-10-20-100.json", DECISIONS],
      // Not a decisions or scouts name at all.
      ["decision-2026-10-20.json", DECISIONS],
      ["decisions-2026-10-20.webm", DECISIONS],
      ["2026-10-20_sw-0001_voice-1.webm", DECISIONS],
    ] as const) {
      const response = await put(d, "brief", name, { body })
      expect([name, response.status]).toEqual([name, 422])
      expect(await json(response)).toEqual({
        error: "the name does not fit this folder",
      })
    }
    for (const [name, body, schema] of [
      [OLD_DECISIONS, SCOUTS, "some-ui.job-decisions/1"],
      [OLD_SCOUTS, DIGEST, "some-ui.job-scouts/1"],
      ["digest-2026-10-20.json", DECISIONS, "some-ui.job-digest/1"],
    ] as const) {
      const response = await put(d, "brief", name, { body })
      expect([name, response.status]).toEqual([name, 422])
      expect(await json(response)).toEqual({
        error: `the body's schema must be ${schema}`,
      })
    }
  })

  it("only the routine puts one, and only in brief", async () => {
    const d = deps()
    // Home may not put in brief; the archive role's put only restores.
    for (const [token, status] of [
      [HOME, 403],
      [ARCHIVE, 404],
    ] as const) {
      expect(
        (await put(d, "brief", OLD_DECISIONS, { token, body: DECISIONS }))
          .status
      ).toBe(status)
    }
    // The phone's folders take the phone's files, from home only.
    expect(
      (await put(d, "decisions", OLD_DECISIONS, { body: DECISIONS })).status
    ).toBe(403)
  })
})

describe("a week of Rust Rounds rides brief (MB2, RR12)", () => {
  const WEEK = JSON.stringify({
    schema: "some-ui.rust-week/1",
    id: "2026-w46",
    tickets: [{ id: "QM-311", program: "fn main() {}\n" }],
  })
  const NAME = "rust-week-2026-w46.json"

  it("the routine puts one in brief, and home reads it with the digests", async () => {
    const d = deps()
    expect((await put(d, "brief", NAME, { body: WEEK })).status).toBe(201)
    const read = await send(d, "GET", `/v1/brief/items/${NAME}`, {
      token: HOME,
    })
    expect(await read.text()).toBe(WEEK)
    const listed = await send(d, "GET", "/v1/brief/items", { token: HOME })
    expect(await json(listed)).toMatchObject({
      items: [expect.objectContaining({ name: NAME })],
    })
  })

  it("takes a /2 week, with its forks and academy, as it takes a /1 (RR25)", async () => {
    const d = deps()
    const v2 = JSON.stringify({
      schema: "some-ui.rust-week/2",
      id: "2026-w47",
      tickets: [
        {
          id: "TB-101",
          program: "fn main() {}\n",
          academy: [{ starter: "fn main() {}\n" }],
        },
      ],
    })
    const name = "rust-week-2026-w47.json"
    expect((await put(d, "brief", name, { body: v2 })).status).toBe(201)
    const read = await send(d, "GET", `/v1/brief/items/${name}`, {
      token: HOME,
    })
    expect(await read.text()).toBe(v2)
  })

  it("refuses a week whose name is not its id's, or another schema", async () => {
    const d = deps()
    const misnamed = await put(d, "brief", "rust-week-2026-w47.json", {
      body: WEEK,
    })
    expect(await json(misnamed)).toEqual({
      error: "the name must carry the week's id",
    })
    const noId = await put(d, "brief", NAME, {
      body: JSON.stringify({ schema: "some-ui.rust-week/1", id: "week-46" }),
    })
    expect(await json(noId)).toEqual({
      error: "id must be the week's, like 2026-w46",
    })
    const wrong = await put(d, "brief", NAME, { body: DIGEST })
    expect(await json(wrong)).toEqual({
      error:
        "the body's schema must be some-ui.rust-week/2 or some-ui.rust-week/1",
    })
    expect(
      (await put(d, "brief", "rust-week-2026-46.json", { body: WEEK })).status
    ).toBe(422)
  })
  it("takes a week revised to fold a focus in, under its own week's name (RR34, C2564)", async () => {
    const d = deps()
    for (const name of [
      "rust-week-2026-w46-r2.json",
      "rust-week-2026-w46-r10.json",
    ]) {
      expect((await put(d, "brief", name, { body: WEEK })).status).toBe(201)
    }
    for (const name of [
      "rust-week-2026-w46-r1.json",
      "rust-week-2026-w46-r02.json",
      "rust-week-2026-w47-r2.json",
    ]) {
      expect((await put(d, "brief", name, { body: WEEK })).status).toBe(422)
    }
  })
})

describe("a week of mock interview rides brief (MB2, IW4)", () => {
  const week = (fields: Record<string, unknown> = {}): string =>
    JSON.stringify({
      schema: "some-ui.interview-week/1",
      id: "2026-w47",
      questions: [{ id: "conflict" }, { id: "decision-c266" }],
      cards: [{ id: "invariant-rs1" }],
      ...fields,
    })
  const NAME = "interview-week-2026-w47.json"

  it("the routine puts one in brief, and home reads it with the digests", async () => {
    const d = deps()
    expect((await put(d, "brief", NAME, { body: week() })).status).toBe(201)
    // The second version, with ready answers (IW8), rides the same way.
    const second = week({ schema: "some-ui.interview-week/2" })
    expect((await put(deps(), "brief", NAME, { body: second })).status).toBe(
      201
    )
    const read = await send(d, "GET", `/v1/brief/items/${NAME}`, {
      token: HOME,
    })
    expect(await read.text()).toBe(week())
  })

  it("refuses a week whose name isn't its id's, or whose ids a take's ref can't name", async () => {
    const refused = async (body: string, name = NAME): Promise<unknown> =>
      json(await put(deps(), "brief", name, { body }))
    expect(await refused(week(), "interview-week-2026-w48.json")).toEqual({
      error: "the name must carry the week's id",
    })
    expect(await refused(week({ id: "2026-W47" }))).toEqual({
      error: "id must be the week's, like 2026-w47",
    })
    expect(await refused(week({ questions: [{ id: "read" }] }))).toEqual({
      error: "no question may be named read",
    })
    // A card may be named read: its ref is <week>:read:<card>.
    expect(
      (
        await put(deps(), "brief", NAME, {
          body: week({ cards: [{ id: "read" }] }),
        })
      ).status
    ).toBe(201)
    const slug = {
      error: "each card's id must be a kebab slug of at most 64 characters",
    }
    for (const id of ["Rs1", "a--b", "-a", "x".repeat(65), 7]) {
      expect(await refused(week({ cards: [{ id }] }))).toEqual(slug)
    }
    expect(
      await refused(week({ questions: [{ id: "a" }, { id: "a" }] }))
    ).toEqual({ error: "each question's id is used once" })
    expect(await refused(week({ cards: undefined }))).toEqual({
      error: "cards must be a list",
    })
    expect(await refused(DIGEST)).toEqual({
      error:
        "the body's schema must be some-ui.interview-week/2 or some-ui.interview-week/1",
    })
    expect(
      (
        await put(deps(), "brief", "interview-week-2026-47.json", {
          body: week(),
        })
      ).status
    ).toBe(422)
  })
})

describe("a real step's mock interview session rides brief (#3844)", () => {
  const session = (fields: Record<string, unknown> = {}): string =>
    JSON.stringify({
      schema: "some-ui.interview-week/3",
      id: "step-mail-18c2f",
      questions: [{ id: "pay" }],
      cards: [{ id: "epic-2931" }],
      ...fields,
    })
  const NAME = "interview-week-step-mail-18c2f.json"

  it("the routine puts one in brief", async () => {
    expect((await put(deps(), "brief", NAME, { body: session() })).status).toBe(
      201
    )
  })

  it("refuses one misnamed, of another version, or whose ids a take's ref can't name", async () => {
    const refused = async (body: string, name = NAME): Promise<unknown> =>
      json(await put(deps(), "brief", name, { body }))
    expect(
      await refused(session(), "interview-week-step-mail-other.json")
    ).toEqual({ error: "the name must carry the session's id" })
    expect(await refused(session({ id: "mail-18c2f" }))).toEqual({
      error: "id must be the step's session's, like step-mail-18c2f",
    })
    expect(await refused(session({ questions: [{ id: "read" }] }))).toEqual({
      error: "no question may be named read",
    })
    expect(
      await refused(session({ schema: "some-ui.interview-week/2" }))
    ).toEqual({
      error: "the body's schema must be some-ui.interview-week/3",
    })
  })
})

describe("an interview essay's script rides brief (MB2, IW6)", () => {
  const essay = (week: string): string =>
    JSON.stringify({
      schema: "some-ui.interview-essay/1",
      week: { id: week, from: "2026-11-16", to: "2026-11-22" },
      questions: [],
    })
  const ESSAY = essay("2026-w47")
  const NAME = "interview-essay-2026-w47.json"

  it("the routine puts one in brief, a correction as -r2, and home reads it", async () => {
    const d = deps()
    for (const name of [NAME, "interview-essay-2026-w47-r2.json"])
      expect((await put(d, "brief", name, { body: ESSAY })).status).toBe(201)
    const read = await send(d, "GET", `/v1/brief/items/${NAME}`, {
      token: HOME,
    })
    expect(await read.text()).toBe(ESSAY)
    expect(
      (await put(d, "brief", NAME, { body: ESSAY, token: HOME })).status
    ).toBe(403)
  })

  it("refuses a name not its week's, and a week that is no week", async () => {
    const d = deps()
    expect(
      await json(
        await put(d, "brief", "interview-essay-2026-w48.json", { body: ESSAY })
      )
    ).toEqual({ error: "the name must carry the week's id" })
    expect(
      await json(await put(d, "brief", NAME, { body: essay("week-47") }))
    ).toEqual({ error: "week.id must be the week's, like 2026-w46" })
  })
})

describe("A reading (MB2, #4697)", () => {
  const NOTE = "0f8fad5b-d9cb-469f-a165-70867728950e"
  const AS = `reading-${NOTE}.json`
  const NONE = {
    schema: "some-ui.reading/1",
    note: NOTE,
    ref: "2027-w01-rust:reflection",
    at: "2027-01-05T10:20:00Z",
    outcome: "none",
  }
  const REFUSED = {
    ...NONE,
    outcome: "refused",
    about: "Lifetimes in C++",
    why: "It isn't about Rust, TypeScript, React or Next.js.",
  }
  const BLOCKS = [
    { kind: "heading", text: "Capture" },
    { kind: "text", text: "A closure is a value." },
    { kind: "item", text: "It borrows by default." },
    { kind: "definition", term: "environment", text: "What it captures." },
    { kind: "law", text: "FnOnce ⊇ FnMut ⊇ Fn" },
    {
      kind: "code",
      language: "rust",
      text: 'fn main() {\n    println!("1");\n}',
      outcome: "prints",
      output: "1\n",
    },
    {
      kind: "source",
      url: "https://doc.rust-lang.org/reference/types/closure.html",
      version: "1.92",
      says: "A closure expression produces a closure value.",
    },
  ]
  const PAGE = { title: "Closures", covers: "What one holds.", blocks: BLOCKS }
  const WRITTEN = {
    ...NONE,
    outcome: "written",
    about: "Closures in Rust",
    page: PAGE,
  }
  const putOne = (body: unknown, name = AS, d = deps()): Promise<Response> =>
    put(d, "brief", name, { body: JSON.stringify(body) })

  it.each([NONE, REFUSED, WRITTEN])(
    "the routine puts one that says $outcome, and home reads it and puts none",
    async (body) => {
      const d = deps()
      expect((await putOne(body, AS, d)).status).toBe(201)
      const read = await send(d, "GET", `/v1/brief/items/${AS}`, {
        token: HOME,
      })
      expect(await read.json()).toEqual(body)
      const homes = await put(d, "brief", AS, {
        token: HOME,
        body: JSON.stringify(body),
      })
      expect(homes.status).toBe(403)
    }
  )

  const CARRIES =
    "a written one carries about and page, a refused one about and why, and none neither"
  const SHORT = "about and why must each be one line of at most 200 characters"
  const HEAD =
    "title and covers must each be one line of at most 200 characters"
  const TEXTS =
    "a block holds its kind's texts, all of them, whole, and nothing more"
  const NO_AUDIO =
    "a reading carries no audio, no data: address, and no run of 256 or more letters, digits or +/=_-, line breaks aside"
  /** Output cut in the middle of an emoji. */
  const HALF = {
    language: "rust",
    text: "x",
    outcome: "prints",
    output: "\ud83d",
  }
  const inPage = (over: object): object => ({
    ...WRITTEN,
    page: { ...PAGE, ...over },
  })
  const withBlock = (block: unknown): object =>
    inPage({ blocks: [...BLOCKS, block] })
  it.each<[string, unknown]>([
    ["the name must carry the note's id", { ...NONE, note: "another" }],
    [
      "ref must name what the note was said for",
      { ...NONE, ref: "what I said" },
    ],
    ["at must be when the routine answered", { ...NONE, at: "today" }],
    [
      "outcome must be written, refused or none",
      { ...NONE, outcome: "toString" },
    ],
    ["said is not part of a reading", { ...NONE, said: "Give me a reading." }],
    [CARRIES, { ...NONE, about: "Closures" }],
    [CARRIES, { ...REFUSED, page: PAGE }],
    [CARRIES, { ...REFUSED, why: undefined }],
    [CARRIES, { ...WRITTEN, page: undefined }],
    [CARRIES, { ...WRITTEN, why: "No." }],
    [SHORT, { ...REFUSED, why: "" }],
    [SHORT, { ...WRITTEN, about: "a".repeat(201) }],
    [
      "page must be its title, covers and blocks, nothing more",
      inPage({ said: "Give me a reading." }),
    ],
    [HEAD, inPage({ title: "Two\nlines" })],
    [HEAD, inPage({ covers: 3 })],
    ["blocks must be a list of at least one", inPage({ blocks: [] })],
    ["each block must be an object", withBlock("text")],
    [
      "a block's kind must be one a reading has",
      withBlock({ kind: "toString", text: "x" }),
    ],
    [TEXTS, withBlock({ kind: "text", text: "x", said: "y" })],
    [TEXTS, withBlock({ kind: "definition", text: "x" })],
    [TEXTS, withBlock({ kind: "law", text: 3 })],
    [TEXTS, withBlock({ kind: "definition", text: "x", said: "y" })],
    [TEXTS, withBlock({ kind: "code", ...HALF })],
    [TEXTS, inPage({ blocks: [{ kind: "law" }, ...BLOCKS] })],
    ["blocks must be a list of at least one", inPage({ blocks: "text" })],
    [
      "a block's kind must be one a reading has",
      withBlock({ kind: ["text"], text: "x" }),
    ],
    [
      "outcome must be written, refused or none",
      { ...NONE, outcome: ["none"] },
    ],
    ["ref must name what the note was said for", { ...NONE, ref: undefined }],
    [SHORT, { ...REFUSED, why: "Two\u2028lines" }],
    [SHORT, { ...REFUSED, why: " spaced" }],
    [SHORT, { ...REFUSED, why: "\ud83d" }],
    [
      NO_AUDIO,
      withBlock({ kind: "text", text: "data:audio/webm;base64,AAAA" }),
    ],
    [
      "a reading carries no Drive link",
      withBlock({ kind: "text", text: "https://drive.google.com/x" }),
    ],
  ])("refuses one: %s", async (error, body) => {
    const answer = await putOne(body)
    expect(answer.status).toBe(422)
    expect(await json(answer)).toEqual({ error })
  })

  it("takes a line of 200 characters, and none with a key given twice", async () => {
    const long = { ...REFUSED, about: "a".repeat(200) }
    expect((await putOne(long)).status).toBe(201)
    const twice = JSON.stringify(REFUSED).replace(
      '"about"',
      '"about":"All of what I said","about"'
    )
    const answer = await put(deps(), "brief", AS, { body: twice })
    expect(await json(answer)).toEqual({
      error: "a reading is written as JSON.stringify writes it",
    })
  })

  it("is named for the phone's id of a note, and nothing else", async () => {
    for (const name of [
      "reading-closures.json",
      `reading-${NOTE.toUpperCase()}.json`,
      `reading-${NOTE}-2.json`,
      `a-reading-${NOTE}.json`,
      `reading-${NOTE}-json`,
      `reading-${NOTE}0.json`,
      `reading-g${NOTE.slice(1)}.json`,
      `reading-${NOTE}.json.json`,
    ])
      expect(await json(await putOne(NONE, name))).toEqual({
        error: "the name does not fit this folder",
      })
  })
})

describe("Quickfire (MB2, #4469)", () => {
  const ID = "2027-w02-rust"
  const CARD = {
    kind: "knowledge",
    id: "q1",
    subject: "rust",
    level: "everyday",
    question: "Which print does the compiler refuse?",
    code: { language: "rust", text: "let w = v;" },
    choices: [
      { id: "A", text: "Both" },
      { id: "B", text: "Neither" },
    ],
  }
  const SET = {
    schema: "some-ui.quickfire-set/1",
    id: ID,
    topic: "rust",
    by: "claude-routine",
    opens: "2027-01-11T00:00:00-08:00",
    due: "2027-01-17T23:59:00-08:00",
    cards: [CARD],
  }
  const KEY = {
    schema: "some-ui.quickfire-key/1",
    set: ID,
    answers: [{ kind: "knowledge", card: "q1", right: "B" }],
  }
  const SET_AS = `quickfire-set-${ID}.json`
  const KEY_AS = `quickfire-key-${ID}.json`
  const ESSAY = {
    schema: "some-ui.cut-list/2",
    title: "Quickfire, week 2",
    stamp: { sources: ["paulgsc/some-ui@0f90e17"], date: "2027-01-18" },
    shots: [{ id: "intro" }],
  }
  const ESSAY_AS = "cards-essay-quickfire-2027-w02-2027-01-18.json"
  const putSet = (d: Deps, body: unknown, name = SET_AS): Promise<Response> =>
    put(d, "brief", name, { body: JSON.stringify(body) })
  const putKey = (d: Deps, body: unknown, name = KEY_AS): Promise<Response> =>
    put(d, "quickfire-key", name, { body: JSON.stringify(body) })

  it("the routine puts a key and reads it back, and it rings no one", async () => {
    const rings: Array<Folder> = []
    const d = deps(memoryStore(), [], rings)
    expect((await putKey(d, KEY)).status).toBe(201)
    expect((await putKey(d, KEY)).status).toBe(200)
    const read = await send(d, "GET", `/v1/quickfire-key/items/${KEY_AS}`)
    expect(await read.text()).toBe(JSON.stringify(KEY))
    expect(rings).toEqual([])
  })

  const AT = "/v1/quickfire-key"
  const SHA = createHash("sha256").update(JSON.stringify(KEY)).digest("hex")
  /** Everything a token may try on the key. */
  const tried = (d: Deps, token: string): Promise<Array<Response>> =>
    Promise.all([
      send(d, "GET", `${AT}/items`, { token }),
      send(d, "GET", `${AT}/items/${KEY_AS}`, { token }),
      put(d, "quickfire-key", KEY_AS, { token, body: JSON.stringify(KEY) }),
      send(d, "DELETE", `${AT}/items/${KEY_AS}`, {
        token,
        headers: { "if-match": `"${SHA}"` },
      }),
      send(d, "GET", `${AT}/archived`, { token }),
      send(d, "GET", `${AT}/wanted`, { token }),
      send(d, "PUT", `${AT}/wanted/${KEY_AS}`, { token }),
    ])

  it("takes a week's later rounds, 2 to 7, each under its own id (#4696)", async () => {
    const d = deps()
    for (const round of [2, 3, 4, 5, 6, 7]) {
      const id = `${ID}-${round}`
      const [set, key] = [
        `quickfire-set-${id}.json`,
        `quickfire-key-${id}.json`,
      ]
      expect((await putKey(d, { ...KEY, set: id }, key)).status).toBe(201)
      expect((await putSet(d, { ...SET, id }, set)).status).toBe(201)
      const read = await send(d, "GET", `/v1/brief/items/${set}`, {
        token: HOME,
      })
      expect(read.status).toBe(200)
      expect((await putSet(d, SET, set)).status).toBe(422)
      expect(
        (await putSet(d, { ...SET, id, topic: "react" }, set)).status
      ).toBe(422)
    }
    for (const round of ["0", "1", "8", "02", "10", "r2", "", "2-2"]) {
      const id = `${ID}-${round}`
      expect(
        (await putKey(d, { ...KEY, set: id }, `quickfire-key-${id}.json`))
          .status
      ).toBe(422)
      expect(
        (await putSet(d, { ...SET, id }, `quickfire-set-${id}.json`)).status
      ).toBe(422)
    }
  })

  it("home's token lists, reads, puts, archives and asks for no key, its week over or not", async () => {
    for (const now of ["2027-01-12T00:00:00Z", "2027-06-01T00:00:00Z"]) {
      const d: Deps = { ...deps(), now: () => new Date(now) }
      expect((await putKey(d, KEY)).status).toBe(201)
      for (const answer of await tried(d, HOME)) {
        expect(answer.status).toBe(403)
        expect(await answer.text()).not.toContain("quickfire-key-")
      }
    }
  })

  it("the archive token reads a key only once its week is over, then archives it as any file", async () => {
    let now = new Date("2027-01-11T12:00:00Z")
    const d: Deps = { ...deps(), now: () => now }
    const read = (): Promise<Response> =>
      send(d, "GET", `${AT}/items/${KEY_AS}`, { token: ARCHIVE })
    const drop = (): Promise<Response> =>
      send(d, "DELETE", `${AT}/items/${KEY_AS}`, {
        token: ARCHIVE,
        headers: { "if-match": `"${SHA}"` },
      })
    expect((await putKey(d, KEY)).status).toBe(201)
    // The set is due Sunday, January 17, at 23:59 Pacific.
    for (const early of ["2027-01-11T12:00:00Z", "2027-01-18T07:59:59Z"]) {
      now = new Date(early)
      const refused = await read()
      expect(refused.status).toBe(403)
      expect(await json(refused)).toEqual({
        error: "a key is read only once its week is over",
      })
      expect((await drop()).status).toBe(422)
    }
    now = new Date("2027-01-18T08:00:00Z")
    expect(await (await read()).text()).toBe(JSON.stringify(KEY))
    now = new Date("2027-04-12T00:00:00Z")
    expect((await drop()).status).toBe(200)
    expect((await read()).status).toBe(410)
    // The routine asks for it back as for any record, and home restores it.
    expect((await send(d, "PUT", `${AT}/wanted/${KEY_AS}`)).status).toBe(202)
    const back = await put(d, "quickfire-key", KEY_AS, {
      token: ARCHIVE,
      body: JSON.stringify(KEY),
    })
    expect(back.status).toBe(201)
  })

  it("the archive token reads a later round's key no sooner than its week's end", async () => {
    let now = new Date("2027-01-18T07:59:59Z")
    const d: Deps = { ...deps(), now: () => now }
    const name = `quickfire-key-${ID}-2.json`
    expect((await putKey(d, { ...KEY, set: `${ID}-2` }, name)).status).toBe(201)
    const read = (token: string): Promise<Response> =>
      send(d, "GET", `${AT}/items/${name}`, { token })
    expect((await read(ARCHIVE)).status).toBe(403)
    now = new Date("2027-01-18T08:00:00Z")
    expect((await read(ARCHIVE)).status).toBe(200)
    expect((await read(HOME)).status).toBe(403)
  })

  it("refuses an index of no moment, or whose sets are no list", async () => {
    expect(await json(await putIndex({ ...INDEX, asOf: "Monday" }))).toEqual({
      error: "asOf must be when home last took in what the index counts",
    })
    expect(await json(await putIndex({ ...INDEX, sets: {} }))).toEqual({
      error: "sets must be a list",
    })
  })

  it("the week of a key is its ISO week, in a year of 53 and across New Year", () => {
    const open = (week: string, now: string): boolean =>
      isKeyOpen(`quickfire-key-${week}-rust.json`, new Date(now))
    // 2026-w53 runs December 28 to January 3; 2027-w01 starts January 4.
    expect(open("2026-w53", "2027-01-04T07:59:59Z")).toBe(false)
    expect(open("2026-w53", "2027-01-04T08:00:00Z")).toBe(true)
    expect(open("2027-w01", "2027-01-11T07:59:59Z")).toBe(false)
    expect(open("2027-w01", "2027-01-11T08:00:00Z")).toBe(true)
    // A later round's key opens with its week, never sooner.
    const later = "quickfire-key-2027-w01-rust-2.json"
    expect(isKeyOpen(later, new Date("2027-01-11T07:59:59Z"))).toBe(false)
    expect(isKeyOpen(later, new Date("2027-01-11T08:00:00Z"))).toBe(true)
    expect(isKeyOpen("quickfire-set-2020-w01-rust.json", NOW)).toBe(false)
  })

  it("knows the words the set's own schema does", () => {
    const schema = readFileSync(
      fileURLToPath(
        new URL(
          "../../../../packages/ui/interview-week/src/lib/quickfire/set.ts",
          import.meta.url
        ).href
      ),
      "utf8"
    )
    const words = (pattern: RegExp): Array<string> =>
      [...(pattern.exec(schema)?.[1] ?? "").matchAll(/"([a-z]+)"/g)].map(
        ([, word = ""]) => word
      )
    const subjects = words(/SUBJECTS = \[([^\]]+)\]/)
    expect([...TOPICS]).toEqual([
      ...subjects,
      ...words(/TOPICS = \[\.\.\.SUBJECTS, ([^\]]+)\]/),
    ])
    expect([...LEVELS]).toEqual(words(/LEVELS = \[([^\]]+)\]/))
    expect([...LANGUAGES]).toEqual(words(/language: z\.enum\(\[([^\]]+)\]/))
    const kinds = [...schema.matchAll(/kind: z\.literal\("([a-z]+)"\)/g)].map(
      ([, kind = ""]) => kind
    )
    expect([...KINDS]).toEqual(kinds)
  })

  it("home reads a set and the essay that tells its answers, and puts neither", async () => {
    const d = deps()
    const essay = JSON.stringify(ESSAY)
    const files = [
      [SET_AS, JSON.stringify(SET)],
      [ESSAY_AS, essay],
    ] as const
    for (const [name, body] of files) {
      expect((await put(d, "brief", name, { body })).status).toBe(201)
      const read = await send(d, "GET", `/v1/brief/items/${name}`, {
        token: HOME,
      })
      expect(await read.text()).toBe(body)
      expect((await put(d, "brief", name, { body, token: HOME })).status).toBe(
        403
      )
    }
  })

  it("takes the essay interview-week builds of a week, under its own day alone", async () => {
    // The builder's own sample (`essay.test.ts` holds that it writes this file),
    // so the Worker takes what the routine will put.
    const body = readFileSync(
      fileURLToPath(
        new URL(
          "../../../../packages/video-render/src/sample/videos/quickfire/cut-list.json",
          import.meta.url
        ).href
      ),
      "utf8"
    )
    expect((await put(deps(), "brief", ESSAY_AS, { body })).status).toBe(201)
    const other = "cards-essay-quickfire-2027-w02-2027-01-19.json"
    expect((await put(deps(), "brief", other, { body })).status).toBe(422)
  })

  it("refuses a cards essay of another day, with no scenes, or misnamed", async () => {
    const refusal = async (body: unknown, name = ESSAY_AS): Promise<unknown> =>
      json(await put(deps(), "brief", name, { body: JSON.stringify(body) }))
    expect(
      await refusal(ESSAY, "cards-essay-quickfire-2027-w02-2027-01-19.json")
    ).toEqual({ error: "stamp.date must be the day the name carries" })
    expect(await refusal({ ...ESSAY, stamp: undefined })).toEqual({
      error: "stamp.date must be the day the name carries",
    })
    expect(await refusal({ ...ESSAY, shots: [] })).toEqual({
      error: "shots must be a list of at least one",
    })
    // A day no calendar has, though the name and the stamp agree.
    expect(
      await refusal(
        { ...ESSAY, stamp: { ...ESSAY.stamp, date: "2027-02-30" } },
        "cards-essay-quickfire-2027-02-30.json"
      )
    ).toEqual({ error: "stamp.date must be the day the name carries" })
    const longest = `cards-essay-${"a".repeat(99)}-2027-01-18.json`
    expect(
      (await put(deps(), "brief", longest, { body: JSON.stringify(ESSAY) }))
        .status
    ).toBe(201)
    for (const name of [
      "cards-essay-2027-01-18.json",
      "cards-essay-Quickfire-2027-01-18.json",
      `cards-essay-${"a".repeat(100)}-2027-01-18.json`,
    ]) {
      const answer = await put(deps(), "brief", name, {
        body: JSON.stringify(ESSAY),
      })
      expect(answer.status).toBe(422)
    }
  })

  it.each<[string, unknown, string]>([
    [
      "a card that says which is right",
      { ...SET, cards: [{ ...CARD, right: "B" }] },
      "right is not part of a card",
    ],
    [
      "a choice that says it is right",
      {
        ...SET,
        cards: [{ ...CARD, choices: [{ id: "A", text: "Both", right: true }] }],
      },
      "right is not part of a choice",
    ],
    [
      "a proof in the code",
      { ...SET, cards: [{ ...CARD, code: { ...CARD.code, proof: "E0382" } }] },
      "proof is not part of a card's code",
    ],
    [
      "answers beside the cards",
      { ...SET, answers: KEY.answers },
      "answers is not part of a Quickfire set",
    ],
    [
      "an answer inside a text",
      { ...SET, cards: [{ ...CARD, level: { right: "B" } }] },
      "a card's level must be text",
    ],
    [
      "an answer for a kind",
      { ...SET, cards: [{ ...CARD, kind: "the right one is A" }] },
      "a card's kind, subject and level must be words a set knows",
    ],
    [
      "an answer for a level",
      { ...SET, cards: [{ ...CARD, level: "B" }] },
      "a card's kind, subject and level must be words a set knows",
    ],
    [
      "an answer for a subject",
      { ...SET, cards: [{ ...CARD, subject: "B" }] },
      "a card's kind, subject and level must be words a set knows",
    ],
    [
      "an answer after the sixth choice, with no letter",
      {
        ...SET,
        cards: [
          {
            ...CARD,
            choices: [
              ...[..."ABCDEF"].map((id) => ({ id, text: id })),
              { text: "The right one is B" },
            ],
          },
        ],
      },
      "choices are lettered A to F, in order",
    ],
    [
      "an answer for its day",
      { ...SET, opens: "q1 is B" },
      "opens and due must be instants",
    ],
    [
      "an answer for its deadline",
      { ...SET, due: "q1 is B" },
      "opens and due must be instants",
    ],
    [
      "an answer for its writer",
      { ...SET, by: "q1 is B" },
      "by must be the routine's name, like claude-routine",
    ],
    [
      "an answer in a card's id",
      { ...SET, cards: [{ ...CARD, id: "b-is-right" }] },
      "cards are numbered q1 on, in order",
    ],
    [
      "an answer in a choice's id",
      {
        ...SET,
        cards: [{ ...CARD, choices: [{ id: "A (right)", text: "x" }] }],
      },
      "choices are lettered A to F, in order",
    ],
    [
      "an answer for a language",
      { ...SET, cards: [{ ...CARD, code: { ...CARD.code, language: "A" } }] },
      "a card's code's language must be rust or typescript",
    ],
    [
      "another topic than its id's",
      { ...SET, topic: "react" },
      "topic must be the id's",
    ],
    [
      "more than a topic for its topic",
      { ...SET, topic: "w02-rust" },
      "topic must be the id's",
    ],
    [
      "a list for its topic",
      { ...SET, topic: ["rust"] },
      "a Quickfire set's topic must be text",
    ],
    [
      "a card of no kind",
      { ...SET, cards: [{ ...CARD, kind: undefined }] },
      "a card's kind, subject and level must be words a set knows",
    ],
    [
      "choices that are no list",
      { ...SET, cards: [{ ...CARD, choices: undefined }] },
      "a card's choices must be a list",
    ],
    ["no cards", { ...SET, cards: [] }, "cards must be a list of at least one"],
    [
      "a topic no set has",
      { ...SET, id: "2027-w02-cobol" },
      "id must be the set's week and topic, like 2027-w02-rust",
    ],
    [
      "another set's id",
      { ...SET, id: "2027-w03-rust" },
      "the name must carry the set's id",
    ],
  ])("refuses a set with %s", async (_, body, error) => {
    const answer = await putSet(deps(), body)
    expect(answer.status).toBe(422)
    expect(await json(answer)).toEqual({ error })
  })

  it("takes a set as the routine writes it, and refuses one with a key given twice", async () => {
    const twice = JSON.stringify(SET).replace(
      '"choices":',
      '"choices":[{"id":"B","text":"Neither","right":true}],"choices":'
    )
    const answer = await put(deps(), "brief", SET_AS, { body: twice })
    expect(await json(answer)).toEqual({
      error: "a Quickfire set is written as JSON.stringify writes it",
    })
    const written = `${JSON.stringify(SET, null, 2)}\n`
    expect((await put(deps(), "brief", SET_AS, { body: written })).status).toBe(
      201
    )
  })

  const PICK = {
    choice: "B",
    at: "2027-01-12T18:00:00.000Z",
    receivedAt: "2027-01-12T18:00:02.000Z",
  }
  const RECORD = {
    set: ID,
    opens: SET.opens,
    due: SET.due,
    closed: true,
    cards: [
      {
        card: "q1",
        kind: "knowledge",
        pick: PICK,
        picks: [PICK],
        takes: [{ take: "note-1", recordedAt: "2027-01-12T18:01:00.000Z" }],
      },
    ],
  }
  const INDEX = {
    schema: "some-ui.routine-index/1",
    routine: "quickfire",
    asOf: "2027-01-17T23:59:00.000-08:00",
    sets: [RECORD],
  }
  const putIndex = (body: unknown): Promise<Response> =>
    put(deps(), "index", "index-quickfire-20270118T090000000Z.json", {
      token: HOME,
      body: JSON.stringify(body),
    })

  it("home puts what was picked and said in each set, its week over or not", async () => {
    expect((await putIndex(INDEX)).status).toBe(201)
    const open = { ...RECORD, set: `${ID}-2`, closed: false }
    expect((await putIndex({ ...INDEX, sets: [RECORD, open] })).status).toBe(
      201
    )
    expect((await putIndex({ ...INDEX, asOf: null, sets: [] })).status).toBe(
      201
    )
  })

  it.each<[string, unknown, string]>([
    ...[null, "yes", undefined].map((closed): [string, unknown, string] => [
      `a set whose closed is ${String(closed)}`,
      [{ ...RECORD, closed }],
      "each set's closed must say whether its week is over",
    ]),
    ...["-8", "-1", "-2-2", "-r2"].map((round): [string, unknown, string] => [
      `a round ${round} no set has`,
      [{ ...RECORD, set: `${ID}${round}` }],
      "each set's set must be its id, like 2027-w02-rust",
    ]),
    [
      "a week no year has",
      [{ ...RECORD, set: "2027-w99-rust" }],
      "each set's set must be its id, like 2027-w02-rust",
    ],
    ["a set twice", [RECORD, RECORD], "each set is named once"],
    [
      "a set by no set's id",
      [{ ...RECORD, set: "2027-w02" }],
      "each set's set must be its id, like 2027-w02-rust",
    ],
    [
      "a card with no takes",
      [{ ...RECORD, cards: [{ ...RECORD.cards[0], takes: null }] }],
      "each set's cards must be a list, each with its picks and takes",
    ],
    [
      "a card with no picks",
      [{ ...RECORD, cards: [{ ...RECORD.cards[0], picks: null }] }],
      "each set's cards must be a list, each with its picks and takes",
    ],
    [
      "anything beside a set's record",
      [{ ...RECORD, title: "x" }],
      "each set is its set, opens, due, closed and cards, and nothing else",
    ],
  ])("refuses an index with %s", async (_, sets, error) => {
    expect(await json(await putIndex({ ...INDEX, sets }))).toEqual({ error })
  })

  it("refuses a key for another set, with no answers, or sent as a set", async () => {
    const d = deps()
    for (const [body, error] of [
      [{ ...KEY, set: "2027-w03-rust" }, "the name must carry the set's id"],
      [{ ...KEY, answers: [] }, "answers must be a list of at least one"],
      [{ ...KEY, cards: [] }, "cards is not part of a Quickfire key"],
    ] as const) {
      expect(await json(await putKey(d, body))).toEqual({ error })
    }
    expect((await putSet(d, KEY)).status).toBe(422)
    expect(
      (await put(d, "brief", KEY_AS, { body: JSON.stringify(KEY) })).status
    ).toBe(422)
  })
})

describe("a next step's brief rides brief (MB2, JOBMAIL-STEP)", () => {
  /** job-desk's own sample, so the Worker takes what the schema's owner writes. */
  const BRIEF = readFileSync(
    fileURLToPath(
      new URL(
        "../../../../packages/job-desk/src/sample.brief.json",
        import.meta.url
      ).href
    ),
    "utf8"
  )
  const BRIEF_BODY: Record<string, unknown> = JSON.parse(BRIEF)
  const id = String(BRIEF_BODY.outcomeId)
  const BRIEF_AS = `job-brief-${id}.json`

  it("the mail pass puts one, a correction as -r2, and home reads it", async () => {
    const d = deps()
    for (const name of [BRIEF_AS, `job-brief-${id}-r2.json`])
      expect((await put(d, "brief", name, { body: BRIEF })).status).toBe(201)
    expect((await put(d, "brief", BRIEF_AS, { body: BRIEF })).status).toBe(200)
    const read = await send(d, "GET", `/v1/brief/items/${BRIEF_AS}`, {
      token: HOME,
    })
    expect(await read.text()).toBe(BRIEF)
    expect(
      (await put(d, "brief", BRIEF_AS, { body: BRIEF, token: HOME })).status
    ).toBe(403)
  })

  it.each(["some-ui.job-brief/3", "some-ui.job-brief/2"])(
    "still takes a deck put as %s, kept readable",
    async (schema) => {
      const body = JSON.stringify({ ...BRIEF_BODY, schema })
      expect((await put(deps(), "brief", BRIEF_AS, { body })).status).toBe(201)
    }
  )

  it("takes every ask of the fictional inbox as a /4 deck beside its event, two from one message included (#4550)", async () => {
    const samples: ReadonlyArray<{
      event: { id: string; schema: string; outcome: string }
      request: unknown
      applied: unknown
    }> = JSON.parse(
      readFileSync(
        fileURLToPath(
          new URL(
            "../../../../packages/job-desk/src/sample.requests.json",
            import.meta.url
          ).href
        ),
        "utf8"
      )
    )
    const cards = BRIEF_BODY.cards
    if (!Array.isArray(cards)) throw new Error("the sample's cards")
    const d = deps()
    for (const { event, request, applied } of samples) {
      const deck = JSON.stringify({
        ...BRIEF_BODY,
        schema: "some-ui.job-brief/4",
        outcomeId: event.id,
        outcome: event.outcome,
        cards: [request, applied, ...cards.slice(1)],
      })
      const kind =
        event.schema === "some-ui.job-waiting/1" ? "waiting" : "outcome"
      for (const [folder, name, body] of [
        ["outcome", `${kind}-${event.id}.json`, JSON.stringify(event)],
        ["brief", `job-brief-${event.id}.json`, deck],
      ] as const) {
        const response = await put(d, folder, name, { body })
        expect([name, response.status]).toEqual([name, 201])
      }
    }
    expect(samples.map((s) => s.event.id)).toContain("mail-18f0000000000015-a2")
  })

  it("holds it to its own name and outcome, and takes no prep plan", async () => {
    const d = deps()
    expect(
      await json(await put(d, "brief", "job-brief-other.json", { body: BRIEF }))
    ).toEqual({ error: "the name must carry the outcome's id" })
    for (const name of [`job-brief-${id}-r1.json`, `job-prep-${id}.json`])
      expect((await put(d, "brief", name, { body: BRIEF })).status).toBe(422)
    expect(
      (
        await put(d, "brief", BRIEF_AS, {
          body: JSON.stringify({
            ...BRIEF_BODY,
            schema: "some-ui.job-brief/1",
          }),
        })
      ).status
    ).toBe(422)
  })

  it.each([
    [{ ...BRIEF_BODY, email: "the reply's words" }, "email is not part of"],
    [{ ...BRIEF_BODY, kind: "brief" }, "kind is not part of"],
    [{ ...BRIEF_BODY, outcome: "rejected" }, "outcome must be one that waits"],
    [{ ...BRIEF_BODY, outcomeId: "a b" }, "outcomeId must be"],
    [{ ...BRIEF_BODY, cards: [] }, "cards must be a list"],
  ])("refuses the brief %j", async (body, why) => {
    const response = await put(deps(), "brief", BRIEF_AS, {
      body: JSON.stringify(body),
    })
    expect([response.status, await response.text()]).toEqual([
      422,
      expect.stringContaining(why),
    ])
  })
})

describe("a Rust Rounds essay's script rides brief (MB2, RR16)", () => {
  const essay = (week: string): string =>
    JSON.stringify({
      schema: "some-ui.rust-essay/1",
      week: { id: week, from: "2026-11-09", to: "2026-11-15" },
      tickets: [],
    })
  const ESSAY = essay("2026-w46")
  const NAME = "rust-essay-2026-w46.json"

  it("the routine puts one in brief, home reads it with the digests, and it rings", async () => {
    const rings: Array<Folder> = []
    const d = deps(memoryStore(), [], rings)
    expect((await put(d, "brief", NAME, { body: ESSAY })).status).toBe(201)
    expect(rings).toEqual(["brief"])
    const read = await send(d, "GET", `/v1/brief/items/${NAME}`, {
      token: HOME,
    })
    expect(await read.text()).toBe(ESSAY)
    const listed = await send(d, "GET", "/v1/brief/items", { token: HOME })
    expect(await json(listed)).toMatchObject({
      items: [expect.objectContaining({ name: NAME })],
    })
    expect(
      (await put(d, "brief", NAME, { body: ESSAY, token: HOME })).status
    ).toBe(403)
  })

  it("takes a correction as -r2 and on, never -r1 or -r0", async () => {
    const d = deps()
    for (const name of [
      "rust-essay-2026-w46-r2.json",
      "rust-essay-2026-w46-r10.json",
    ]) {
      const response = await put(d, "brief", name, { body: ESSAY })
      expect([name, response.status]).toEqual([name, 201])
    }
    for (const name of [
      "rust-essay-2026-w46-r1.json",
      "rust-essay-2026-w46-r0.json",
      "rust-essay-2026-w46-r02.json",
      "rust-essay-2026-w46-r.json",
    ]) {
      const response = await put(d, "brief", name, { body: ESSAY })
      expect([name, response.status]).toEqual([name, 422])
    }
  })

  it("refuses an essay whose name is not its week's, or another schema", async () => {
    const d = deps()
    for (const name of [
      "rust-essay-2026-w47.json",
      "rust-essay-2026-w47-r2.json",
    ]) {
      const misnamed = await put(d, "brief", name, { body: ESSAY })
      expect(await json(misnamed)).toEqual({
        error: "the name must carry the week's id",
      })
    }
    for (const body of [
      essay("week-46"),
      JSON.stringify({ schema: "some-ui.rust-essay/1", week: "2026-w46" }),
      JSON.stringify({ schema: "some-ui.rust-essay/1" }),
    ]) {
      expect(await json(await put(d, "brief", NAME, { body }))).toEqual({
        error: "week.id must be the week's, like 2026-w46",
      })
    }
    const wrong = await put(d, "brief", NAME, { body: DIGEST })
    expect(await json(wrong)).toEqual({
      error: "the body's schema must be some-ui.rust-essay/1",
    })
    expect(
      (await put(d, "brief", "rust-essay-2026-46.json", { body: ESSAY })).status
    ).toBe(422)
  })
})

describe("the build-journal session's list of the takes Drive holds (MB2, HF11)", () => {
  const SHA_A = "a".repeat(64)
  const SHA_B = `${"0123456789abcdef".repeat(4)}`
  const LIST = {
    schema: "some-ui.drive-takes/1",
    at: "2026-11-01T09:15:00.000Z",
    takes: [{ sha256: SHA_A }, { sha256: SHA_B }],
  }
  const NAME = "drive-takes-20261101T091500Z.json"

  it("the routine puts one in brief, once, and home reads it there", async () => {
    const d = deps()
    const body = JSON.stringify(LIST)
    expect((await put(d, "brief", NAME, { body })).status).toBe(201)
    expect((await put(d, "brief", NAME, { body })).status).toBe(200)
    expect(
      (
        await put(d, "brief", NAME, {
          body: JSON.stringify({ ...LIST, takes: [] }),
        })
      ).status
    ).toBe(409)
    const read = await send(d, "GET", `/v1/brief/items/${NAME}`, {
      token: HOME,
    })
    expect(read.status).toBe(200)
    expect(await read.text()).toBe(body)
    // Home lists it with the digests, so it needs no listing of its own.
    const listed = await send(d, "GET", "/v1/brief/items", { token: HOME })
    expect(await json(listed)).toMatchObject({
      items: [expect.objectContaining({ name: NAME })],
    })
    // A folder the phone puts in does not take its name.
    expect(
      (await put(d, "decisions", NAME, { token: HOME, body })).status
    ).toBe(422)
  })

  it("takes an empty list: Drive holds no takes yet", async () => {
    const d = deps()
    const body = JSON.stringify({ ...LIST, takes: [] })
    expect((await put(d, "brief", NAME, { body })).status).toBe(201)
  })

  it("takes only SHA-256s and when Drive was listed: no audio, no Drive file or link", async () => {
    const d = deps()
    const shapes: ReadonlyArray<readonly [unknown, string]> = [
      [
        { ...LIST, audio: "UklGRg==" },
        "a list of takes carries no audio: Drive and home keep it",
      ],
      [
        { ...LIST, driveFolder: "x" },
        "a list of takes names no Drive file or link",
      ],
      [{ ...LIST, folder: "takes" }, "folder is not part of a list of takes"],
      [
        { ...LIST, takes: [{ sha256: SHA_A, fileId: "1AbC" }] },
        "a list of takes names no Drive file or link",
      ],
      [
        { ...LIST, takes: [{ sha256: SHA_A, name: "take.webm" }] },
        "name is not part of a take: only its sha256",
      ],
      [
        { ...LIST, takes: [{ sha256: SHA_A, bytes: 3 }] },
        "a list of takes carries no audio: Drive and home keep it",
      ],
      [
        {
          ...LIST,
          takes: [{ sha256: SHA_A }],
          note: "https://drive.google.com/file/d/1AbC",
        },
        "a list of takes names no Drive file or link",
      ],
      [
        { ...LIST, takes: [{ sha256: SHA_A.toUpperCase() }] },
        "sha256 must be the recording's SHA-256, in lower-case hex",
      ],
      [
        { ...LIST, takes: [{ sha256: "a".repeat(63) }] },
        "sha256 must be the recording's SHA-256, in lower-case hex",
      ],
      [{ ...LIST, takes: [SHA_A] }, "each take must be an object"],
      [
        { ...LIST, takes: [{ sha256: SHA_A }, { sha256: SHA_A }] },
        "each take is named once",
      ],
      [{ ...LIST, takes: { sha256: SHA_A } }, "takes must be a list"],
      [{ ...LIST, at: "today" }, "at must be when Drive's takes were listed"],
      [
        { ...LIST, at: "2026-11-01T09:15:01.000Z" },
        "the name must carry when Drive's takes were listed, in UTC",
      ],
      [
        {
          ...LIST,
          takes: Array.from({ length: 10_001 }, (_, n) => ({
            sha256: n.toString(16).padStart(64, "0"),
          })),
        },
        "takes may name at most 10000",
      ],
    ]
    for (const [body, why] of shapes) {
      const answer = await put(d, "brief", NAME, { body: JSON.stringify(body) })
      expect([why, answer.status]).toEqual([why, 422])
      expect(await json(answer)).toEqual({ error: why })
    }
    for (const name of [
      "drive-takes-20261101T091500.json",
      "drive-takes-2026-11-01.json",
      "drive-takes-20261101T091500Z.webm",
      "takes-20261101T091500Z.json",
    ]) {
      const answer = await put(d, "brief", name, {
        body: JSON.stringify(LIST),
      })
      expect([name, answer.status]).toEqual([name, 422])
    }
    const wrong = await put(d, "brief", NAME, { body: DIGEST })
    expect(await json(wrong)).toEqual({
      error: "the body's schema must be some-ui.drive-takes/1",
    })
  })

  it("refuses a key given twice, whose first value JSON.parse would drop unread", async () => {
    const d = deps()
    const take = (inner: string): string =>
      `{"schema":"${LIST.schema}","at":"${LIST.at}","takes":[${inner}]}`
    // A Drive id under a key the last value then hides, in a take and at the top.
    for (const body of [
      take(`{"sha256":"1AbCdEfGhIjKlMnOp","sha256":"${SHA_A}"}`),
      take(`{"sha256":12345,"sha256":"${SHA_A}"}`),
      take(String.raw`{"sh\u0061256":"1AbC","sha256":"${SHA_A}"}`),
      `{"at":"1AbCdEfGhIjKlMnOp",${take(`{"sha256":"${SHA_A}"}`).slice(1)}`,
    ]) {
      const answer = await put(d, "brief", NAME, { body })
      expect([body, answer.status]).toEqual([body, 422])
      expect(await json(answer)).toEqual({ error: "each key is given once" })
    }
    // The same list, spaced and with each key once, is taken.
    const spaced = take(`{ "sha256" : "${SHA_A}" }`).replaceAll(",", ", ")
    expect((await put(d, "brief", NAME, { body: spaced })).status).toBe(201)
  })
})

describe("the routine's study files", () => {
  const SCENE = JSON.stringify({
    schema: "some-ui.routine-scene/1",
    answers: "2026-10-13_morning-drama_session-",
    title: "TOPIK 2 · 로맨스 · 첫 만남",
    decks: [],
  })
  const DRAMA = JSON.stringify({
    schema: "some-ui.routine-drama/1",
    answers: "drama-20261013T145200123Z",
    tree: {},
  })
  // As the phone names a reflection: every session id starts `session-`.
  const RUN = JSON.stringify({
    schema: "some-ui.routine-run/1",
    routine: "reflections",
    startedAt: "2026-10-13T16:02:08Z",
  })
  const SCENE_NAME = "scene-2026-10-13_morning-drama_session-.json"
  const DRAMA_NAME = "drama-20261013T145200123Z.json"
  const RUN_NAME = "run-reflections-20261013T160208Z.json"

  it("the routine puts a scene, a drama and a run, and home reads them and may not put them", async () => {
    const d = deps()
    expect((await put(d, "scene", SCENE_NAME, { body: SCENE })).status).toBe(
      201
    )
    expect((await put(d, "drama", DRAMA_NAME, { body: DRAMA })).status).toBe(
      201
    )
    expect((await put(d, "run", RUN_NAME, { body: RUN })).status).toBe(201)
    for (const [folder, name] of [
      ["scene", SCENE_NAME],
      ["drama", DRAMA_NAME],
      ["run", RUN_NAME],
    ] as const) {
      expect(
        (await send(d, "GET", `/v1/${folder}/items`, { token: HOME })).status
      ).toBe(200)
      expect(
        (await send(d, "GET", `/v1/${folder}/items/${name}`, { token: HOME }))
          .status
      ).toBe(200)
    }
    expect(
      (
        await put(d, "scene", "scene-2026-10-14_x_s-1.json", {
          token: HOME,
          body: SCENE,
        })
      ).status
    ).toBe(403)
    expect(
      (
        await put(d, "run", "run-reflections-20261014T160208Z.json", {
          token: HOME,
          body: RUN,
        })
      ).status
    ).toBe(403)
  })

  it("the routine reads them, lists what is archived and asks for one back; only the archive role archives them", async () => {
    const d = deps()
    await put(d, "scene", SCENE_NAME, { body: SCENE })
    await put(d, "drama", DRAMA_NAME, { body: DRAMA })
    await put(d, "run", RUN_NAME, { body: RUN })
    for (const [folder, name] of [
      ["scene", SCENE_NAME],
      ["drama", DRAMA_NAME],
      ["run", RUN_NAME],
    ] as const) {
      expect((await send(d, "GET", `/v1/${folder}/items/${name}`)).status).toBe(
        200
      )
      expect((await send(d, "GET", `/v1/${folder}/archived`)).status).toBe(200)
      expect(
        (await send(d, "PUT", `/v1/${folder}/wanted/${name}`)).status
      ).toBe(200)
      for (const token of [ROUTINE, HOME]) {
        expect(
          (
            await send(d, "DELETE", `/v1/${folder}/items/${name}`, {
              token,
              headers: { "if-match": `"${"0".repeat(64)}"` },
            })
          ).status
        ).toBe(403)
      }
      expect(
        (
          await send(d, "DELETE", `/v1/${folder}/items/${name}`, {
            token: ARCHIVE,
            headers: { "if-match": `"${"0".repeat(64)}"` },
          })
        ).status
      ).toBe(412)
    }
  })

  it("home puts which lessons were opened, and the routine reads it; neither the other way", async () => {
    const d = deps()
    const OPENED = JSON.stringify({
      schema: "some-ui.routine-opened/1",
      opened: ["scene/scene-a.json"],
    })
    const name = "opened-20261024T160208123Z.json"
    expect(
      (await put(d, "opened", name, { token: HOME, body: OPENED })).status
    ).toBe(201)
    expect((await send(d, "GET", `/v1/opened/items/${name}`)).status).toBe(200)
    expect((await send(d, "GET", "/v1/opened/items")).status).toBe(200)
    expect(
      (
        await put(d, "opened", "opened-20261024T160208124Z.json", {
          body: OPENED,
        })
      ).status
    ).toBe(403)
    expect(
      (await send(d, "GET", `/v1/opened/items/${name}`, { token: HOME })).status
    ).toBe(403)
    for (const wrong of [
      "opened-20261024T160208Z.json",
      "opened-2026-10-24.json",
      "opened-20261024T160208123Z.txt",
    ]) {
      expect([
        wrong,
        (await put(d, "opened", wrong, { token: HOME, body: OPENED })).status,
      ]).toEqual([wrong, 422])
    }
    expect(
      (
        await put(d, "opened", "opened-20261024T160208125Z.json", {
          token: HOME,
          body: RUN,
        })
      ).status
    ).toBe(422)
  })

  it("a second reflection under one name takes a number", async () => {
    const d = deps()
    const second = "scene-2026-10-13_morning-drama_session--2.json"
    expect((await put(d, "scene", second, { body: SCENE })).status).toBe(201)
  })

  it("a name or schema that is not the folder's is refused", async () => {
    const d = deps()
    for (const name of [
      "scene-2026-10-13.json",
      "scene-2026-10-13_Morning_s-1.json",
      "scene-2026-10-13_x_s-1.m4a",
      "2026-10-13_morning-drama_s-7f3a91.json",
    ]) {
      expect([
        name,
        (await put(d, "scene", name, { body: SCENE })).status,
      ]).toEqual([name, 422])
    }
    for (const name of [
      "drama-20261013T145200Z.json",
      "drama-20261013T145200123Z.voice-1.m4a",
      "drama-20261013T145200123Z.prompt.md",
    ]) {
      expect([
        name,
        (await put(d, "drama", name, { body: DRAMA })).status,
      ]).toEqual([name, 422])
    }
    for (const name of [
      "run-20261013T160208Z.json",
      "run-Reflections-20261013T160208Z.json",
      "run-reflections-20261013T160208.json",
      "run-reflections-2026-10-13.json",
    ]) {
      expect([name, (await put(d, "run", name, { body: RUN })).status]).toEqual(
        [name, 422]
      )
    }
    expect((await put(d, "run", RUN_NAME, { body: SCENE })).status).toBe(422)
    expect((await put(d, "scene", SCENE_NAME, { body: DRAMA })).status).toBe(
      422
    )
    expect((await put(d, "drama", DRAMA_NAME, { body: SCENE })).status).toBe(
      422
    )
  })
})

describe("LeetType's files", () => {
  const SESSION = JSON.stringify({
    schema: "some-ui.leetype-session/1",
    file: { title: "One node", screens: [] },
  })
  const LOG = JSON.stringify({
    schema: "some-ui.leetype-log/1",
    session: "0b6c4fae-eae3-47be-bc1f-6c351f98ca3c",
    file: "t1-01-one-node.json",
    events: [],
  })
  const SESSION_NAME = "t1-01-one-node.json"
  const LOG_NAME = "log-0b6c4fae-eae3-47be-bc1f-6c351f98ca3c.json"

  it("the routine puts a session file, and home reads it and may not put one", async () => {
    const d = deps()
    // Thread 1's names in Drive, and a fix's.
    for (const name of [
      SESSION_NAME,
      "t1-02-lost-machine-split-network.json",
      "t1-03-two-flushes-and-the-rate.json",
      "t1-04-old-leaders-old-writes.json",
      "t1-05-fresh-reads.json",
      "t1-01-one-node-r2.json",
    ]) {
      expect([
        name,
        (await put(d, "leetype", name, { body: SESSION })).status,
      ]).toEqual([name, 201])
    }
    const path = `/v1/leetype/items/${SESSION_NAME}`
    expect((await send(d, "GET", path, { token: HOME })).status).toBe(200)
    expect(
      (await send(d, "GET", "/v1/leetype/items", { token: HOME })).status
    ).toBe(200)
    expect(
      (
        await put(d, "leetype", "t1-06-another.json", {
          token: HOME,
          body: SESSION,
        })
      ).status
    ).toBe(403)
  })

  it("home puts a session's log, and the routine reads it; neither the other way", async () => {
    const d = deps()
    expect(
      (await put(d, "leetype-log", LOG_NAME, { token: HOME, body: LOG })).status
    ).toBe(201)
    const path = `/v1/leetype-log/items/${LOG_NAME}`
    expect((await send(d, "GET", path)).status).toBe(200)
    expect((await send(d, "GET", "/v1/leetype-log/items")).status).toBe(200)
    expect((await send(d, "GET", path, { token: HOME })).status).toBe(403)
    expect(
      (await put(d, "leetype-log", "log-another.json", { body: LOG })).status
    ).toBe(403)
  })

  it("takes only its own names and schemas", async () => {
    const d = deps()
    for (const name of [
      "t1-one-node.json",
      "t1-01.json",
      "t1-01-One-Node.json",
      "t1-01-one_node.json",
      "t1-01-one-node.JSON",
      "one-node.json",
    ]) {
      expect([
        name,
        (await put(d, "leetype", name, { body: SESSION })).status,
      ]).toEqual([name, 422])
    }
    for (const name of [
      "log-.json",
      "log-a:b.json",
      `log-${"a".repeat(65)}.json`,
      "log-a.r.json",
      "leetype-log-a.json",
    ]) {
      expect([
        name,
        (await put(d, "leetype-log", name, { token: HOME, body: LOG })).status,
      ]).toEqual([name, 422])
    }
    expect(
      (await put(d, "leetype-log", "log-a.r2.json", { token: HOME, body: LOG }))
        .status
    ).toBe(201)
    expect((await put(d, "leetype", SESSION_NAME, { body: LOG })).status).toBe(
      422
    )
    expect(
      (await put(d, "leetype-log", LOG_NAME, { token: HOME, body: SESSION }))
        .status
    ).toBe(422)
  })
})

describe("voice transcripts", () => {
  const HEARD = {
    schema: "some-ui.voice-transcript/1",
    note: "k3v9qa",
    of: "reflection",
    ref: "session-7f2a",
    at: "2026-10-25T03:10:00.000Z",
    text: "오늘은 the second scene felt slow.",
    language: "ko",
    model: "ggml-small-q5_1.bin",
    heardAt: "2026-10-25T03:12:41.204Z",
  }
  const TRANSCRIPT = JSON.stringify(HEARD)
  const NAME = "transcript-k3v9qa-1.json"
  const asHome = (
    d: Deps,
    name: string,
    body: string = TRANSCRIPT
  ): Promise<Response> => put(d, "transcript", name, { token: HOME, body })

  it("home puts a transcript once, and the routine reads it; neither the other way", async () => {
    const d = deps()
    expect((await asHome(d, NAME)).status).toBe(201)
    expect((await asHome(d, NAME)).status).toBe(200)
    expect(
      (await asHome(d, NAME, JSON.stringify({ ...HEARD, text: "other" })))
        .status
    ).toBe(409)
    // A better model's transcript of the same note goes under a new name.
    expect(
      (
        await asHome(
          d,
          "transcript-k3v9qa-2.json",
          JSON.stringify({ ...HEARD, model: "ggml-medium-q5_0.bin" })
        )
      ).status
    ).toBe(201)

    const path = `/v1/transcript/items/${NAME}`
    const read = await send(d, "GET", path)
    expect(read.status).toBe(200)
    expect(await read.text()).toBe(TRANSCRIPT)
    expect((await send(d, "GET", "/v1/transcript/items")).status).toBe(200)
    expect((await send(d, "GET", path, { token: HOME })).status).toBe(403)
    expect(
      (await send(d, "GET", "/v1/transcript/items", { token: HOME })).status
    ).toBe(403)
    expect(
      (await put(d, "transcript", "transcript-a-1.json", { body: TRANSCRIPT }))
        .status
    ).toBe(403)
  })

  it("refuses a transcript that carries audio or names a Drive file, and says why", async () => {
    const d = deps()
    const audio = "a transcript carries no audio: home keeps the audio"
    const drive = "a transcript names no Drive file: home keeps the audio"
    const wrapped = Array.from({ length: 6 }, () => "GkXfo59C".repeat(10)).join(
      "\n"
    )
    const refused: ReadonlyArray<readonly [string, string]> = [
      [JSON.stringify({ ...HEARD, audio: "T2dnUwACAAAAAAAA" }), audio],
      [JSON.stringify({ ...HEARD, base64: "T2dnUwACAAAAAAAA" }), audio],
      [
        JSON.stringify({
          ...HEARD,
          text: "here data:audio/webm;base64,GkXfo59ChoEB",
        }),
        audio,
      ],
      // Base64 as `base64` prints it, wrapped at 76 columns.
      [JSON.stringify({ ...HEARD, text: wrapped }), audio],
      // `JSON.parse` keeps the second `text`; the stored bytes hold both.
      [
        TRANSCRIPT.replace(
          '"text":',
          '"text":"data:audio/ogg;base64,T2dnUwAC","text":'
        ),
        audio,
      ],
      [
        JSON.stringify({ ...HEARD, driveId: "1AbCdEfGhIjKlMnOpQrStUvWxYz012" }),
        drive,
      ],
      [
        JSON.stringify({ ...HEARD, fileId: "1AbCdEfGhIjKlMnOpQrStUvWxYz012" }),
        drive,
      ],
      [
        JSON.stringify({
          ...HEARD,
          text: "see https://drive.google.com/file/d/1AbC/view",
        }),
        drive,
      ],
    ]
    for (const [index, [body, why]] of refused.entries()) {
      const response = await asHome(d, NAME, body)
      expect([index, response.status, await response.json()]).toEqual([
        index,
        422,
        { error: why },
      ])
    }
  })

  it("takes speech that only talks about audio, data or Drive", async () => {
    const d = deps()
    for (const [index, text] of [
      "Data: we need more of it",
      "the audio on my drive was quiet",
      "I put it on docs.google.com yesterday",
    ].entries()) {
      expect([
        text,
        (
          await asHome(
            d,
            `transcript-k3v9qa-${String(index + 1)}.json`,
            JSON.stringify({ ...HEARD, text })
          )
        ).status,
      ]).toEqual([text, 201])
    }
  })

  it("takes each word heard, with its time and how sure home was of it", async () => {
    const worded = {
      ...HEARD,
      words: [
        { text: "오늘은", startMs: 0, endMs: 400, p: 0.42 },
        { text: "the", startMs: 500, endMs: 600, language: "en" },
        // Whisper's word runs to the next space, so one can be long.
        { text: "아".repeat(300), startMs: 700, endMs: 9000 },
      ],
    }
    expect((await asHome(deps(), NAME, JSON.stringify(worded))).status).toBe(
      201
    )
  })

  it("takes a Studio take's transcript, named by its project, shot and take", async () => {
    const take = { ...HEARD, of: "studio", ref: "short-7:s3:2" }
    expect((await asHome(deps(), NAME, JSON.stringify(take))).status).toBe(201)
  })

  it("takes a Rust Rounds note's transcript, named by its card and what it refines (RR6)", async () => {
    for (const ref of ["indexing-01:a", "indexing-01:refine-a:n0"]) {
      const said = { ...HEARD, of: "rust-round", ref }
      expect((await asHome(deps(), NAME, JSON.stringify(said))).status).toBe(
        201
      )
    }
  })

  it("takes an interview take's transcript, named by its week and question or read card (IW1)", async () => {
    for (const ref of ["2026-w47:about-you", "2026-w47:read:home-first"]) {
      const said = { ...HEARD, of: "interview", ref }
      expect((await asHome(deps(), NAME, JSON.stringify(said))).status).toBe(
        201
      )
    }
  })

  it("takes a Quickfire reason's transcript, named by its set and card (#4472)", async () => {
    const said = { ...HEARD, of: "quickfire", ref: "2027-w02-rust:q1" }
    expect((await asHome(deps(), NAME, JSON.stringify(said))).status).toBe(201)
  })

  it("takes only a transcript's own shape", async () => {
    const d = deps()
    const { text: _text, ...untold } = HEARD
    const wrong: ReadonlyArray<readonly [Record<string, unknown>, string]> = [
      [
        { ...HEARD, words: 7 },
        "words must be each word heard, with its time and how sure",
      ],
      [
        {
          ...HEARD,
          words: [{ text: "오늘은", startMs: 0, endMs: 400, p: 1.2 }],
        },
        "words must be each word heard, with its time and how sure",
      ],
      [
        { ...HEARD, words: [{ text: "오늘은", startMs: 500, endMs: 400 }] },
        "words must be each word heard, with its time and how sure",
      ],
      [
        { ...HEARD, words: [{ text: "", startMs: 0, endMs: 400 }] },
        "words must be each word heard, with its time and how sure",
      ],
      [
        { ...HEARD, words: [{ text: "x", startMs: 0, endMs: 1, lang: "ko" }] },
        "words must be each word heard, with its time and how sure",
      ],
      [
        {
          ...HEARD,
          words: [{ text: "x", startMs: 0, endMs: 1, language: "Korean" }],
        },
        "words must be each word heard, with its time and how sure",
      ],
      [{ ...HEARD, note: "" }, "note must be the note's id"],
      [{ ...HEARD, note: "a/b" }, "note must be the note's id"],
      [{ ...HEARD, note: "zzz" }, "the name must carry the note's id"],
      // `transcript-k3v9qa-1.json` is note `k3v9qa`'s, not note `k3v9qa-1`'s
      // first, nor `k3v`'s.
      [{ ...HEARD, note: "k3v" }, "the name must carry the note's id"],
      [
        { ...HEARD, of: "diary" },
        "of must be reflection, jobs, scene, studio, rust-round, interview or quickfire",
      ],
      [{ ...HEARD, ref: 7 }, "ref must name what the note belongs to"],
      [{ ...HEARD, at: "soon" }, "at must be when the note was recorded"],
      [
        { ...HEARD, at: "2026-10-25T03:10:00" },
        "at must be when the note was recorded",
      ],
      [untold, "text must be what home heard"],
      [{ ...HEARD, text: "  " }, "text must be what home heard"],
      [
        { ...HEARD, language: "Korean" },
        "language must be the language heard, as en or ko",
      ],
      [{ ...HEARD, model: "" }, "model must name the model that heard it"],
      [{ ...HEARD, heardAt: 1 }, "heardAt must be when home heard it"],
    ]
    for (const [index, [body, why]] of wrong.entries()) {
      const response = await asHome(d, NAME, JSON.stringify(body))
      expect([index, response.status, await response.json()]).toEqual([
        index,
        422,
        { error: why },
      ])
    }
    const hyphened = JSON.stringify({ ...HEARD, note: "a-2" })
    expect(
      (
        await asHome(
          d,
          "transcript-a-2-1.json",
          JSON.stringify({ ...HEARD, note: "a" })
        )
      ).status
    ).toBe(422)
    expect((await asHome(d, "transcript-a-2-1.json", hyphened)).status).toBe(
      201
    )
    for (const name of [
      "transcript-k3v9qa.json",
      "transcript--1.json",
      "transcript-k3v9qa-x.json",
      "transcript-k3v9qa-0.json",
      "transcript-k3v9qa-01.json",
      `transcript-${"a".repeat(65)}-1.json`,
      "transcript-k3v9qa-1.webm",
      "k3v9qa_voice-20261025T031000Z-k3v9qa.m4a",
    ]) {
      expect([name, (await asHome(d, name)).status]).toEqual([name, 422])
    }
  })
})

describe("home's indexes", () => {
  const JOBS = {
    schema: "some-ui.routine-index/1",
    routine: "jobs",
    day: "2026-10-31",
    validThrough: "2026-11-01",
    asOf: "2026-10-31T14:45:02.118Z",
    from: {
      digests: ["digest-2026-10-30.json"],
      decisions: ["decisions-2026-10-30.json"],
      scout: [],
      backfill: [],
    },
    skipped: [],
    queue: {
      open: [
        {
          day: "2026-10-30",
          pickId: "tid-7f2a",
          track: "software",
          fingerprint: "tidewater|backend engineer|remote",
          title: "Backend Engineer",
          company: "Tidewater",
          applyUrl: "https://jobs.lever.co/tidewater/6f1c2b9e",
        },
      ],
      lapsed: [],
      free: { software: 2, adjacent: 2 },
    },
    new: {
      decisions: [{ name: "decisions-2026-10-30.json", repeats: [] }],
      scout: [],
    },
    notes: [
      {
        file: "decisions-2026-10-30_voice-1.webm",
        in: "decisions-2026-10-30.json",
        note: "k3v9qa",
        transcript: {
          name: "transcript-k3v9qa-1.json",
          sha256: "a".repeat(64),
        },
      },
    ],
    picked: ["tidewater|backend engineer|remote"],
  }
  const INDEX = JSON.stringify(JOBS)
  const NAME = "index-jobs-20261031T144502118Z.json"
  const asHome = (
    d: Deps,
    name: string,
    body: string = INDEX
  ): Promise<Response> => put(d, "index", name, { token: HOME, body })

  it("home puts an index and the routine reads it, neither the other way, and an older one is a 409", async () => {
    const d = deps()
    const NEWER = "index-jobs-20261101T080001003Z.json"
    const NEWER_BODY = { ...JOBS, day: "2026-11-01" }
    expect((await asHome(d, NAME)).status).toBe(201)
    expect((await asHome(d, NEWER, JSON.stringify(NEWER_BODY))).status).toBe(
      201
    )
    const newer = `/v1/index/items/${NEWER}`
    const read = await send(d, "GET", newer)
    expect(read.status).toBe(200)
    expect(await json(read)).toEqual(NEWER_BODY)
    // The store answers `superseded` (store.test.ts); here, what home hears.
    const older = await asHome(d, "index-jobs-20261031T150000000Z.json")
    expect(older.status).toBe(409)
    expect(await json(older)).toEqual({
      error: "a newer index of this routine is held",
    })
    expect((await send(d, "GET", newer, { token: HOME })).status).toBe(403)
    expect(
      (await send(d, "GET", "/v1/index/items", { token: HOME })).status
    ).toBe(403)
    expect((await put(d, "index", NAME, { body: INDEX })).status).toBe(403)
  })

  it("takes only its own names", async () => {
    const d = deps()
    for (const name of [
      "index-jobs-20261031T144502Z.json",
      "index-Jobs-20261031T144502118Z.json",
      "index-20261031T144502118Z.json",
      "jobs-index-20261031T144502118Z.json",
      "index-jobs-20261031T144502118Z.webm",
    ]) {
      expect([name, (await asHome(d, name)).status]).toEqual([name, 422])
    }
  })

  it("takes only a jobs index's own shape, and says why not", async () => {
    const d = deps()
    const refused = async (
      body: Record<string, unknown>,
      name = NAME
    ): Promise<unknown> => {
      const response = await asHome(d, name, JSON.stringify(body))
      expect(response.status).toBe(422)
      return json(response)
    }
    expect(await refused({ ...JOBS, routine: "topik" })).toEqual({
      error:
        "routine must be jobs or reflections or call or rust or interview or quickfire or phones",
    })
    expect(await refused(JOBS, "index-topik-20261031T144502118Z.json")).toEqual(
      { error: "the name must carry the body's routine" }
    )
    expect(await refused({ ...JOBS, drafts: [] })).toEqual({
      error: "drafts is not part of a jobs index",
    })
    const { picked: _, ...short } = JOBS
    expect(await refused(short)).toEqual({
      error: "the jobs index carries picked",
    })
    for (const day of [
      "2026-10-31T00:00:00Z",
      "31-10-2026",
      "2026-13-01",
      "2026-02-30",
      7,
    ]) {
      expect(await refused({ ...JOBS, day })).toEqual({
        error: "day must be the day the index is for",
      })
    }
    for (const validThrough of [
      "2026-10-30",
      "tomorrow",
      3,
      "2026-02-30x",
      "2026-11-31",
    ]) {
      expect(await refused({ ...JOBS, validThrough })).toEqual({
        error: "validThrough must be a day from day on, or null",
      })
    }
    const { validThrough: _v, ...unbounded } = JOBS
    expect(await refused(unbounded)).toEqual({
      error: "the jobs index carries validThrough",
    })
    expect(await refused({ ...JOBS, asOf: "this morning" })).toEqual({
      error: "asOf must be when home last took in what the index counts",
    })
    expect(await refused({ ...JOBS, queue: [] })).toEqual({
      error: "queue must be an object",
    })
    expect(await refused({ ...JOBS, notes: {} })).toEqual({
      error: "notes must be a list",
    })
    // Home's first index, before it holds anything: no asOf, and with no
    // open pick nothing can lapse.
    expect(
      (
        await asHome(
          d,
          NAME,
          JSON.stringify({ ...JOBS, asOf: null, validThrough: null })
        )
      ).status
    ).toBe(201)
  })

  describe("a jobs index's suggestions (#4721)", () => {
    const job = {
      id: "mail-18c2f0a9b3d4e5fa-a2",
      company: "Quill Harbor",
      title: "Platform Engineer",
      location: "Oakland, CA",
      pay: "$120K–$150K a year",
      board: "indeed",
      on: "2026-12-07",
    }
    const asked = async (value: unknown): Promise<[number, string]> => {
      const body = JSON.stringify({ ...JOBS, suggestions: value })
      const response = await asHome(deps(), NAME, body)
      return [response.status, await response.text()]
    }

    it("takes them, or none", async () => {
      for (const value of [[], [job, { ...job, id: "mail-1", pay: null }]])
        expect((await asked(value))[0]).toBe(201)
    })

    it.each([
      ["no list", {}, "must be a list"],
      ["a link", [{ ...job, url: "https://jobs.example" }], "nothing else"],
      ["a part left out", [{ ...job, pay: undefined }], "pay is wrong"],
      ["words for a pay", [{ ...job, pay: "Dana pays" }], "pay is wrong"],
      [
        "a board no one named",
        [{ ...job, board: "monster" }],
        "board is wrong",
      ],
      ["no day", [{ ...job, on: "soon" }], "on is wrong"],
      ["words for an id", [{ ...job, id: "Dana said" }], "id is wrong"],
      ["an id no file has", [{ ...job, id: "ev-9" }], "id is wrong"],
    ])("refuses %s", async (_what, value, why) => {
      const [status, said] = await asked(value)
      expect([status, said]).toEqual([422, expect.stringContaining(why)])
      expect(said).not.toMatch(/Dana|example/)
    })
  })

  describe("a jobs index's applications (#4295)", () => {
    const pick = {
      day: "2026-10-30",
      pickId: "tid-7f2a",
      fingerprint: "tidewater|backend engineer|remote",
      decision: "taken",
      result: "submitted",
      posting: {
        company: "Tidewater",
        title: "Backend Engineer",
        location: "Remote",
      },
    }
    const outcome = {
      id: "ev-9",
      fingerprint: pick.fingerprint,
      event: "screen",
      on: "2026-11-04",
    }
    const answer = {
      id: "ev-11",
      outcomeId: "ev-9",
      at: "2026-11-05T17:00:00Z",
      answer: "scheduled",
      on: "2026-11-09",
    }
    const band = {
      track: "software",
      score: "odds",
      tenth: 3,
      sent: 4,
      heard: { screen: 1, rejected: 2 },
    }
    const applications = {
      since: "2026-06-03",
      unread: ["decisions-2026-10-30.json"],
      picks: [pick],
      outcomes: [outcome],
      answers: [answer],
      takenBack: ["mail-19a2b3"],
      calibration: [band],
    }
    const asked = async (value: unknown): Promise<[number, unknown]> => {
      const body = JSON.stringify({ ...JOBS, applications: value })
      const response = await asHome(deps(), NAME, body)
      return [response.status, await json(response)]
    }

    it("takes them, and what a pick or an answer may leave unsaid", async () => {
      for (const value of [
        applications,
        {
          since: "2026-06-03",
          unread: [],
          picks: [],
          outcomes: [],
          answers: [],
          takenBack: [],
          calibration: [],
        },
        {
          ...applications,
          picks: [{ ...pick, decision: "passed", result: null, posting: null }],
          answers: [{ ...answer, answer: "no-go", on: null }],
          calibration: [{ ...band, tenth: 0, heard: {} }],
        },
      ]) {
        expect((await asked(value))[0]).toBe(201)
      }
    })

    it.each([
      ["a pick's note", { picks: [{ ...pick, note: "Dana" }] }, "pick"],
      [
        "a pick's debrief",
        { picks: [{ ...pick, debrief: { what: "Dana" } }] },
        "pick",
      ],
      [
        "an outcome's note",
        { outcomes: [{ ...outcome, note: "Dana" }] },
        "outcome",
      ],
      [
        "an answer's note",
        { answers: [{ ...answer, note: "Dana" }] },
        "answer",
      ],
      [
        "an answer's reason",
        { answers: [{ ...answer, reason: "pay" }] },
        "answer",
      ],
      [
        "a job in a count",
        { calibration: [{ ...band, company: "Dana" }] },
        "band",
      ],
    ])("carries none of the owner's words: %s", async (_what, part, entry) => {
      const [status, why] = await asked({ ...applications, ...part })
      expect(status).toBe(422)
      expect(why).toEqual({
        error: expect.stringMatching(
          new RegExp(`^applications: each ${entry} is its .* nothing else$`)
        ),
      })
      expect(JSON.stringify(why)).not.toMatch(/note|Dana|debrief|reason/)
    })

    it.each([
      ["picks that are no list", { ...applications, picks: {} }],
      ["a missing part", { ...applications, calibration: undefined }],
      ["no first day", { ...applications, since: undefined }],
      ["a part it lacks", { ...applications, disagreements: [] }],
      ["no object", []],
      ["null", null],
      [
        "a posting's link",
        {
          ...applications,
          picks: [{ ...pick, posting: { ...pick.posting, applyUrl: "x" } }],
        },
      ],
      ["a pick's score", { ...applications, picks: [{ ...pick, odds: 0.35 }] }],
      [
        "a decision the record lacks",
        { ...applications, picks: [{ ...pick, decision: "maybe" }] },
      ],
      [
        "a pick with no result said",
        { ...applications, picks: [{ ...pick, result: undefined }] },
      ],
      [
        "words where an outcome goes",
        { ...applications, outcomes: [{ ...outcome, event: "Dana called" }] },
      ],
      [
        "a day the calendar lacks",
        { ...applications, outcomes: [{ ...outcome, on: "2026-02-30" }] },
      ],
      ["words where an id goes", { ...applications, takenBack: ["Dana said"] }],
      ["words where a file goes", { ...applications, unread: ["my note"] }],
      [
        "a count of words",
        { ...applications, calibration: [{ ...band, heard: { Dana: 1 } }] },
      ],
      [
        "a tenth past nine",
        { ...applications, calibration: [{ ...band, tenth: 10 }] },
      ],
    ])("refuses %s", async (_what, value) => {
      expect((await asked(value))[0]).toBe(422)
    })

    it.each([
      ["picks", pick, { day: "soon" }],
      ["picks", pick, { pickId: "Dana said" }],
      ["picks", pick, { fingerprint: "Dana said" }],
      ["picks", pick, { result: "Dana said" }],
      ["picks", pick, { posting: { ...pick.posting, title: "a\nb" } }],
      ["picks", pick, { posting: { ...pick.posting, location: "" } }],
      [
        "picks",
        pick,
        { posting: { ...pick.posting, company: `${"ab ".repeat(100)}c` } },
      ],
      ["outcomes", outcome, { id: "Dana said" }],
      ["outcomes", outcome, { fingerprint: "Dana said" }],
      ["outcomes", outcome, { fingerprint: "acme|dana said\nto call|remote" }],
      ["outcomes", outcome, { fingerprint: "acme| engineer|remote" }],
      ["outcomes", outcome, { fingerprint: "acme|dana\u2028said|remote" }],
      ["picks", pick, { fingerprint: "acme|engineer|remote|dana said" }],
      [
        "picks",
        pick,
        { fingerprint: `acme|${"dana said ".repeat(30)}so|remote` },
      ],
      ["answers", answer, { id: "Dana said" }],
      ["answers", answer, { outcomeId: "Dana said" }],
      ["answers", answer, { at: "2026-11-05" }],
      ["answers", answer, { answer: "Dana said" }],
      ["answers", answer, { on: "Dana said" }],
      ["calibration", band, { track: "Dana said" }],
      ["calibration", band, { score: "Dana said" }],
      ["calibration", band, { sent: 0 }],
    ] as const)("holds %s to its shape: %#", async (part, entry, wrong) => {
      const value = { ...applications, [part]: [{ ...entry, ...wrong }] }
      expect((await asked(value))[0]).toBe(422)
    })

    it("takes a fingerprint whose three parts are each as long as a posting's may be", async () => {
      const part = `${"ab ".repeat(99)}abc`
      const fingerprint = [part, part, part].join("|")
      expect(part).toHaveLength(300)
      const value = { ...applications, picks: [{ ...pick, fingerprint }] }
      expect((await asked(value))[0]).toBe(201)
    })
  })

  it("is never archived, listed as archived or asked for", async () => {
    const d = deps()
    expect((await asHome(d, NAME)).status).toBe(201)
    const path = `/v1/index/items/${NAME}`
    const sha = createHash("sha256").update(INDEX).digest("hex")
    for (const token of [ROUTINE, HOME, ARCHIVE]) {
      expect(
        (
          await send(d, "DELETE", path, {
            token,
            headers: { "if-match": `"${sha}"` },
          })
        ).status
      ).toBe(403)
      for (const collection of ["archived", "wanted"]) {
        expect(
          (await send(d, "GET", `/v1/index/${collection}`, { token })).status
        ).toBe(403)
      }
      expect(
        (await send(d, "PUT", `/v1/index/wanted/${NAME}`, { token })).status
      ).toBe(403)
    }
  })

  it("refuses an index that carries audio or names a Drive file", async () => {
    const d = deps()
    const audio = { error: "an index carries no audio: home keeps the audio" }
    const drive = { error: "an index names no Drive file" }
    const withNote = (file: string): string =>
      JSON.stringify({ ...JOBS, notes: [{ ...JOBS.notes[0], file }] })
    for (const [body, why] of [
      [withNote("data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC"), audio],
      [withNote("A".repeat(300)), audio],
      [withNote("https://drive.google.com/file/d/1AbC/view"), drive],
      [JSON.stringify({ ...JOBS, audio: "take-1" }), audio],
      [JSON.stringify({ ...JOBS, driveId: "1AbC" }), drive],
    ] as const) {
      const response = await asHome(d, NAME, body)
      expect(response.status).toBe(422)
      expect(await json(response)).toEqual(why)
    }
  })
})

describe("home's reflections index", () => {
  const REFLECTIONS = {
    schema: "some-ui.routine-index/1",
    routine: "reflections",
    asOf: "2026-10-31T14:45:02.118Z",
    validUntil: "2026-11-02T14:01:00.000Z",
    skipped: [],
    answered: {
      scenes: ["2026-10-29_reflection_2a4b6c01", "2026-10-30_stock_1"],
      dramas: ["drama-20261029T071503120Z"],
    },
    words: [{ id: "coffee", lemma: "커피" }],
    recent: [
      {
        name: "scene-2026-10-30_stock_1.json",
        answers: "2026-10-30_stock_1",
        title: "TOPIK 2 · thriller · The last train",
        level: 2,
        genre: "thriller",
      },
    ],
    unopened: {
      count: 1,
      lessons: ["scene/scene-2026-10-30_stock_1.json"],
      opened: "opened-20261031T000000000Z.json",
    },
    reflections: [
      {
        base: "2026-10-31_reflection_2a4b6c01",
        session: "session-7f3a91c2-5d1e-4b6a-9c3f-0e8d2a4b6c01",
        day: "2026-10-31",
        reflections: ["reflection-r1.json"],
        newestAt: "2026-10-31T14:00:00.000Z",
        settled: true,
        notes: [{ note: "k3v9qa", transcript: null }],
        voice: {
          state: "waiting",
          since: "2026-10-31T14:01:00.000Z",
          until: "2026-11-02T14:01:00.000Z",
        },
      },
    ],
    prompts: [],
  }
  const NAME = "index-reflections-20261031T144502118Z.json"
  const asHome = (
    d: Deps,
    name: string,
    body: unknown = REFLECTIONS
  ): Promise<Response> =>
    put(d, "index", name, { token: HOME, body: JSON.stringify(body) })

  it("keeps a validUntil of null as home put it", async () => {
    const d = deps()
    const body = { ...REFLECTIONS, validUntil: null }
    expect((await asHome(d, NAME, body)).status).toBe(201)
    expect(await json(await send(d, "GET", `/v1/index/items/${NAME}`))).toEqual(
      body
    )
  })

  it("takes only a reflections index's own shape, and says why not", async () => {
    const d = deps()
    const refused = async (body: Record<string, unknown>): Promise<unknown> => {
      const response = await asHome(d, NAME, body)
      expect(response.status).toBe(422)
      return json(response)
    }
    expect(await refused({ ...REFLECTIONS, day: "2026-10-31" })).toEqual({
      error: "day is not part of a reflections index",
    })
    const { words: _, ...short } = REFLECTIONS
    expect(await refused(short)).toEqual({
      error: "the reflections index carries words",
    })
    for (const validUntil of [
      "2026-10-31T14:45:02.118Z",
      "2026-10-30T00:00:00.000Z",
      "in two days",
      "2026-11-02",
    ]) {
      expect(await refused({ ...REFLECTIONS, validUntil })).toEqual({
        error: "validUntil must be a moment after asOf, or null",
      })
    }
    expect(await refused({ ...REFLECTIONS, asOf: null })).toEqual({
      error: "validUntil must be a moment after asOf, or null",
    })
    expect(await refused({ ...REFLECTIONS, asOf: "this morning" })).toEqual({
      error: "asOf must be when home last took in what the index counts",
    })
    expect(await refused({ ...REFLECTIONS, answered: [] })).toEqual({
      error: "answered must be an object",
    })
    expect(await refused({ ...REFLECTIONS, prompts: {} })).toEqual({
      error: "prompts must be a list",
    })
    expect(
      (await asHome(d, NAME, { ...REFLECTIONS, asOf: null, validUntil: null }))
        .status
    ).toBe(201)
  })
})

describe("home's call index", () => {
  const HASH = "a".repeat(64)
  const CALL = {
    schema: "some-ui.routine-index/1",
    routine: "call",
    asOf: "2026-11-06T09:00:00.000Z",
    held: [
      { from: "2026-11-06", to: "2026-11-12", sha256: "b".repeat(64) },
      { from: "2026-10-30", to: "2026-11-05", sha256: HASH },
    ],
  }
  const NAME = "index-call-20261106T090000000Z.json"
  const asHome = (d: Deps, body: unknown = CALL): Promise<Response> =>
    put(d, "index", NAME, { token: HOME, body: JSON.stringify(body) })

  it("home puts it and the routine reads it, as home put it", async () => {
    const d = deps()
    expect((await asHome(d)).status).toBe(201)
    expect(await json(await send(d, "GET", `/v1/index/items/${NAME}`))).toEqual(
      CALL
    )
  })

  it("takes only a call index's own shape, and says why not", async () => {
    const d = deps()
    const refused = async (body: Record<string, unknown>): Promise<unknown> => {
      const response = await asHome(d, body)
      expect(response.status).toBe(422)
      return json(response)
    }
    const week = { from: "2026-10-30", to: "2026-11-05", sha256: HASH }
    for (const asOf of [null, "this morning", "2026-11-06"]) {
      expect(await refused({ ...CALL, asOf })).toEqual({
        error: "asOf must be when home last took a week",
      })
    }
    expect(await refused({ ...CALL, held: {} })).toEqual({
      error: "held must be a list",
    })
    for (const held of [
      ["2026-10-30"],
      [{ from: "2026-10-30", to: "2026-11-05" }],
      [{ ...week, words: "Hello." }],
    ]) {
      expect(await refused({ ...CALL, held })).toEqual({
        error: "each held week is its from, to and sha256",
      })
    }
    for (const days of [
      { from: "2026-11-05", to: "2026-10-30" },
      { from: "2026-02-30", to: "2026-03-05" },
      { from: "../2026-10-30", to: "2026-11-05" },
    ]) {
      expect(await refused({ ...CALL, held: [{ ...week, ...days }] })).toEqual({
        error: "each held week runs from a day to a day no earlier",
      })
    }
    for (const sha256 of ["A".repeat(64), "a".repeat(63), 7]) {
      expect(await refused({ ...CALL, held: [{ ...week, sha256 }] })).toEqual({
        error: "each held week's sha256 is 64 lower-case hex characters",
      })
    }
    expect(await refused({ ...CALL, held: [week, week] })).toEqual({
      error: "each held week is named once",
    })
    expect((await asHome(d, { ...CALL, held: [] })).status).toBe(201)
  })
})

describe("home's Rust Rounds index", () => {
  // A final week as home's record gives it (RR18, paulgsc/some-ui#2693).
  const W46 = {
    week: "2026-w46",
    opens: "2026-11-09T00:00:00-08:00",
    due: "2026-11-15T23:59:00-08:00",
    closed: true,
    sent: {
      at: "2026-11-14T20:31:07.000Z",
      receivedAt: "2026-11-14T20:31:09.120Z",
      draft: false,
    },
    tickets: [
      {
        ticket: "QM-311",
        answered: true,
        take: "note-311",
        recordedAt: "2026-11-14T20:12:40.000Z",
        opens: 3,
      },
    ],
    unanswered: [],
    pastes: [
      {
        at: "2026-11-12T17:04:00.000Z",
        text: "error[E0277]: `Rc<Vec<u8>>` cannot be sent between threads safely",
        note: "note-p1",
        receivedAt: "2026-11-12T17:04:02.000Z",
      },
    ],
  }
  const RUST = {
    schema: "some-ui.routine-index/1",
    routine: "rust",
    asOf: "2026-11-14T20:31:09.120Z",
    weeks: [W46],
  }
  const NAME = "index-rust-20261116T090000000Z.json"
  const asHome = (d: Deps, body: unknown = RUST): Promise<Response> =>
    put(d, "index", NAME, { token: HOME, body: JSON.stringify(body) })
  const refused = async (d: Deps, body: unknown): Promise<unknown> => {
    const response = await asHome(d, body)
    expect(response.status).toBe(422)
    return json(response)
  }
  const withPaste = (text: string): Record<string, unknown> => ({
    ...RUST,
    weeks: [{ ...W46, pastes: [{ ...W46.pastes[0], text }] }],
  })

  it("home puts it and the routine reads it, as home put it", async () => {
    const d = deps()
    expect((await asHome(d)).status).toBe(201)
    expect(await json(await send(d, "GET", `/v1/index/items/${NAME}`))).toEqual(
      RUST
    )
    expect(
      (await asHome(deps(), { ...RUST, asOf: null, weeks: [] })).status
    ).toBe(201)
  })

  it("takes only final weeks, each once, and says why not", async () => {
    const d = deps()
    expect(await refused(d, { ...RUST, extra: 1 })).toEqual({
      error: "extra is not part of a rust index",
    })
    expect(await refused(d, { ...RUST, asOf: "Monday" })).toEqual({
      error: "asOf must be when home last took in what the index counts",
    })
    expect(await refused(d, { ...RUST, weeks: {} })).toEqual({
      error: "weeks must be a list",
    })
    expect(await refused(d, { ...RUST, weeks: ["2026-w46"] })).toEqual({
      error: "each week must be an object",
    })
    expect(
      await refused(d, { ...RUST, weeks: [{ ...W46, week: "w46" }] })
    ).toEqual({
      error: "each week's week must be its id, like 2026-w46",
    })
    expect(await refused(d, { ...RUST, weeks: [W46, W46] })).toEqual({
      error: "each week is named once",
    })
    expect(
      await refused(d, { ...RUST, weeks: [{ ...W46, closed: false }] })
    ).toEqual({
      error: "each week must be past its deadline",
    })
    for (const sent of [{ ...W46.sent, draft: true }, "final"]) {
      expect(await refused(d, { ...RUST, weeks: [{ ...W46, sent }] })).toEqual({
        error: "each week's send must be its final, or null",
      })
    }
    expect(
      await refused(d, { ...RUST, weeks: [{ ...W46, pastes: {} }] })
    ).toEqual({ error: "each week's tickets and pastes must be lists" })
    expect(
      (await asHome(d, { ...RUST, weeks: [{ ...W46, sent: null }] })).status
    ).toBe(201)
  })

  it("reads a pasted error as text, and still refuses audio or a Drive link in it", async () => {
    // A v0-mangled symbol: past 256 base64-like characters, and only text.
    const symbol = `_RNvMs${"0123456789abcdefABCDEF_".repeat(14)}`
    expect(
      (await asHome(deps(), withPaste(`undefined symbol: ${symbol}`))).status
    ).toBe(201)
    const d = deps()
    expect(
      await refused(d, withPaste("see data:audio/webm;base64,AAAA"))
    ).toEqual({
      error: "an index carries no audio: home keeps the audio",
    })
    expect(
      await refused(d, withPaste("https://drive.google.com/file/d/x"))
    ).toEqual({
      error: "an index names no Drive file",
    })
    expect(await refused(d, withPaste("e".repeat(20_001)))).toEqual({
      error: "a pasted error is at most 20000 characters",
    })
    // Home's cap is in characters: 20,000 emoji are 40,000 UTF-16 units.
    expect((await asHome(deps(), withPaste("🦀".repeat(20_000)))).status).toBe(
      201
    )
    // The same long run under another key is still scanned (Codex, #2864).
    const run = "A".repeat(300)
    expect(
      await refused(d, {
        ...withPaste(run),
        weeks: [
          {
            ...W46,
            pastes: [{ ...W46.pastes[0], text: run }],
            unanswered: [run],
          },
        ],
      })
    ).toEqual({ error: "an index carries no audio: home keeps the audio" })
    // Outside a paste's text, a long encoded run is refused as anywhere else.
    expect(
      await refused(d, { ...RUST, weeks: [{ ...W46, unanswered: [symbol] }] })
    ).toEqual({ error: "an index carries no audio: home keeps the audio" })
  })
})

const WRITTEN = {
  schema: "some-ui.reflection/1",
  reflection: "3f9c2a1e-7b4d-4c1a-9e2f-0a1b2c3d4e5f",
  session: "s-7f3a91c2",
  at: "2026-10-25T03:10:00.000Z",
  text: "The second scene felt slow; more level two, please.",
}
const STAMP = "drama-20261031T071503120Z"
const ASKED_FOR = {
  schema: "some-ui.drama-prompt/1",
  prompt: STAMP,
  text: [
    "> **For an agent:** follow the prompt below.",
    "",
    '<!-- notes: {"drama-20261031T071503120Z.voice-1.webm":"3f9c2a1e-7b4d"} -->',
    "Write one scene: the fiancée meets his mother.",
  ].join("\n"),
}

describe("home's interview week index (IW4)", () => {
  // A final week as home's record gives it (paulgsc/server `GET /interview-weeks/:id/record`).
  const W47 = {
    week: "2026-w47",
    opens: "2026-11-16T00:00:00-08:00",
    due: "2026-11-22T23:59:00-08:00",
    closed: true,
    sent: {
      at: "2026-11-21T20:31:07.000Z",
      receivedAt: "2026-11-21T20:31:09.120Z",
      draft: false,
    },
    questions: [
      {
        question: "conflict",
        answered: true,
        take: "note-401",
        recordedAt: "2026-11-21T20:12:40.000Z",
      },
    ],
    cards: [
      { card: "invariant-rs1", read: false, take: null, recordedAt: null },
    ],
    unanswered: [],
    unread: ["invariant-rs1"],
  }
  const INDEX = {
    schema: "some-ui.routine-index/1",
    routine: "interview",
    asOf: "2026-11-22T23:59:00.000-08:00",
    weeks: [W47],
  }
  const NAME = "index-interview-20261123T090000000Z.json"
  const asHome = (body: unknown): Promise<Response> =>
    put(deps(), "index", NAME, { token: HOME, body: JSON.stringify(body) })

  it("home puts it, before any week is final too", async () => {
    expect((await asHome(INDEX)).status).toBe(201)
    expect((await asHome({ ...INDEX, asOf: null, weeks: [] })).status).toBe(201)
    expect(
      (await asHome({ ...INDEX, weeks: [{ ...W47, sent: null }] })).status
    ).toBe(201)
  })

  it("takes only final weeks with their lists, and only its own keys", async () => {
    const error = async (body: unknown): Promise<unknown> =>
      json(await asHome(body))
    expect(await error({ ...INDEX, tickets: [] })).toEqual({
      error: "tickets is not part of an interview index",
    })
    expect(
      await error({ ...INDEX, weeks: [{ ...W47, closed: false }] })
    ).toEqual({ error: "each week must be past its deadline" })
    expect(
      await error({ ...INDEX, weeks: [{ ...W47, sent: { draft: true } }] })
    ).toEqual({ error: "each week's send must be its final, or null" })
    expect(
      await error({ ...INDEX, weeks: [{ ...W47, unread: undefined }] })
    ).toEqual({
      error:
        "each week's questions, cards, unanswered and unread must be lists",
    })
    expect(await error({ ...INDEX, weeks: [W47, W47] })).toEqual({
      error: "each week is named once",
    })
    expect(
      (
        await put(deps(), "index", "index-rust-20261123T090000000Z.json", {
          token: HOME,
          body: JSON.stringify(INDEX),
        })
      ).status
    ).toBe(422)
  })
})

describe("the phones' note, in the index folder (#4345)", () => {
  const COMMIT = "0f90e178d2a14c5be7739a1c6f0de4482b95aa31"
  const PHONE = { phone: 1, build: COMMIT }
  const NOTE = {
    schema: "some-ui.routine-index/1",
    routine: "phones",
    home: COMMIT,
    phones: [PHONE, { phone: 2, build: null }],
    recordings: {
      game: { held: 12, waiting: 78, refused: 0 },
      "rust-round": { held: 0, waiting: 0, refused: 1 },
    },
  }
  const asSent = (
    body: string,
    name = "index-phones-20261224T090000000Z.json"
  ): Promise<Response> => put(deps(), "index", name, { token: HOME, body })
  const GAME = NOTE.recordings.game

  it("home puts it, with no phone paired and nothing recorded, and with every kind home keeps", async () => {
    const kinds =
      "reflection jobs scene game studio soundbite lens leetype rust-round interview hunch day quickfire jobs-answer"
    for (const body of [
      NOTE,
      { ...NOTE, phones: [], recordings: {} },
      {
        ...NOTE,
        recordings: Object.fromEntries(
          kinds.split(" ").map((kind) => [kind, GAME])
        ),
      },
    ]) {
      expect((await asSent(JSON.stringify(body))).status).toBe(201)
    }
  })

  const KEYS = "each phone is its phone and build, and nothing else"
  const TALLY = "each kind of recording is its held, waiting and refused"
  const recording = (tally: unknown): unknown => ({
    ...NOTE,
    recordings: { game: tally },
  })
  it.each([
    [
      "a day",
      { ...NOTE, asOf: "2026-12-24T09:00:00.000Z" },
      "asOf is not part of a phones index",
    ],
    ["no home", { ...NOTE, home: undefined }, "the phones index carries home"],
    [
      "a home that is no commit",
      { ...NOTE, home: "release 186" },
      "home must be the commit home runs",
    ],
    ["a phone's name", { ...NOTE, phones: [{ ...PHONE, name: "x" }] }, KEYS],
    [
      "phones as an object",
      { ...NOTE, phones: { name: "x" } },
      "phones must be a list",
    ],
    [
      "a build that is no commit",
      { ...NOTE, phones: [{ ...PHONE, build: "" }] },
      "each phone's build is wrong",
    ],
    [
      "a phone with no build named",
      { ...NOTE, phones: [{ phone: 1 }] },
      "each phone's build is wrong",
    ],
    [
      "a phone numbered out of turn",
      { ...NOTE, phones: [{ ...PHONE, phone: 2 }] },
      "each phone's phone is wrong",
    ],
    [
      "one phone twice",
      { ...NOTE, phones: [PHONE, PHONE] },
      "each phone's phone is wrong",
    ],
    [
      "more phones than home pairs",
      {
        ...NOTE,
        phones: Array.from({ length: 33 }, (_, i) => ({
          ...PHONE,
          phone: i + 1,
        })),
      },
      "phones are at most 32",
    ],
    [
      "recordings as a list",
      { ...NOTE, recordings: [] },
      "recordings must be an object",
    ],
    [
      "no recordings",
      { ...NOTE, recordings: null },
      "recordings must be an object",
    ],
    [
      "words as a kind",
      { ...NOTE, recordings: { "my-mic-clips": GAME } },
      "each kind of recording is one home keeps",
    ],
    [
      "a count of another name",
      recording({ ...GAME, last: 3 }),
      `${TALLY}, and nothing else`,
    ],
    [
      "a count left out",
      recording({ held: 1, waiting: 0 }),
      "each kind of recording's refused is wrong",
    ],
    ["no counts", recording(null), "each kind of recording must be an object"],
    [
      "a count under 0",
      recording({ ...GAME, held: -1 }),
      "each kind of recording's held is wrong",
    ],
    [
      "part of a count",
      recording({ ...GAME, held: 1.5 }),
      "each kind of recording's held is wrong",
    ],
    [
      "a count in words",
      recording({ ...GAME, held: "twelve" }),
      "each kind of recording's held is wrong",
    ],
  ])(
    "refuses %s: versions and counts, and nothing else",
    async (_, body, error) => {
      const answer = await asSent(JSON.stringify(body))
      expect(answer.status).toBe(422)
      expect(await json(answer)).toEqual({ error })
    }
  )

  it("refuses text the body it reads to doesn't show, since the bytes sent are the bytes kept", async () => {
    const text = JSON.stringify(NOTE)
    const said = {
      error: "a phones index is written as JSON.stringify writes it",
    }
    for (const [was, now] of [
      ['"home":', '"home":"any words","home":'],
      ['{"phone":1,', '{"phone":1,"build":"any words",'],
      ['"game":', '"game":{"title":"any words"},"game":'],
      ['"held":12', '"held":12.000'],
      ['"phones":', ' "phones":'],
    ] as const) {
      expect(text).toContain(was)
      const answer = await asSent(text.replace(was, now))
      expect(answer.status, now).toBe(422)
      expect(await json(answer), now).toEqual(said)
    }
  })

  it("refuses it under another routine's name", async () => {
    const answer = await asSent(
      JSON.stringify(NOTE),
      "index-jobs-20261224T090000000Z.json"
    )
    expect(await json(answer)).toEqual({
      error: "the name must carry the body's routine",
    })
  })
})

describe("written reflections", () => {
  const REFLECTION = JSON.stringify(WRITTEN)
  const NAME = `reflection-${WRITTEN.reflection}.json`
  const asHome = (
    d: Deps,
    name: string,
    body: string = REFLECTION
  ): Promise<Response> => put(d, "reflection", name, { token: HOME, body })

  it("home puts a reflection once, and the routine reads it; neither the other way", async () => {
    const d = deps()
    expect((await asHome(d, NAME)).status).toBe(201)
    expect((await asHome(d, NAME)).status).toBe(200)
    expect(
      (await asHome(d, NAME, JSON.stringify({ ...WRITTEN, text: "other" })))
        .status
    ).toBe(409)

    const path = `/v1/reflection/items/${NAME}`
    const read = await send(d, "GET", path)
    expect(read.status).toBe(200)
    expect(await read.text()).toBe(REFLECTION)
    expect((await send(d, "GET", "/v1/reflection/items")).status).toBe(200)
    expect((await send(d, "GET", path, { token: HOME })).status).toBe(403)
    expect(
      (await send(d, "GET", "/v1/reflection/items", { token: HOME })).status
    ).toBe(403)
    expect(
      (await put(d, "reflection", NAME, { body: REFLECTION })).status
    ).toBe(403)
  })

  it("the routine neither lists archived reflections nor asks one back", async () => {
    const d = deps()
    expect((await asHome(d, NAME)).status).toBe(201)
    expect((await send(d, "GET", "/v1/reflection/archived")).status).toBe(403)
    expect((await send(d, "PUT", `/v1/reflection/wanted/${NAME}`)).status).toBe(
      403
    )
  })

  it("takes only a written reflection's own shape", async () => {
    const d = deps()
    const { text: _text, ...untexted } = WRITTEN
    const { at: _at, ...undated } = WRITTEN
    const { session: _session, ...unsessioned } = WRITTEN
    const shapes: ReadonlyArray<readonly [unknown, string]> = [
      [{ ...WRITTEN, kind: "text" }, "kind is not part of a reflection"],
      [{ ...WRITTEN, atMs: 1000 }, "atMs is not part of a reflection"],
      [
        { ...WRITTEN, answers: { difficulty: "right" } },
        "answers is not part of a reflection",
      ],
      [untexted, "text must be what was written"],
      [{ ...WRITTEN, text: "  " }, "text must be what was written"],
      [undated, "at must be when it was written"],
      [{ ...WRITTEN, at: "yesterday" }, "at must be when it was written"],
      [unsessioned, "session must name the session it is about"],
      [{ ...WRITTEN, reflection: 7 }, "reflection must be the reflection's id"],
      [
        { ...WRITTEN, reflection: "a/b" },
        "the name must carry the reflection's id",
      ],
      [
        { ...WRITTEN, reflection: "another-id" },
        "the name must carry the reflection's id",
      ],
    ]
    for (const [body, why] of shapes) {
      const answer = await asHome(d, NAME, JSON.stringify(body))
      expect(answer.status).toBe(422)
      expect(await json(answer)).toEqual({ error: why })
    }
    for (const name of [
      "reflection-.json",
      `reflection-${"a".repeat(65)}.json`,
      "reflection-a.b.json",
      `reflection-${WRITTEN.reflection}.webm`,
      `${WRITTEN.reflection}.json`,
    ]) {
      expect((await asHome(d, name)).status).toBe(422)
    }
  })
})

describe("drama prompts", () => {
  const PROMPT = JSON.stringify(ASKED_FOR)
  const NAME = `${STAMP}.prompt.json`
  const asHome = (
    d: Deps,
    name: string,
    body: string = PROMPT
  ): Promise<Response> => put(d, "prompt", name, { token: HOME, body })

  it("home puts a prompt once, and the routine reads it; neither the other way", async () => {
    const d = deps()
    expect((await asHome(d, NAME)).status).toBe(201)

    const path = `/v1/prompt/items/${NAME}`
    const read = await send(d, "GET", path)
    expect(read.status).toBe(200)
    expect(await read.text()).toBe(PROMPT)
    expect((await send(d, "GET", "/v1/prompt/items")).status).toBe(200)
    expect((await send(d, "GET", path, { token: HOME })).status).toBe(403)
    expect(
      (await send(d, "GET", "/v1/prompt/items", { token: HOME })).status
    ).toBe(403)
    expect((await put(d, "prompt", NAME, { body: PROMPT })).status).toBe(403)
  })

  it("the routine neither lists archived prompts nor asks one back", async () => {
    const d = deps()
    expect((await asHome(d, NAME)).status).toBe(201)
    expect((await send(d, "GET", "/v1/prompt/archived")).status).toBe(403)
    expect((await send(d, "PUT", `/v1/prompt/wanted/${NAME}`)).status).toBe(403)
  })

  it("takes only a prompt's own shape", async () => {
    const d = deps()
    const { text: _text, ...untexted } = ASKED_FOR
    const shapes: ReadonlyArray<readonly [unknown, string]> = [
      [{ ...ASKED_FOR, notes: ["a"] }, "notes is not part of a prompt"],
      [
        { ...ASKED_FOR, at: "2026-10-31T07:15:03.120Z" },
        "at is not part of a prompt",
      ],
      [untexted, "text must be the prompt"],
      [{ ...ASKED_FOR, text: "  " }, "text must be the prompt"],
      [
        { ...ASKED_FOR, prompt: "drama-2026-10-31" },
        "the name must carry the prompt's stamp",
      ],
      [
        { ...ASKED_FOR, prompt: "drama-20261031T071503121Z" },
        "the name must carry the prompt's stamp",
      ],
      [{ ...ASKED_FOR, prompt: 7 }, "prompt must be the prompt's stamp"],
    ]
    for (const [body, why] of shapes) {
      const answer = await asHome(d, NAME, JSON.stringify(body))
      expect(answer.status).toBe(422)
      expect(await json(answer)).toEqual({ error: why })
    }
    for (const name of [
      `${STAMP}.json`,
      `${STAMP}.prompt.md`,
      "drama-20261031T0715031Z.prompt.json",
      `prompt-${STAMP}.json`,
    ]) {
      expect((await asHome(d, name)).status).toBe(422)
    }
  })
})

describe("what goes with a Rust Rounds ask: its paste and the routine's answer (C2561)", () => {
  const PASTE = {
    schema: "some-ui.rust-paste/1",
    prompt: "rust-20261220T180501234Z",
    ref: "2026-w51:PASTE:2026-12-20T18:04:55.120Z",
    text: "error[E0499]: cannot borrow `x` as mutable more than once at a time",
  }
  const PASTE_NAME = "rust-20261220T180501234Z.paste.json"
  const ANSWER = {
    schema: "some-ui.rust-answer/1",
    prompt: "rust-20261220T180501234Z",
    at: "2026-12-20T18:11:00.000Z",
    outcome: "listed",
  }
  const ANSWER_NAME = "rust-answer-20261220T180501234Z.json"
  /** The longest reply: 6 paragraphs, 4096 bytes in all, a third as many characters. */
  const FULL_REPLY = [
    ...Array.from({ length: 5 }, () => `${"가".repeat(227)}a`),
    `${"가".repeat(228)}ab`,
  ]

  it("home puts the paste beside the ask, and the routine reads it", async () => {
    const d = deps()
    expect(
      (
        await put(d, "prompt", PASTE_NAME, {
          token: HOME,
          body: JSON.stringify(PASTE),
        })
      ).status
    ).toBe(201)
    const read = await send(d, "GET", `/v1/prompt/items/${PASTE_NAME}`)
    expect(await read.json()).toEqual(PASTE)
    expect(
      (await put(d, "prompt", PASTE_NAME, { body: JSON.stringify(PASTE) }))
        .status
    ).toBe(403)
  })

  it("takes only a paste's own shape", async () => {
    const d = deps()
    const shapes: ReadonlyArray<readonly [unknown, string]> = [
      [{ ...PASTE, note: "x" }, "note is not part of a Rust Rounds paste"],
      [
        { ...PASTE, prompt: "rust-20261220T180501235Z" },
        "the name must carry the ask's stamp",
      ],
      [{ ...PASTE, ref: "2026-w51:FOCUS:x" }, "ref must be the paste's line"],
      [{ ...PASTE, ref: "x:PASTE:" }, "ref must be the paste's line"],
      [
        { ...PASTE, ref: "2026-w51:PASTE:2026-12-20T18:04:55.120Z:PASTE:c" },
        "ref must be the paste's line",
      ],
      [
        { ...PASTE, ref: "2026-w51:PASTE:soon" },
        "ref must be the paste's line",
      ],
      [{ ...PASTE, text: " " }, "text must be the paste"],
      // Words, not one run: a long run of letters is refused as audio first.
      [
        { ...PASTE, text: "error E0499. ".repeat(1_600) },
        "text must be the paste",
      ],
    ]
    const unreal = await put(
      d,
      "prompt",
      "rust-20261399T180501234Z.paste.json",
      {
        token: HOME,
        body: JSON.stringify({ ...PASTE, prompt: "rust-20261399T180501234Z" }),
      }
    )
    expect(await json(unreal)).toEqual({
      error: "prompt must be a moment on the calendar",
    })
    for (const [body, why] of shapes) {
      const answer = await put(d, "prompt", PASTE_NAME, {
        token: HOME,
        body: JSON.stringify(body),
      })
      expect([answer.status, await answer.text()]).toEqual([
        422,
        expect.stringContaining(why),
      ])
    }
  })

  it("the routine puts its answer in brief, and home reads it", async () => {
    const d = deps()
    expect(
      (await put(d, "brief", ANSWER_NAME, { body: JSON.stringify(ANSWER) }))
        .status
    ).toBe(201)
    const read = await send(d, "GET", `/v1/brief/items/${ANSWER_NAME}`, {
      token: HOME,
    })
    expect(await read.json()).toEqual(ANSWER)
    const noted = {
      ...ANSWER,
      prompt: "rust-20261220T190000000Z",
      outcome: "refused",
      note: "Its ask's schema is not some-ui.rust-ask/1.",
    }
    expect(
      (
        await put(d, "brief", "rust-answer-20261220T190000000Z.json", {
          body: JSON.stringify(noted),
        })
      ).status
    ).toBe(201)
  })

  it("the routine puts a reply to a reflection, up to 4096 bytes, and home reads it (RR40)", async () => {
    const d = deps()
    const replied = { ...ANSWER, outcome: "replied", reply: FULL_REPLY }
    expect(new TextEncoder().encode(FULL_REPLY.join("")).byteLength).toBe(4_096)
    expect(
      (await put(d, "brief", ANSWER_NAME, { body: JSON.stringify(replied) }))
        .status
    ).toBe(201)
    const read = await send(d, "GET", `/v1/brief/items/${ANSWER_NAME}`, {
      token: HOME,
    })
    expect(await read.json()).toEqual(replied)
  })

  it("takes only an answer's own shape", async () => {
    const d = deps()
    const shapes: ReadonlyArray<readonly [unknown, string]> = [
      [{ ...ANSWER, steps: [] }, "steps is not part of a Rust Rounds answer"],
      [
        { ...ANSWER, prompt: "rust-20261220T180501235Z" },
        "prompt must be the ask's stamp",
      ],
      [{ ...ANSWER, at: "soon" }, "at must be when the routine answered"],

      [
        { ...ANSWER, outcome: "done" },
        "outcome must be folded, listed, replied or refused",
      ],
      ...["folded", "listed", "refused"].map(
        (outcome) =>
          [
            { ...ANSWER, outcome, reply: ["Yes."] },
            "reply goes only with",
          ] as const
      ),
      [
        { ...ANSWER, outcome: "replied", reply: ["ab".repeat(128)] },
        "no run of 256",
      ],
      [
        {
          ...ANSWER,
          outcome: "replied",
          reply: ["See https://drive.google.com/file/d/1/view"],
        },
        "no Drive link",
      ],
      [{ ...ANSWER, outcome: "replied" }, "reply must be 1 to 6 paragraphs"],
      ...[
        "Yes.",
        [],
        [" "],
        ["Two\nlines."],
        ["Two\u2028lines."],
        ["Half an emoji \ud83d"],
        [7],
        Array.from({ length: 7 }, () => "Yes."),
        [...FULL_REPLY.slice(0, 5), `${FULL_REPLY.at(-1) ?? ""}c`],
      ].map(
        (reply) =>
          [
            { ...ANSWER, outcome: "replied", reply },
            "reply must be 1 to 6 paragraphs",
          ] as const
      ),
      [{ ...ANSWER, note: "x".repeat(201) }, "note must be one line"],
    ]
    for (const [body, why] of shapes) {
      const answer = await put(d, "brief", ANSWER_NAME, {
        body: JSON.stringify(body),
      })
      expect([answer.status, await answer.text()]).toEqual([
        422,
        expect.stringContaining(why),
      ])
    }
    const unreal = await put(
      d,
      "brief",
      "rust-answer-20261399T180501234Z.json",
      {
        body: JSON.stringify({ ...ANSWER, prompt: "rust-20261399T180501234Z" }),
      }
    )
    expect(await json(unreal)).toEqual({
      error: "prompt must be a moment on the calendar",
    })
    expect(
      (
        await put(d, "brief", "rust-answer-2026-12-20.json", {
          body: JSON.stringify(ANSWER),
        })
      ).status
    ).toBe(422)
  })
})

describe("a Rust Rounds ask, the prompt family's second member (C2561)", () => {
  const ASK = {
    schema: "some-ui.rust-ask/1",
    prompt: "rust-20261220T180501234Z",
    ask: "try",
    due: "2026-12-20T18:05:01.234Z",
    ref: "2026-w51:PASTE:2026-12-20T18:04:55.120Z",
  }
  const NAME = "rust-20261220T180501234Z.prompt.json"
  const asHome = (
    d: Deps,
    name: string,
    body: unknown = ASK
  ): Promise<Response> =>
    put(d, "prompt", name, { token: HOME, body: JSON.stringify(body) })

  it("home puts it beside the drama prompts, and the routine finds it in the same listing", async () => {
    const d = deps()
    expect((await asHome(d, `${STAMP}.prompt.json`, ASKED_FOR)).status).toBe(
      201
    )
    expect((await asHome(d, NAME)).status).toBe(201)
    expect(
      (
        await asHome(d, "rust-20261220T190000000Z.prompt.json", {
          ...ASK,
          prompt: "rust-20261220T190000000Z",
          ask: "focus",
          due: "2026-12-21T06:00:00Z",
        })
      ).status
    ).toBe(201)
    expect(
      (
        await asHome(d, "rust-20270112T170530000Z.prompt.json", {
          ...ASK,
          prompt: "rust-20270112T170530000Z",
          ask: "reading",
          due: "2027-01-13T14:00:00Z",
          ref: "2027-w02:RR-101:reading:2:2027-01-12T17:04:00.000Z",
        })
      ).status
    ).toBe(201)
    const listed = await json(await send(d, "GET", "/v1/prompt/items"))
    expect(listed).toMatchObject({
      items: [
        { name: `${STAMP}.prompt.json` },
        { name: NAME },
        { name: "rust-20261220T190000000Z.prompt.json" },
        { name: "rust-20270112T170530000Z.prompt.json" },
      ],
    })
    expect(
      (await put(d, "prompt", NAME, { body: JSON.stringify(ASK) })).status
    ).toBe(403)
  })

  it("takes only what it asks, when, and the record's id", async () => {
    const d = deps()
    const { ref: _ref, ...unreferenced } = ASK
    const shapes: ReadonlyArray<readonly [unknown, string]> = [
      [
        { ...ASK, text: "the guess, copied" },
        "text is not part of a Rust Rounds ask",
      ],
      [{ ...ASK, ask: "essay" }, "ask must be try, focus or reading"],
      [
        { ...ASK, due: "tomorrow" },
        "due must be when the routine should answer",
      ],
      [unreferenced, "ref must be the id of the record it is about"],
      [{ ...ASK, ref: "a b" }, "ref must be the id of the record it is about"],
      [
        { ...ASK, prompt: "rust-20261220T180501235Z" },
        "the name must carry the ask's stamp",
      ],
      [{ ...ASK, prompt: 7 }, "prompt must be the ask's stamp"],
      [{ ...ASK, schema: "some-ui.drama-prompt/1" }, "schema"],
      [
        { ...ASK, due: "2027-01-17T18:05:01.235Z" },
        "due must be within 28 days of when it was asked",
      ],
      [
        { ...ASK, due: "2026-12-20T18:05:01.233Z" },
        "due must not be before it was asked",
      ],
      [
        { ...ASK, due: "2027-02-29T00:00:00Z" },
        "due must be when the routine should answer",
      ],
    ]
    for (const [body, why] of shapes) {
      const answer = await asHome(d, NAME, body)
      expect([answer.status, await answer.text()]).toEqual([
        422,
        expect.stringContaining(why),
      ])
    }
    expect(
      (await asHome(d, NAME, { ...ASK, due: "2027-01-17T18:05:01.234Z" }))
        .status
    ).toBe(201)
    expect(
      (
        await asHome(d, "rust-20280228T120000000Z.prompt.json", {
          ...ASK,
          prompt: "rust-20280228T120000000Z",
          due: "2028-02-29T04:00:00-08:00",
        })
      ).status
    ).toBe(201)
    expect(
      await json(
        await asHome(d, "rust-20270229T120000000Z.prompt.json", {
          ...ASK,
          prompt: "rust-20270229T120000000Z",
          due: "2027-03-01T12:00:00Z",
        })
      )
    ).toEqual({ error: "prompt must be a moment on the calendar" })
    const unreal = {
      ...ASK,
      prompt: "rust-20261231T250000000Z",
    }
    expect(
      await json(
        await asHome(d, "rust-20261231T250000000Z.prompt.json", unreal)
      )
    ).toEqual({ error: "prompt must be a moment on the calendar" })
    for (const name of [
      "rust-20261220T18050123Z.prompt.json",
      "rust-20261220T180501234Z.json",
      "rounds-20261220T180501234Z.prompt.json",
    ]) {
      expect((await asHome(d, name)).status).toBe(422)
    }
  })
})

const NOTED = {
  schema: "some-ui.episode-note/1",
  note: "3f9c2a1e-7b4d-4c1a-9e2f-0a1b2c3d4e5f",
  feed: "call",
  episode: "2026-11-13",
  atMs: 134_000,
  categories: ["shallow", "overlap"],
  take: null,
  writtenAt: "2026-11-14T03:00:00.000Z",
}

describe("notes on an episode", () => {
  const NOTE = JSON.stringify(NOTED)
  const NAME = `feedback-${NOTED.note}.json`
  const asHome = (
    d: Deps,
    name: string,
    body: string = NOTE
  ): Promise<Response> => put(d, "feedback", name, { token: HOME, body })

  it("home puts a note once, and the routine reads it; neither the other way", async () => {
    const d = deps()
    expect((await asHome(d, NAME)).status).toBe(201)
    expect((await asHome(d, NAME)).status).toBe(200)
    expect(
      (await asHome(d, NAME, JSON.stringify({ ...NOTED, atMs: 1 }))).status
    ).toBe(409)

    const path = `/v1/feedback/items/${NAME}`
    const read = await send(d, "GET", path)
    expect(read.status).toBe(200)
    expect(await read.text()).toBe(NOTE)
    expect((await send(d, "GET", path, { token: HOME })).status).toBe(403)
    expect((await put(d, "feedback", NAME, { body: NOTE })).status).toBe(403)
  })

  it("the routine neither lists archived notes nor asks one back", async () => {
    const d = deps()
    expect((await asHome(d, NAME)).status).toBe(201)
    expect((await send(d, "GET", "/v1/feedback/archived")).status).toBe(403)
    expect((await send(d, "PUT", `/v1/feedback/wanted/${NAME}`)).status).toBe(
      403
    )
  })

  it("takes a spoken note's take by its id", async () => {
    const d = deps()
    const body = JSON.stringify({ ...NOTED, take: "take-7f3a91c2" })
    expect((await asHome(d, NAME, body)).status).toBe(201)
  })

  it("takes only a note's own shape", async () => {
    const d = deps()
    const shapes: ReadonlyArray<readonly [unknown, string]> = [
      [{ ...NOTED, words: "too slow" }, "words is not part of a note"],
      [
        { ...NOTED, audio: "T2dnUwACAAAAAAAA" },
        "a note carries no audio: a spoken one goes as its take's transcript",
      ],
      [{ ...NOTED, driveId: "1AbCdEf" }, "a note names no Drive file"],
      [{ ...NOTED, note: "another-id" }, "the name must carry the note's id"],
      [{ ...NOTED, note: "a/b" }, "the name must carry the note's id"],
      [{ ...NOTED, feed: "drama" }, "feed must be call or playoff-delta"],
      [{ ...NOTED, episode: "" }, "episode must name the episode"],
      [
        { ...NOTED, atMs: -1 },
        "atMs must be the moment, in whole milliseconds from the start",
      ],
      [
        { ...NOTED, atMs: 1.5 },
        "atMs must be the moment, in whole milliseconds from the start",
      ],
      ...[
        [],
        ["overlap", "shallow"],
        ["voice", "voice"],
        ["louder"],
        [["shallow"], "overlap"],
        [["overlap"]],
      ].map(
        (categories) =>
          [
            { ...NOTED, categories },
            "categories must be the fixed set's, each once, in its order",
          ] as const
      ),
      [
        { ...NOTED, take: 7 },
        "take must be the spoken note's take id, or null",
      ],
      [
        { ...NOTED, writtenAt: "Tuesday" },
        "writtenAt must be when it was written",
      ],
    ]
    for (const [body, why] of shapes) {
      const answer = await asHome(d, NAME, JSON.stringify(body))
      expect(answer.status).toBe(422)
      expect(await json(answer)).toEqual({ error: why })
    }
    // A body that carries its name, so only the name's own rule refuses it.
    for (const note of ["a.b", "a b", "a".repeat(65)]) {
      const answer = await asHome(
        d,
        `feedback-${note}.json`,
        JSON.stringify({ ...NOTED, note })
      )
      expect(answer.status).toBe(422)
      expect(await json(answer)).toEqual({
        error: "the name does not fit this folder",
      })
    }
    for (const name of ["feedback-.json", `feedback-${"a".repeat(65)}.json`]) {
      expect((await asHome(d, name)).status).toBe(422)
    }
  })
})

const READY = {
  schema: "some-ui.take-pickup/1",
  note: "take-7f3a91c2",
  ref: "build-journal:ep04:2",
  heard: "This shot opens on the conveyor page, then cuts to the phone.",
  labels: ["ep04", "opening"],
  readyAt: "2026-11-13T21:40:00.000Z",
  seq: 3,
}
const FILED = {
  schema: "some-ui.take-picked/1",
  note: READY.note,
  seq: READY.seq,
  issue: "paulgsc/some-ui#2990",
}

describe("a take ready for pickup, and the routine's answer (CONVEYOR3)", () => {
  const PICKUP = JSON.stringify(READY)
  const PICKED = JSON.stringify(FILED)
  const PICKUP_NAME = `pickup-${READY.note}-${READY.seq}.json`
  const PICKED_NAME = `picked-${FILED.note}-${FILED.seq}.json`
  const asHome = (
    d: Deps,
    name: string,
    body: string = PICKUP
  ): Promise<Response> => put(d, "pickup", name, { token: HOME, body })
  const asRoutine = (
    d: Deps,
    name: string,
    body: string = PICKED
  ): Promise<Response> => put(d, "picked", name, { body })

  it("home puts a pickup once, and the routine reads it; neither the other way", async () => {
    const d = deps()
    expect((await asHome(d, PICKUP_NAME)).status).toBe(201)
    expect((await asHome(d, PICKUP_NAME)).status).toBe(200)
    expect(
      (
        await asHome(
          d,
          PICKUP_NAME,
          JSON.stringify({ ...READY, labels: ["ep05"] })
        )
      ).status
    ).toBe(409)
    const path = `/v1/pickup/items/${PICKUP_NAME}`
    const read = await send(d, "GET", path)
    expect(read.status).toBe(200)
    expect(await read.text()).toBe(PICKUP)
    expect((await send(d, "GET", path, { token: HOME })).status).toBe(403)
    expect((await put(d, "pickup", PICKUP_NAME, { body: PICKUP })).status).toBe(
      403
    )
  })

  it("the routine neither lists archived pickups nor asks one back", async () => {
    const d = deps()
    expect((await asHome(d, PICKUP_NAME)).status).toBe(201)
    expect((await send(d, "GET", "/v1/pickup/archived")).status).toBe(403)
    expect(
      (await send(d, "PUT", `/v1/pickup/wanted/${PICKUP_NAME}`)).status
    ).toBe(403)
  })

  it("the routine puts its answer, which rings home, and home reads it; neither the other way", async () => {
    const rings: Array<Folder> = []
    const d = deps(memoryStore(), [], rings)
    expect((await asRoutine(d, PICKED_NAME)).status).toBe(201)
    expect(rings).toEqual(["picked"])
    expect((await asRoutine(d, PICKED_NAME)).status).toBe(200)
    expect(rings).toEqual(["picked"])
    const path = `/v1/picked/items/${PICKED_NAME}`
    const read = await send(d, "GET", path, { token: HOME })
    expect(read.status).toBe(200)
    expect(await read.text()).toBe(PICKED)
    expect(
      (await send(d, "GET", "/v1/picked/items", { token: HOME })).status
    ).toBe(200)
    expect(
      (await put(d, "picked", PICKED_NAME, { token: HOME, body: PICKED }))
        .status
    ).toBe(403)
  })

  it("takes a take with no labels, and with as many and as long as home keeps", async () => {
    const d = deps()
    const labelled = [
      [],
      Array.from({ length: 8 }, (_, n) => `l${n}`),
      ["a".repeat(32)],
      ["\u{1F600}".repeat(32)],
      // Home's trim (Rust's) keeps U+FEFF, so the mailbox takes it too.
      ["\uFEFFep04"],
    ]
    for (const [seq, labels] of labelled.entries()) {
      const body = JSON.stringify({ ...READY, seq: seq + 1, labels })
      const name = `pickup-${READY.note}-${seq + 1}.json`
      expect([labels, (await asHome(d, name, body)).status]).toEqual([
        labels,
        201,
      ])
    }
  })

  it("names a pickup and its answer only as <folder>-<note>-<seq>.json", async () => {
    const d = deps()
    // Each body carries its name, so only the name's own rule refuses it.
    for (const note of ["a".repeat(65), "a b"]) {
      for (const [folder, base, token] of [
        ["pickup", READY, HOME],
        ["picked", FILED, ROUTINE],
      ] as const) {
        const answer = await put(d, folder, `${folder}-${note}-3.json`, {
          token,
          body: JSON.stringify({ ...base, note, seq: 3 }),
        })
        expect([folder, note, await json(answer)]).toEqual([
          folder,
          note,
          { error: "the name does not fit this folder" },
        ])
      }
    }
    for (const [folder, base, token] of [
      ["pickup", READY, HOME],
      ["picked", FILED, ROUTINE],
    ] as const) {
      for (const name of [
        `${folder}-${base.note}.json`,
        `${folder}-${base.note}-0.json`,
        `${folder}-${base.note}-03.json`,
        `${folder}-${base.note}-3.txt`,
      ]) {
        const answer = await put(d, folder, name, {
          token,
          body: JSON.stringify(base),
        })
        expect([name, await json(answer)]).toEqual([
          name,
          { error: "the name does not fit this folder" },
        ])
      }
    }
  })

  it("takes only a pickup's own shape, and no comment", async () => {
    const d = deps()
    const shapes: ReadonlyArray<readonly [unknown, string]> = [
      [
        { ...READY, comment: "use the second half" },
        "comment is not part of a take ready for pickup",
      ],
      [
        { ...READY, audio: "T2dnUwACAAAAAAAA" },
        "a take carries no audio: home keeps the audio",
      ],
      [
        { ...READY, heard: `data:audio/webm;base64,${"A".repeat(40)}` },
        "a take carries no audio: home keeps the audio",
      ],
      [
        { ...READY, driveId: "1AbCdEf" },
        "a take names no Drive file: home keeps the audio",
      ],
      [{ ...READY, note: "a/b" }, "note must be the take's id"],
      [{ ...READY, seq: 0 }, "seq must be the ready-for-pickup move's number"],
      [
        { ...READY, seq: 1.5 },
        "seq must be the ready-for-pickup move's number",
      ],
      [
        { ...READY, seq: "3" },
        "seq must be the ready-for-pickup move's number",
      ],
      [
        { ...READY, seq: 2 ** 53 },
        "seq must be the ready-for-pickup move's number",
      ],
      [
        { ...READY, note: "another-take" },
        "the name must carry the take's id and the move's number",
      ],
      [
        { ...READY, seq: 4 },
        "the name must carry the take's id and the move's number",
      ],
      [{ ...READY, ref: "" }, "ref must name the shot the take belongs to"],
      [{ ...READY, heard: "  " }, "heard must be what home heard in the take"],
      [{ ...READY, heard: null }, "heard must be what home heard in the take"],
      ...[
        undefined,
        "ep04",
        [""],
        [" ep04"],
        ["ep04 "],
        // C1 controls inside a label, past the edge rule (U+0085 is also White_Space).
        ["x\u0085x"],
        ["a\u0080"],
        ["\u007f"],
        null,
        // Code points, as home counts them: 33 astral characters.
        ["\u{1F600}".repeat(33)],
        ["a".repeat(33)],
        ["tab\there"],
        [7],
        Array.from({ length: 9 }, (_, n) => `l${n}`),
      ].map(
        (labels) =>
          [
            { ...READY, labels },
            "labels must be the take's, at most 8, each 1 to 32 printable characters with no space at either end",
          ] as const
      ),
      [
        { ...READY, readyAt: "Thursday" },
        "readyAt must be when the take was moved to ready for pickup",
      ],
    ]
    for (const [body, why] of shapes) {
      const answer = await asHome(d, PICKUP_NAME, JSON.stringify(body))
      expect([body, answer.status]).toEqual([body, 422])
      expect(await json(answer)).toEqual({ error: why })
    }
  })

  it("takes only an answer's own shape", async () => {
    const d = deps()
    const shapes: ReadonlyArray<readonly [unknown, string]> = [
      [
        { ...FILED, labels: ["ep04"] },
        "labels is not part of a take picked up",
      ],
      [{ ...FILED, note: "a/b" }, "note must be the take's id"],
      [{ ...FILED, seq: 0 }, "seq must be the ready-for-pickup move's number"],
      [
        { ...FILED, note: "another-take" },
        "the name must carry the take's id and the move's number",
      ],
      [
        { ...FILED, seq: 4 },
        "the name must carry the take's id and the move's number",
      ],
      ...[
        "#2990",
        "paulgsc/some-ui",
        "paulgsc/some-ui#0",
        "paulgsc/some-ui#02",
        "https://github.com/paulgsc/some-ui/issues/2990",
        "paul gsc/some-ui#1",
        `${"a".repeat(101)}/some-ui#1`,
        "paulgsc/some-ui#1234567890",
        2990,
      ].map(
        (issue) =>
          [
            { ...FILED, issue },
            "issue must be the issue it was filed as, <owner>/<repo>#<n>",
          ] as const
      ),
    ]
    for (const [body, why] of shapes) {
      const answer = await asRoutine(d, PICKED_NAME, JSON.stringify(body))
      expect([body, answer.status]).toEqual([body, 422])
      expect(await json(answer)).toEqual({ error: why })
    }
  })
})

describe("a reflection or a prompt", () => {
  it.each([
    {
      folder: "reflection" as const,
      name: `reflection-${WRITTEN.reflection}.json`,
      body: WRITTEN,
      audio:
        "a reflection carries no audio: a spoken one goes as its transcript",
      drive: "a reflection names no Drive file",
    },
    {
      folder: "prompt" as const,
      name: `${STAMP}.prompt.json`,
      body: ASKED_FOR,
      audio:
        "a prompt carries no audio: its scene notes go as their transcripts",
      drive: "a prompt names no Drive file",
    },
  ])(
    "refuses a $folder that carries audio or names a Drive file, and says why",
    async ({ folder, name, body, audio, drive }) => {
      const d = deps()
      const refused: ReadonlyArray<readonly [unknown, string]> = [
        [{ ...body, audio: "T2dnUwACAAAAAAAA" }, audio],
        [{ ...body, text: "here data:audio/webm;base64,GkXfo59ChoEB" }, audio],
        [{ ...body, driveId: "1AbCdEf" }, drive],
        [
          { ...body, text: "see https://drive.google.com/file/d/1AbC/view" },
          drive,
        ],
      ]
      for (const [refusedBody, why] of refused) {
        const answer = await put(d, folder, name, {
          token: HOME,
          body: JSON.stringify(refusedBody),
        })
        expect(answer.status).toBe(422)
        expect(await json(answer)).toEqual({ error: why })
      }
    }
  )
})

describe("names", () => {
  it("a name that breaks the folder's pattern is refused", async () => {
    const d = deps()
    const refused: ReadonlyArray<readonly [Folder, string, string]> = [
      ["brief", "digest-2026-10-21.txt", ROUTINE],
      ["brief", "digest-2026-10-21.json.bak", ROUTINE],
      ["brief", "digest-26-10-21.json", ROUTINE],
      ["brief", "digest-2026-10-21.json%0A", ROUTINE],
      ["brief", "Digest-2026-10-21.json", ROUTINE],
      ["brief", "..%2Fdigest-2026-10-21.json", ROUTINE],
      ["decisions", "decisions-2026-10-21-.json", HOME],
      ["decisions", "decisions-2026-10-21-x.json", HOME],
      ["decisions", "digest-2026-10-21.json", HOME],
      ["scout", "scouts-2026-10-21.json", HOME],
      ["scout", "scouts-20261021T14520.json", HOME],
      // Voice notes match no folder, on purpose.
      ["brief", "voice-2026-10-21.webm", ROUTINE],
      ["decisions", "decisions-2026-10-21-voice.json", HOME],
      ["scout", "scouts-20261021T145200.m4a", HOME],
    ]
    for (const [folder, name, token] of refused) {
      const body =
        folder === "brief"
          ? DIGEST
          : folder === "decisions"
            ? DECISIONS
            : SCOUTS
      const response = await put(d, folder, name, { token, body })
      expect([folder, name, response.status]).toEqual([folder, name, 422])
    }
  })

  it("the decisions folder takes a numbered second file for a day", async () => {
    const d = deps()
    for (const name of [
      "decisions-2026-10-21.json",
      "decisions-2026-10-21-2.json",
      "decisions-2026-10-21-13.json",
    ]) {
      expect(
        (await put(d, "decisions", name, { token: HOME, body: DECISIONS }))
          .status
      ).toBe(201)
    }
  })
})

describe("bodies", () => {
  it("a body whose schema does not match its folder is refused", async () => {
    const d = deps()
    const wrong: ReadonlyArray<string> = [
      DECISIONS, // another folder's schema
      JSON.stringify({ schema: "some-ui.job-digest/2" }),
      JSON.stringify({ picks: [] }),
      JSON.stringify([{ schema: "some-ui.job-digest/1" }]),
      JSON.stringify({ schema: ["some-ui.job-digest/1"] }),
      "null",
      '"some-ui.job-digest/1"',
    ]
    for (const body of wrong) {
      const response = await put(d, "brief", DIGEST_NAME, { body })
      expect([body, response.status]).toEqual([body, 422])
    }
    expect(
      (await put(d, "scout", SCOUTS_NAME, { token: HOME, body: DIGEST })).status
    ).toBe(422)
    expect(
      (await put(d, "decisions", DECISIONS_NAME, { token: HOME, body: SCOUTS }))
        .status
    ).toBe(422)
  })

  it("a body that is not JSON, or not application/json, is refused", async () => {
    const d = deps()
    expect((await put(d, "brief", DIGEST_NAME, { body: "{" })).status).toBe(422)
    expect((await put(d, "brief", DIGEST_NAME, { body: "" })).status).toBe(422)
    expect(
      (await put(d, "brief", DIGEST_NAME, { body: DIGEST, type: "text/plain" }))
        .status
    ).toBe(422)
    expect(
      (await put(d, "brief", DIGEST_NAME, { body: DIGEST, type: null })).status
    ).toBe(422)
    expect(
      (await put(d, "brief", DIGEST_NAME, { body: `\uFEFF${DIGEST}` })).status
    ).toBe(422)
    const ok = await put(d, "brief", DIGEST_NAME, {
      body: DIGEST,
      type: "Application/JSON; charset=utf-8",
    })
    expect(ok.status).toBe(201)
  })

  it("a body that is not UTF-8 is refused", async () => {
    const d = deps()
    const response = await handle(
      new Request(`https://mailbox.test/v1/brief/items/${DIGEST_NAME}`, {
        method: "PUT",
        headers: {
          authorization: `Bearer ${ROUTINE}`,
          "content-type": "application/json",
        },
        body: new Uint8Array([0x7b, 0xff, 0x7d]),
      }),
      d
    )
    expect(response.status).toBe(422)
  })

  it("a body over the cap is refused before it is read", async () => {
    const { store, touched } = untouchable()
    const d = deps(store)
    // Declares one byte too many, and the stream is never pulled.
    const { response, pulls } = streamed(d, [new Uint8Array(10)], {
      "content-length": String(MAX_BODY_BYTES + 1),
    })
    const big = await response
    expect(big.status).toBe(413)
    expect(await json(big)).toEqual({ error: "too_big" })
    expect(pulls()).toBe(0)
    expect(touched()).toBe(0)
  })

  it("a body that declares no length is cut off at the cap", async () => {
    const { store, touched } = untouchable()
    const d = deps(store)
    const chunk = new Uint8Array(MAX_BODY_BYTES / 2)
    const { response, pulls } = streamed(
      d,
      Array.from({ length: 100 }, () => chunk),
      {}
    )
    expect((await response).status).toBe(413)
    // Two chunks make exactly the cap, the third passes it: it stops there.
    expect(pulls()).toBe(3)
    expect(touched()).toBe(0)
  })

  it("a body of exactly the cap is read, and one byte more is not", async () => {
    const d = deps()
    const shell = JSON.stringify({ schema: "some-ui.job-digest/1", f: "" })
    const at = (extra: number): string =>
      JSON.stringify({
        schema: "some-ui.job-digest/1",
        f: "x".repeat(MAX_BODY_BYTES - shell.length + extra),
      })
    // ASCII, so a character is a byte.
    expect(at(0)).toHaveLength(MAX_BODY_BYTES)
    expect((await put(d, "brief", DIGEST_NAME, { body: at(0) })).status).toBe(
      201
    )
    const over = await put(d, "brief", "digest-2026-10-22.json", {
      body: at(1),
    })
    expect(over.status).toBe(413)
  })
})

describe("keeping a file", () => {
  it("the same bytes twice answer unchanged", async () => {
    const d = deps()
    const first = await put(d, "brief", DIGEST_NAME, { body: DIGEST })
    expect(first.status).toBe(201)
    const added = await json(first)
    expect(added).toEqual({ change: "added", seq: 1 })

    const again = await put(d, "brief", DIGEST_NAME, { body: DIGEST })
    expect(again.status).toBe(200)
    expect(await json(again)).toEqual({ change: "unchanged", seq: 1 })
  })

  it("different bytes under a held name answer conflict", async () => {
    const d = deps()
    await put(d, "brief", DIGEST_NAME, { body: DIGEST })
    const other = JSON.stringify({ schema: "some-ui.job-digest/1", picks: [1] })
    const conflict = await put(d, "brief", DIGEST_NAME, { body: other })
    expect(conflict.status).toBe(409)
    expect(await json(conflict)).toEqual({ error: "conflict" })
  })

  it("an item reads back as the exact bytes sent, with its hash as the ETag", async () => {
    const d = deps()
    const body = `{ "schema" : "some-ui.job-digest/1",\n  "picks": [ ] }\n`
    await put(d, "brief", DIGEST_NAME, { body })
    const response = await send(d, "GET", `/v1/brief/items/${DIGEST_NAME}`)
    expect(response.status).toBe(200)
    expect(await response.text()).toBe(body)
    expect(response.headers.get("content-type")).toBe("application/json")
    const sha256 = createHash("sha256").update(body).digest("hex")
    expect(response.headers.get("etag")).toBe(`"${sha256}"`)
    expect(response.headers.get("cache-control")).toBe("no-store")
  })

  it("an item that is not there is not found", async () => {
    const d = deps()
    for (const name of [DIGEST_NAME, "not-a-digest.json"]) {
      const response = await send(d, "GET", `/v1/brief/items/${name}`)
      expect(response.status).toBe(404)
      expect(await json(response)).toEqual({ error: "not_found" })
    }
  })
})

describe("listing", () => {
  const days = ["17", "18", "19", "20", "21"]

  async function filled(): Promise<Deps> {
    const d = deps()
    for (const day of days) {
      await put(d, "brief", `digest-2026-10-${day}.json`, { body: DIGEST })
    }
    // Another folder's items must never appear in brief's listing.
    await put(d, "decisions", DECISIONS_NAME, { token: HOME, body: DECISIONS })
    return d
  }

  type Entry = { readonly seq: number; readonly name: string }

  function isListing(value: unknown): value is { items: Array<Entry> } {
    return (
      typeof value === "object" &&
      value !== null &&
      "items" in value &&
      Array.isArray(value.items) &&
      value.items.every(
        (item: unknown) =>
          typeof item === "object" &&
          item !== null &&
          "seq" in item &&
          typeof item.seq === "number" &&
          "name" in item &&
          typeof item.name === "string"
      )
    )
  }

  async function page(d: Deps, query: string): Promise<ReadonlyArray<Entry>> {
    const response = await send(d, "GET", `/v1/brief/items${query}`)
    expect(response.status).toBe(200)
    const body = await json(response)
    if (!isListing(body)) throw new Error("not a listing")
    return body.items
  }

  function lastSeq(entries: ReadonlyArray<Entry>): number {
    const last = entries.at(-1)
    if (last === undefined) throw new Error("an empty page has no last item")
    return last.seq
  }

  it("a listing forwards after and limit, within its own folder", async () => {
    const d = await filled()
    const first = await page(d, "?limit=2")
    expect(first.map((i) => i.name)).toEqual([
      "digest-2026-10-17.json",
      "digest-2026-10-18.json",
    ])
    const second = await page(d, `?after=${lastSeq(first)}&limit=2`)
    expect(second.map((i) => i.name)).toEqual([
      "digest-2026-10-19.json",
      "digest-2026-10-20.json",
    ])
    expect((await page(d, "")).length).toBe(5)
  })

  it("a listing carries metadata only", async () => {
    const d = await filled()
    const response = await send(d, "GET", "/v1/brief/items?limit=1")
    const sha256 = createHash("sha256").update(DIGEST).digest("hex")
    expect(await json(response)).toEqual({
      items: [
        {
          seq: 1,
          name: "digest-2026-10-17.json",
          size: DIGEST.length,
          sha256,
          contentType: "application/json",
          putAt: NOW.toISOString(),
          liveSince: NOW.toISOString(),
        },
      ],
    })
  })

  it("a limit or cursor that is not a whole number in range is refused", async () => {
    const d = await filled()
    for (const query of [
      "?limit=0",
      `?limit=${LIST_LIMIT_MAX + 1}`,
      "?limit=-1",
      "?limit=two",
      "?limit=",
      "?after=-1",
      "?after=1.5",
      "?after=x",
    ]) {
      const response = await send(d, "GET", `/v1/brief/items${query}`)
      expect([query, response.status]).toEqual([query, 422])
    }
  })
})

describe("routes", () => {
  it("anything else is not found, and a wrong method is not allowed", async () => {
    const d = deps()
    for (const path of [
      "/",
      "/v1",
      "/v1/brief",
      "/v1/brief/items/",
      "/v2/brief/items",
      "/v1/voice/items",
      "/v1/brief/other",
      `/v1/brief/items/${DIGEST_NAME}/extra`,
      `/v1/brief/archived/${DIGEST_NAME}`,
      "/v1/brief/wanted/",
      "/v1/voice/wanted",
    ]) {
      const response = await send(d, "GET", path)
      expect([path, response.status]).toEqual([path, 404])
    }

    const onListing = await send(d, "PUT", "/v1/brief/items", { body: DIGEST })
    expect(onListing.status).toBe(405)
    expect(onListing.headers.get("allow")).toBe("GET")
    for (const method of ["POST", "PATCH", "HEAD", "OPTIONS"]) {
      const response = await send(d, method, `/v1/brief/items/${DIGEST_NAME}`)
      expect([method, response.status]).toEqual([method, 405])
      expect(response.headers.get("allow")).toBe("GET, PUT, DELETE")
    }
    for (const [method, path, allow] of [
      ["PUT", "/v1/brief/archived", "GET"],
      ["PUT", "/v1/brief/wanted", "GET"],
      ["GET", `/v1/brief/wanted/${DIGEST_NAME}`, "PUT"],
      ["DELETE", `/v1/brief/wanted/${DIGEST_NAME}`, "PUT"],
    ] as const) {
      const response = await send(d, method, path)
      expect([method, path, response.status]).toEqual([method, path, 405])
      expect(response.headers.get("allow")).toBe(allow)
    }
  })
})

describe("the bell (MBP1: MB2, MB6)", () => {
  const UPGRADE = { upgrade: "websocket" }
  const SCENE = JSON.stringify({
    schema: "some-ui.routine-scene/1",
    answers: "2026-10-13_morning-drama_session-",
    title: "t",
    decks: [],
  })

  it("only home listens, and a token is checked before anything else", async () => {
    const { store, touched } = untouchable()
    const d = deps(store)
    expect(
      (await send(d, "GET", "/v1/bell", { token: null, headers: UPGRADE }))
        .status
    ).toBe(401)
    expect(
      (await send(d, "GET", "/v1/bell", { token: "wrong", headers: UPGRADE }))
        .status
    ).toBe(401)
    for (const token of [ROUTINE, ARCHIVE]) {
      const response = await send(d, "GET", "/v1/bell", {
        token,
        headers: UPGRADE,
      })
      expect([token, response.status]).toEqual([token, 403])
    }
    const home = await send(d, "GET", "/v1/bell", {
      token: HOME,
      headers: UPGRADE,
    })
    expect(home.status).toBe(200)
    expect(await home.text()).toBe("listening")
    // Listening reads nothing from the store: no D1 quota for a connection.
    expect(touched()).toBe(0)
  })

  it("is a WebSocket, on GET only", async () => {
    const d = deps(untouchable().store)
    const plain = await send(d, "GET", "/v1/bell", { token: HOME })
    expect(plain.status).toBe(426)
    expect(plain.headers.get("upgrade")).toBe("websocket")
    for (const method of ["PUT", "POST", "DELETE"]) {
      const response = await send(d, method, "/v1/bell", {
        token: HOME,
        headers: UPGRADE,
      })
      expect([method, response.status]).toEqual([method, 405])
      expect(response.headers.get("allow")).toBe("GET")
    }
    // The bell is the exact path only.
    const near = await send(d, "GET", "/v1/bell/", {
      token: HOME,
      headers: UPGRADE,
    })
    expect(near.status).toBe(404)
  })

  it("a bell that fails to answer is a 503, reported", async () => {
    const reported: Array<unknown> = []
    const d: Deps = {
      ...deps(untouchable().store, reported),
      bell: {
        listen: () => Promise.reject(new Error("no bell")),
        ring: (): void => undefined,
      },
    }
    const response = await send(d, "GET", "/v1/bell", {
      token: HOME,
      headers: UPGRADE,
    })
    expect(response.status).toBe(503)
    expect(reported).toHaveLength(1)
  })

  it("rings with the folder when a file is added to a folder home reads", async () => {
    const rings: Array<Folder> = []
    const d = deps(memoryStore(), [], rings)
    expect((await put(d, "brief", DIGEST_NAME, { body: DIGEST })).status).toBe(
      201
    )
    expect(rings).toEqual(["brief"])
    // The same bytes again change nothing, so nothing rings.
    expect((await put(d, "brief", DIGEST_NAME, { body: DIGEST })).status).toBe(
      200
    )
    // Other bytes are refused, and nothing rings.
    const other = JSON.stringify({ schema: "some-ui.job-digest/1", picks: [1] })
    expect((await put(d, "brief", DIGEST_NAME, { body: other })).status).toBe(
      409
    )
    expect(
      (
        await put(d, "scene", "scene-2026-10-13_morning-drama_session-.json", {
          body: SCENE,
        })
      ).status
    ).toBe(201)
    expect(rings).toEqual(["brief", "scene"])
  })

  it("does not ring for a folder home does not read, or a put refused", async () => {
    const rings: Array<Folder> = []
    const d = deps(memoryStore(), [], rings)
    expect(
      (
        await put(d, "decisions", DECISIONS_NAME, {
          body: DECISIONS,
          token: HOME,
        })
      ).status
    ).toBe(201)
    expect(
      (await put(d, "scout", SCOUTS_NAME, { body: SCOUTS, token: HOME })).status
    ).toBe(201)
    expect((await put(d, "brief", "nope.json", { body: DIGEST })).status).toBe(
      422
    )
    expect(
      (await put(d, "brief", DIGEST_NAME, { body: DIGEST, token: HOME })).status
    ).toBe(403)
    expect(rings).toEqual([])
  })

  it("rings with the folder when the routine asks for an archived file, once", async () => {
    const rings: Array<Folder> = []
    let now = NOW
    const d: Deps = { ...deps(memoryStore(), [], rings), now: () => now }
    await put(d, "brief", DIGEST_NAME, { body: DIGEST })
    now = new Date(NOW.getTime() + ARCHIVE_MIN_AGE_DAYS * 86_400_000)
    const sha = createHash("sha256").update(DIGEST).digest("hex")
    expect(
      (
        await send(d, "DELETE", `/v1/brief/items/${DIGEST_NAME}`, {
          token: ARCHIVE,
          headers: { "if-match": `"${sha}"` },
        })
      ).status
    ).toBe(200)
    expect(rings).toEqual(["brief"])
    const ask = (): Promise<Response> =>
      send(d, "PUT", `/v1/brief/wanted/${DIGEST_NAME}`)
    expect((await ask()).status).toBe(202)
    expect(rings).toEqual(["brief", "brief"])
    expect((await ask()).status).toBe(200)
    // Home puts it back with the archive token: home's own act, so no ring.
    expect(
      (await put(d, "brief", DIGEST_NAME, { body: DIGEST, token: ARCHIVE }))
        .status
    ).toBe(201)
    expect(rings).toEqual(["brief", "brief"])
  })

  it("a ring that fails is reported and never changes the answer", async () => {
    const reported: Array<unknown> = []
    const d: Deps = {
      ...deps(memoryStore(), reported),
      bell: {
        listen: () => Promise.reject(new Error("unused")),
        ring: (): void => {
          throw new Error("no bell")
        },
      },
    }
    const response = await put(d, "brief", DIGEST_NAME, { body: DIGEST })
    expect(response.status).toBe(201)
    expect(await json(response)).toEqual({ change: "added", seq: 1 })
    expect(reported).toHaveLength(1)
  })

  it("rings for exactly what home reads: paulgsc/server's pass::READS, which lives in the other repo", () => {
    // `picked` is ahead of pass::READS until home's half of CONVEYOR3 adds it
    // there (paulgsc/some-ui#2875), and `outcome` until home's half of
    // JOBMAIL does (#3789); until then such a ring runs a plain pass.
    expect(RINGS).toEqual([
      "brief",
      "scene",
      "drama",
      "run",
      "leetype",
      "picked",
      "outcome",
    ])
  })

  it("a ring names its folder and nothing else (MB6)", () => {
    expect(ringMessage("run")).toBe('{"ring":"run"}')
  })
})

describe("archiving", () => {
  const DAY = 86_400_000
  const DIGEST_SHA = createHash("sha256").update(DIGEST).digest("hex")
  /** When `at(ARCHIVE_MIN_AGE_DAYS)` sets the clock. */
  const OLD_ENOUGH = new Date(
    NOW.getTime() + ARCHIVE_MIN_AGE_DAYS * DAY
  ).toISOString()

  /** A mailbox holding today's digest, and a clock the test moves. */
  async function held(): Promise<{ d: Deps; at: (days: number) => void }> {
    let now = NOW
    const d: Deps = { ...deps(), now: () => now }
    expect((await put(d, "brief", DIGEST_NAME, { body: DIGEST })).status).toBe(
      201
    )
    return {
      d,
      at: (days): void => {
        now = new Date(NOW.getTime() + days * DAY)
      },
    }
  }

  function archive(
    d: Deps,
    { token = ARCHIVE, sha = DIGEST_SHA, name = DIGEST_NAME } = {}
  ): Promise<Response> {
    return send(d, "DELETE", `/v1/brief/items/${name}`, {
      token,
      headers: { "if-match": `"${sha}"` },
    })
  }

  it("the archive role reads every folder, archives and puts back, and puts nothing new", async () => {
    const { d, at } = await held()
    for (const folder of [
      "brief",
      "decisions",
      "scout",
      "scene",
      "drama",
      "run",
      "opened",
      "leetype",
      "leetype-log",
      "transcript",
      "reflection",
      "prompt",
      "feedback",
      "pickup",
      "picked",
      "outcome",
    ]) {
      expect(
        (await send(d, "GET", `/v1/${folder}/items`, { token: ARCHIVE })).status
      ).toBe(200)
      expect(
        (await send(d, "GET", `/v1/${folder}/wanted`, { token: ARCHIVE }))
          .status
      ).toBe(200)
    }
    // Home's index is read too; that nothing archives it is "home's indexes".
    expect(
      (await send(d, "GET", "/v1/index/items", { token: ARCHIVE })).status
    ).toBe(200)
    // A put of a name never archived adds nothing.
    expect(
      (
        await put(d, "brief", "digest-2026-10-22.json", {
          token: ARCHIVE,
          body: DIGEST,
        })
      ).status
    ).toBe(404)
    expect(
      (
        await send(d, "PUT", `/v1/brief/wanted/${DIGEST_NAME}`, {
          token: ARCHIVE,
        })
      ).status
    ).toBe(403)

    at(ARCHIVE_MIN_AGE_DAYS)
    for (const token of [ROUTINE, HOME]) {
      expect((await archive(d, { token })).status).toBe(403)
    }
    expect((await archive(d)).status).toBe(200)
  })

  it("only the routine lists what is archived and asks for it back", async () => {
    const { d } = await held()
    for (const token of [HOME, ARCHIVE]) {
      expect(
        (await send(d, "GET", "/v1/brief/archived", { token })).status
      ).toBe(403)
    }
    expect(
      (await send(d, "PUT", `/v1/brief/wanted/${DIGEST_NAME}`, { token: HOME }))
        .status
    ).toBe(403)
    for (const token of [ROUTINE, HOME]) {
      expect((await send(d, "GET", "/v1/brief/wanted", { token })).status).toBe(
        403
      )
    }
  })

  it("an archive names the bytes it drops, and waits until the item is old enough", async () => {
    const { d, at } = await held()
    const noTag = await send(d, "DELETE", `/v1/brief/items/${DIGEST_NAME}`, {
      token: ARCHIVE,
    })
    expect(noTag.status).toBe(428)
    for (const tag of [
      DIGEST_SHA,
      `"${DIGEST_SHA.toUpperCase()}"`,
      '"abc"',
      "*",
    ]) {
      const response = await send(
        d,
        "DELETE",
        `/v1/brief/items/${DIGEST_NAME}`,
        { token: ARCHIVE, headers: { "if-match": tag } }
      )
      expect([tag, response.status]).toEqual([tag, 428])
    }
    expect((await archive(d, { sha: "0".repeat(64) })).status).toBe(412)
    expect((await archive(d, { name: "digest-2026-10-22.json" })).status).toBe(
      404
    )
    expect((await archive(d, { name: "voice-1.m4a" })).status).toBe(404)

    at(ARCHIVE_MIN_AGE_DAYS - 1)
    expect((await archive(d)).status).toBe(422)
    at(ARCHIVE_MIN_AGE_DAYS)
    const done = await archive(d)
    expect([done.status, await json(done)]).toEqual([
      200,
      { change: "archived" },
    ])
    const again = await archive(d)
    expect([again.status, await json(again)]).toEqual([
      200,
      { change: "unchanged" },
    ])
  })

  it("an archived item reads as gone, is listed as archived, and its name stays held", async () => {
    const { d, at } = await held()
    at(ARCHIVE_MIN_AGE_DAYS)
    await archive(d)
    const archivedAt = OLD_ENOUGH

    const gone = await send(d, "GET", `/v1/brief/items/${DIGEST_NAME}`)
    expect([gone.status, await json(gone)]).toEqual([
      410,
      { error: "archived", archivedAt },
    ])
    expect(await json(await send(d, "GET", "/v1/brief/items"))).toEqual({
      items: [],
    })
    expect(await json(await send(d, "GET", "/v1/brief/archived"))).toEqual({
      items: [
        {
          seq: 1,
          name: DIGEST_NAME,
          size: DIGEST.length,
          sha256: DIGEST_SHA,
          contentType: "application/json",
          putAt: NOW.toISOString(),
          archivedAt,
        },
      ],
    })
    expect((await put(d, "brief", DIGEST_NAME, { body: DIGEST })).status).toBe(
      200
    )
    const other = JSON.stringify({ schema: "some-ui.job-digest/1", picks: [1] })
    expect((await put(d, "brief", DIGEST_NAME, { body: other })).status).toBe(
      409
    )
  })

  it("an ask is answered by home putting the same bytes back", async () => {
    const { d, at } = await held()
    const ask = (): Promise<Response> =>
      send(d, "PUT", `/v1/brief/wanted/${DIGEST_NAME}`)
    const answered = async (response: Response): Promise<unknown> => [
      response.status,
      await json(response),
    ]

    expect(await answered(await ask())).toEqual([200, { change: "live" }])
    expect(
      (await send(d, "PUT", "/v1/brief/wanted/digest-2026-10-22.json")).status
    ).toBe(404)
    expect((await send(d, "PUT", "/v1/brief/wanted/voice.m4a")).status).toBe(
      404
    )
    at(ARCHIVE_MIN_AGE_DAYS)
    await archive(d)
    expect(await answered(await ask())).toEqual([202, { change: "asked" }])
    expect(await answered(await ask())).toEqual([200, { change: "unchanged" }])
    const askedAt = OLD_ENOUGH
    expect(
      await json(await send(d, "GET", "/v1/brief/wanted", { token: ARCHIVE }))
    ).toEqual({ items: [{ name: DIGEST_NAME, askedAt }] })

    // Other bytes, or a body no put would take, never go back.
    const other = JSON.stringify({ schema: "some-ui.job-digest/1", picks: [1] })
    expect(
      (await put(d, "brief", DIGEST_NAME, { token: ARCHIVE, body: other }))
        .status
    ).toBe(409)
    expect(
      (await put(d, "brief", DIGEST_NAME, { token: ARCHIVE, body: SCOUTS }))
        .status
    ).toBe(422)

    at(ARCHIVE_MIN_AGE_DAYS + 1)
    const back = await put(d, "brief", DIGEST_NAME, {
      token: ARCHIVE,
      body: DIGEST,
    })
    expect(await answered(back)).toEqual([201, { change: "restored", seq: 2 }])
    expect(
      await json(await send(d, "GET", "/v1/brief/wanted", { token: ARCHIVE }))
    ).toEqual({ items: [] })
    const read = await send(d, "GET", `/v1/brief/items/${DIGEST_NAME}`)
    expect([read.status, await read.text()]).toEqual([200, DIGEST])
    const again = await put(d, "brief", DIGEST_NAME, {
      token: ARCHIVE,
      body: DIGEST,
    })
    expect(await answered(again)).toEqual([
      200,
      { change: "unchanged", seq: 2 },
    ])

    // Counted from its return, so it does not go straight home again.
    at(ARCHIVE_MIN_AGE_DAYS * 2)
    expect((await archive(d)).status).toBe(422)
  })
})

describe("a file that leaves once it is read (C3223)", () => {
  const SHA = (body: string): string =>
    createHash("sha256").update(body).digest("hex")
  const said = (ref: string, about?: "this" | "app"): string =>
    JSON.stringify({
      schema: "some-ui.voice-transcript/1",
      note: "n1",
      of: "soundbite",
      ref,
      at: "2026-10-21T14:40:00.000Z",
      text: "Made-up words.",
      language: "en",
      model: "ggml-small-q5_1.bin",
      heardAt: "2026-10-21T14:41:00.000Z",
      ...(about === undefined ? {} : { about }),
    })
  const NAME = "spoken-n1-1.json"
  const open = async (
    body: string
  ): Promise<{ d: Deps; rings: Array<Folder> }> => {
    const rings: Array<Folder> = []
    const d = deps(memoryStore(), [], rings)
    expect((await put(d, "spoken", NAME, { token: HOME, body })).status).toBe(
      201
    )
    return { d, rings }
  }
  const sign = (
    d: Deps,
    by: string,
    { seq = "1", token = ROUTINE, name = NAME, folder = "spoken" } = {}
  ): Promise<Response> =>
    send(d, "PUT", `/v1/${folder}/read/${name}?by=${by}&seq=${seq}`, { token })
  const archive = (d: Deps, body: string): Promise<Response> =>
    send(d, "DELETE", `/v1/spoken/items/${NAME}`, {
      token: ARCHIVE,
      headers: { "if-match": `"${SHA(body)}"` },
    })
  const listed = async (d: Deps): Promise<unknown> =>
    json(await send(d, "GET", "/v1/spoken/items"))

  it.each([
    ["jobs:company:a1", undefined, ["jobs"]],
    ["jobs:company:a1", "this", ["jobs", "reflections"]],
    ["jobs:company:a1", "app", ["jobs", "reflections"]],
    ["practice", undefined, ["reflections"]],
    ["studio", "this", ["reflections"]],
    ["self:history", "app", ["reflections"]],
  ] as const)(
    "one begun in %s and said to be about %s goes home once %s read it, and not before",
    async (ref, about, readers) => {
      const body = said(ref, about)
      const { d, rings } = await open(body)
      for (const by of ["jobs", "reflections"] as const) {
        if (readers.some((reader) => reader === by)) continue
        const other = await sign(d, by)
        expect([other.status, await json(other)]).toEqual([
          403,
          { error: "it is not for this run" },
        ])
      }
      for (const by of readers) {
        // Somebody it is for hasn't read it, so the archive token can't.
        expect((await archive(d, body)).status).toBe(422)
        expect(rings).toEqual([])
        expect((await sign(d, by)).status).toBe(201)
        expect((await sign(d, by)).status).toBe(200)
      }
      expect(rings).toEqual(["spoken"])
      expect(await listed(d)).toMatchObject({
        items: [{ name: NAME, readBy: readers, readAt: NOW.toISOString() }],
      })
      expect((await archive(d, body)).status).toBe(200)
      expect(await listed(d)).toEqual({ items: [] })
      expect((await sign(d, readers[0])).status).toBe(410)
    }
  )

  it("what I took back goes no sooner than the words it takes back", async () => {
    const { d } = await open(said("self:history", "app"))
    const back = JSON.stringify({
      schema: "some-ui.voice-transcript/1",
      note: "n1",
      of: "soundbite",
      ref: "self:history",
      about: "this",
      at: "2026-10-21T14:40:00.000Z",
      text: "",
      language: null,
      model: "ggml-small-q5_1.bin",
      heardAt: "2026-10-21T14:41:00.000Z",
      words: [],
      verdict: null,
    })
    const name = "spoken-n1-10.json"
    expect(
      (await put(d, "spoken", name, { token: HOME, body: back })).status
    ).toBe(201)
    const early = await sign(d, "reflections", { name, seq: "2" })
    expect([early.status, await json(early)]).toEqual([
      409,
      { error: "an earlier one of it is not read yet" },
    ])
    expect((await sign(d, "reflections")).status).toBe(201)
    expect((await sign(d, "reflections", { name, seq: "2" })).status).toBe(201)
  })

  it("an earlier one holds back only its own note, and only the run it is for", async () => {
    const { d } = await open(said("jobs"))
    const again = said("jobs", "app")
    const other = again.replace('"n1"', '"n1-2"')
    for (const [name, body] of [
      ["spoken-n1-2.json", again],
      ["spoken-n1-2-3.json", other],
    ] as const)
      expect((await put(d, "spoken", name, { token: HOME, body })).status).toBe(
        201
      )
    const by = async (
      run: string,
      name: string,
      seq: string
    ): Promise<number> => (await sign(d, run, { name, seq })).status
    // The first was the Jobs run's alone.
    expect(await by("reflections", "spoken-n1-2.json", "2")).toBe(201)
    expect(await by("jobs", "spoken-n1-2.json", "2")).toBe(409)
    expect(await by("jobs", "spoken-n1-2-3.json", "3")).toBe(201)
    expect(await by("jobs", NAME, "1")).toBe(201)
    expect(await by("jobs", "spoken-n1-2.json", "2")).toBe(201)
  })

  it("finds an earlier one by its number, past a page of others", async () => {
    const { d } = await open(said("jobs"))
    const puts = async (note: string, n: number): Promise<void> => {
      const body = said("jobs").replace('"n1"', JSON.stringify(note))
      const name = `spoken-${note}-${String(n)}.json`
      expect((await put(d, "spoken", name, { token: HOME, body })).status).toBe(
        201
      )
    }
    for (let i = 0; i < LIST_LIMIT_MAX; i += 1) await puts(`o${String(i)}`, 1)
    await puts("late", 9)
    await puts("late", 10)
    const late = async (n: number): Promise<number> =>
      (
        await sign(d, "jobs", {
          name: `spoken-late-${String(n)}.json`,
          seq: String(LIST_LIMIT_MAX + n - 7),
        })
      ).status
    expect(await late(10)).toBe(409)
    expect(await late(9)).toBe(201)
    expect(await late(10)).toBe(201)
  })

  it("is for the runs job-desk's own table says, so what the mailbox waits for is what the runs sign", () => {
    const cases: unknown = JSON.parse(
      readFileSync(
        fileURLToPath(
          new URL(
            "../../../../packages/job-desk/src/sample.spoken.json",
            import.meta.url
          ).href
        ),
        "utf8"
      )
    )
    const stay = stayOf("spoken")
    if (!Array.isArray(cases) || stay.leaves !== "once-read")
      throw new Error("no table to hold the mailbox to")
    expect(cases).toHaveLength(8)
    for (const one of cases) {
      if (!isRecord(one)) throw new Error("a case is an object")
      expect([one, stay.readers(one)]).toEqual([one, one.for])
    }
  })

  it("one nobody read goes at the age every file does", async () => {
    const body = said("jobs")
    const { d } = await open(body)
    const later: Deps = {
      ...d,
      now: () => new Date(NOW.getTime() + ARCHIVE_MIN_AGE_DAYS * 86_400_000),
    }
    expect((await archive(d, body)).status).toBe(422)
    expect((await archive(later, body)).status).toBe(200)
  })

  it("one asked back stays until it is read again, whatever was read before", async () => {
    const body = said("jobs")
    const { d, rings } = await open(body)
    await sign(d, "jobs")
    await archive(d, body)
    expect((await send(d, "PUT", `/v1/spoken/wanted/${NAME}`)).status).toBe(202)
    expect(rings).toEqual(["spoken", "spoken"])
    expect(
      (await put(d, "spoken", NAME, { token: ARCHIVE, body })).status
    ).toBe(201)
    expect(await listed(d)).toMatchObject({
      items: [{ seq: 2, readBy: [], readAt: null }],
    })
    const stale = await sign(d, "jobs")
    expect([stale.status, await json(stale)]).toEqual([
      412,
      { error: "the live copy is another one" },
    ])
    expect((await archive(d, body)).status).toBe(422)
    expect((await sign(d, "jobs", { seq: "2" })).status).toBe(201)
    expect((await archive(d, body)).status).toBe(200)
  })

  it("only the routine signs, by a run's name and a copy's number, in a folder whose files leave once read", async () => {
    const { d } = await open(said("jobs"))
    await put(d, "brief", DIGEST_NAME, { body: DIGEST })
    for (const token of [HOME, ARCHIVE])
      expect((await sign(d, "jobs", { token })).status).toBe(403)
    for (const by of ["", "home", "Jobs", "jobs,reflections"])
      expect((await sign(d, by)).status).toBe(422)
    for (const seq of ["", "0", "-1", "1.0", "1e0", "99999999999999999999"])
      expect((await sign(d, "jobs", { seq })).status).toBe(422)
    expect((await sign(d, "jobs", { name: "spoken-n2-1.json" })).status).toBe(
      404
    )
    expect((await sign(d, "jobs", { name: "x.json" })).status).toBe(404)
    expect(
      (await sign(d, "jobs", { folder: "brief", name: DIGEST_NAME })).status
    ).toBe(403)
    expect((await send(d, "GET", "/v1/spoken/read")).status).toBe(404)
    expect((await send(d, "GET", `/v1/spoken/read/${NAME}`)).status).toBe(405)
    expect(await listed(d)).toMatchObject({ items: [{ readBy: [] }] })
  })

  it("a listing says who read a file only where that lets one leave", async () => {
    const d = deps()
    await put(d, "brief", DIGEST_NAME, { body: DIGEST })
    const listing = JSON.stringify(
      await json(await send(d, "GET", "/v1/brief/items"))
    )
    expect(listing).toContain(DIGEST_NAME)
    expect(listing).not.toContain("read")
  })
})

describe("when storage fails", () => {
  it("answers 503 as JSON, tells the logger, and shows nothing of the failure", async () => {
    const reported: Array<unknown> = []
    const error = new Error(
      "D1_ERROR: daily limit reached for test-secret-detail"
    )
    const d = deps(failing(error), reported)
    const response = await send(d, "GET", "/v1/brief/items")
    expect(response.status).toBe(503)
    const text = await response.text()
    expect(JSON.parse(text)).toEqual({ error: "unavailable" })
    expect(text).not.toContain("test-secret-detail")
    expect(reported).toEqual([error])

    const written = await put(d, "brief", DIGEST_NAME, { body: DIGEST })
    expect(written.status).toBe(503)
    expect(reported).toHaveLength(2)
  })
})

describe("the backfill's last day", () => {
  it("is the day job-desk's index check holds too, which neither file can import", () => {
    const bound = (path: string): string | undefined =>
      /const DRIVE_ONLY_ENDED = "(\d{4}-\d{2}-\d{2})"/.exec(
        readFileSync(fileURLToPath(new URL(path, import.meta.url).href), "utf8")
      )?.[1]
    const worker = bound("../folders.ts")
    expect(worker).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(bound("../../../../packages/job-desk/src/home-index.ts")).toBe(
      worker
    )
  })
})

const COMMIT = "a6e171f0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6"
const SHA = `${"0".repeat(63)}1`
const SNIP = {
  id: "apk:@studio/takes:android:2.4.0:0123456789ab",
  surface: "apk",
  build: "release",
  route: "@studio/takes",
  path: "@studio/takes",
  viewport: "android",
  width: 1080,
  height: 1920,
  scale: 1,
  regions: [],
  appVersion: "2.4.0",
  module: "Studio",
  shows: "Takes",
  description: "Studio: Takes, on the Android app, with sample data.",
  image: {
    name: "apk/android/release-studio~takes-0123456789ab.png",
    kind: "png",
    bytes: 48213,
    sha256: SHA,
  },
}
const MANIFEST = {
  schema: "some-ui.snips/1",
  appVersion: "2.4.0",
  commit: COMMIT,
  run: "https://github.com/paulgsc/some-ui/actions/runs/44072396351",
  frozenAt: "2026-01-15T17:00:00.000Z",
  data: "sample",
  snips: [SNIP],
  unreached: [{ surface: "web", route: "/auth", why: "it sends a visitor on" }],
}

describe("a capture's snip list (SNIPS2, #3116)", () => {
  const RUN = "44072396351"
  const NAME = `snips-${COMMIT}-${RUN}.json`
  const LIST = JSON.stringify(MANIFEST)
  const asHome = (
    d: Deps,
    name: string = NAME,
    body: string = LIST
  ): Promise<Response> => put(d, "snips", name, { token: HOME, body })

  it("home puts a commit's list once, a bundle fetched again adds nothing, and the routine reads it", async () => {
    const rings: Array<Folder> = []
    const d = deps(memoryStore(), [], rings)
    expect((await asHome(d)).status).toBe(201)
    expect((await asHome(d)).status).toBe(200)
    expect(
      (await asHome(d, NAME, JSON.stringify({ ...MANIFEST, snips: [] }))).status
    ).toBe(409)
    expect(rings).toEqual([])
    const path = `/v1/snips/items/${NAME}`
    const read = await send(d, "GET", path)
    expect(read.status).toBe(200)
    expect(await read.text()).toBe(LIST)
    expect((await send(d, "GET", path, { token: ARCHIVE })).status).toBe(200)
    expect((await send(d, "GET", path, { token: HOME })).status).toBe(403)
    expect((await put(d, "snips", NAME, { body: LIST })).status).toBe(403)
  })

  it("nothing archives a list or asks one back: a capture makes it again", async () => {
    let now = NOW
    const d: Deps = { ...deps(), now: () => now }
    expect((await asHome(d)).status).toBe(201)
    now = new Date(NOW.getTime() + ARCHIVE_MIN_AGE_DAYS * 10 * 86_400_000)
    const sha = createHash("sha256").update(LIST).digest("hex")
    for (const token of [ROUTINE, HOME, ARCHIVE]) {
      expect(
        (
          await send(d, "DELETE", `/v1/snips/items/${NAME}`, {
            token,
            headers: { "if-match": `"${sha}"` },
          })
        ).status
      ).toBe(403)
      expect(
        (await send(d, "GET", "/v1/snips/archived", { token })).status
      ).toBe(403)
      expect(
        (await send(d, "PUT", `/v1/snips/wanted/${NAME}`, { token })).status
      ).toBe(403)
    }
  })

  it("is named for its commit and run, so a second capture of a commit has its own list", async () => {
    const d = deps()
    for (const name of [
      `snips-${COMMIT}.json`,
      `snips-${COMMIT.slice(0, 12)}-${RUN}.json`,
      `snips-${COMMIT.toUpperCase()}-${RUN}.json`,
      `snips-${COMMIT}-${RUN}.png`,
      `snips-${COMMIT}-0${RUN}.json`,
    ]) {
      expect((await asHome(d, name)).status).toBe(422)
    }
    for (const name of [
      `snips-${"b".repeat(40)}-${RUN}.json`,
      `snips-${COMMIT}-1.json`,
    ]) {
      const answer = await asHome(d, name)
      expect(answer.status).toBe(422)
      expect(await json(answer)).toEqual({
        error: "the name must carry the commit and the run",
      })
    }
    const again = JSON.stringify({
      ...MANIFEST,
      run: "https://github.com/paulgsc/some-ui/actions/runs/44072399999",
    })
    expect((await asHome(d)).status).toBe(201)
    expect(
      (await asHome(d, `snips-${COMMIT}-44072399999.json`, again)).status
    ).toBe(201)
    for (const run of ["https://example.com/runs/1", "44072396351", 7]) {
      const answer = await asHome(d, NAME, JSON.stringify({ ...MANIFEST, run }))
      expect(await json(answer)).toEqual({
        error: "run must be the capture's run on GitHub",
      })
    }
  })

  it("takes a capture's manifest as the bundle writes it: pretty-printed, web parts boxed, a recording", async () => {
    const d = deps()
    const hash = "0123456789ab"
    const web = {
      ...SNIP,
      id: `web:/rust/$week:phone:2.4.0:${hash}`,
      surface: "web",
      route: "/rust/$week",
      path: "/rust/2026-w47?tab=cards",
      viewport: "phone",
      width: 824,
      height: 1830,
      scale: 2,
      regions: Array.from({ length: 12 }, (_, i) => ({
        ref: `card-${String(i)}`,
        box: { x: 16, y: 120 * i, width: 380, height: 112 },
      })),
      shows: "Rust Rounds: the week's cards",
      image: { ...SNIP.image, name: `web/phone/rust~$week-${hash}.png` },
      recording: {
        name: `web/phone/rust~$week-${hash}.webm`,
        kind: "webm",
        bytes: 913_201,
        sha256: SHA,
      },
    }
    const body = JSON.stringify({ ...MANIFEST, snips: [SNIP, web] }, null, 2)
    expect((await asHome(d, NAME, body)).status).toBe(201)
  })

  it("carries records, never a picture", async () => {
    const d = deps()
    const withSnip = (snip: Record<string, unknown>): unknown => ({
      ...MANIFEST,
      snips: [snip],
    })
    const shapes: Array<[unknown, string]> = [
      [{ ...MANIFEST, owner: "x" }, "owner is not part of a snip list"],
      [
        { ...MANIFEST, png: "x" },
        "a snip list carries no picture: a capture makes it again",
      ],
      [
        { ...MANIFEST, imageBytes: "x" },
        "a snip list carries no picture: a capture makes it again",
      ],
      [
        { ...MANIFEST, note: `data:image/png;base64,iVBORw0KGgo=` },
        "a snip list carries no picture: a capture makes it again",
      ],
      [
        withSnip({ ...SNIP, shows: "A".repeat(300) }),
        "a snip list carries no picture: a capture makes it again",
      ],
      [
        withSnip({ ...SNIP, pixels: "x" }),
        "a snip list carries no picture: a capture makes it again",
      ],
      [
        withSnip({ ...SNIP, mark: "keep" }),
        "mark is not part of a snip's record",
      ],
      [
        withSnip({ ...SNIP, image: { ...SNIP.image, data: "x" } }),
        "data is not part of a snip's file: only its name, kind, size and SHA-256",
      ],
      [
        withSnip({ ...SNIP, image: { ...SNIP.image, pixels: "x" } }),
        "a snip list carries no picture: a capture makes it again",
      ],
      [
        withSnip({ ...SNIP, image: { ...SNIP.image, kind: "mp4" } }),
        "image must be a png",
      ],
      [
        withSnip({ ...SNIP, image: { ...SNIP.image, kind: "jpeg" } }),
        "image must be a png",
      ],
      [
        withSnip({ ...SNIP, image: { ...SNIP.image, sha256: "ABC" } }),
        "image must carry its SHA-256, in lower-case hex",
      ],
      [
        withSnip({
          ...SNIP,
          recording: { ...SNIP.image, kind: "mp4", bytes: 0 },
        }),
        "recording must say its size in bytes",
      ],
      [{ ...MANIFEST, snips: [SNIP, SNIP] }, "each snip is listed once"],
      [
        { ...MANIFEST, data: "home" },
        "data must be sample: a capture shows sample data only",
      ],
      [{ ...MANIFEST, snips: {} }, "snips must be a list"],
      [
        { ...MANIFEST, commit: "main" },
        "commit must be the captured commit's 40 hex digits",
      ],
    ]
    for (const [body, why] of shapes) {
      const answer = await asHome(d, NAME, JSON.stringify(body))
      expect(answer.status).toBe(422)
      expect(await json(answer)).toEqual({ error: why })
    }
    const moved = withSnip({
      ...SNIP,
      recording: { ...SNIP.image, name: "x.mp4", kind: "mp4" },
    })
    expect((await asHome(d, NAME, JSON.stringify(moved))).status).toBe(201)
    const stillPicture = withSnip({
      ...SNIP,
      recording: { ...SNIP.image, name: "x.png", kind: "png" },
    })
    expect(
      await json(await asHome(d, NAME, JSON.stringify(stillPicture)))
    ).toEqual({ error: "recording must be an mp4 or webm" })
  })
})

describe("the deploy relay (#3677)", () => {
  const RELEASE = "7e6a39418502209d9a7f2ea16dc7cbc1ae8db998"
  const ASK = {
    schema: "some-ui.deploy-wanted/1",
    serial: 205,
    commit: RELEASE,
    askedAt: "2026-12-05T09:14:00.000Z",
    by: "coordinator",
  }
  const READY = {
    schema: "some-ui.deploy-applied/1",
    serial: 205,
    commit: RELEASE,
    at: "2026-12-05T09:31:12.000Z",
    outcome: "ready",
  }
  const ROLLED_BACK = {
    ...READY,
    outcome: "rolled-back",
    reason: "file-host did not become healthy in 120 s",
  }
  const asking = (
    d: Deps,
    body: unknown = ASK,
    name = "deploy-205.json"
  ): Promise<Response> => put(d, "deploy", name, { body: JSON.stringify(body) })
  const telling = (
    d: Deps,
    body: unknown = READY,
    name = "deployed-205.json"
  ): Promise<Response> =>
    put(d, "deployed", name, { token: HOME, body: JSON.stringify(body) })
  const refused = async (
    response: Promise<Response>,
    why: string
  ): Promise<void> => {
    const answer = await response
    expect([answer.status, await answer.text()]).toEqual([
      422,
      expect.stringContaining(why),
    ])
  }

  it("the routine asks, home reads the ask and says how it went, and the routine reads that", async () => {
    const rings: Array<Folder> = []
    const d = deps(memoryStore(), [], rings)
    expect((await asking(d)).status).toBe(201)
    const read = await send(d, "GET", "/v1/deploy/items/deploy-205.json", {
      token: HOME,
    })
    expect(await read.text()).toBe(JSON.stringify(ASK))

    expect((await telling(d, ROLLED_BACK)).status).toBe(201)
    expect((await telling(d, READY, "deployed-205-2.json")).status).toBe(201)
    // A lazy timer on home reads the asks: nothing rings for one (MB6).
    expect(rings).toEqual([])
    const told = await send(d, "GET", "/v1/deployed/items")
    expect(told.status).toBe(200)
    expect(await json(told)).toMatchObject({
      items: [{ name: "deployed-205.json" }, { name: "deployed-205-2.json" }],
    })
  })

  it("only the routine asks, only home tells, and home reads no record", async () => {
    const d = deps()
    expect(
      (
        await put(d, "deploy", "deploy-205.json", {
          token: HOME,
          body: JSON.stringify(ASK),
        })
      ).status
    ).toBe(403)
    expect(
      (
        await put(d, "deploy", "deploy-205.json", {
          token: ARCHIVE,
          body: JSON.stringify(ASK),
        })
      ).status
    ).toBe(403)
    expect(
      (
        await put(d, "deployed", "deployed-205.json", {
          body: JSON.stringify(READY),
        })
      ).status
    ).toBe(403)
    expect(
      (await send(d, "GET", "/v1/deployed/items", { token: HOME })).status
    ).toBe(403)
    expect(
      (
        await put(d, "deployed", "deployed-205.json", {
          token: ARCHIVE,
          body: JSON.stringify(READY),
        })
      ).status
    ).toBe(403)
    for (const folder of ["deploy", "deployed"]) {
      for (const token of [ROUTINE, ARCHIVE]) {
        expect(
          (await send(d, "GET", `/v1/${folder}/items`, { token })).status
        ).toBe(200)
      }
    }
  })

  it("nothing archives either or asks one back", async () => {
    const d = deps()
    expect((await telling(d, ROLLED_BACK)).status).toBe(201)
    expect((await asking(d)).status).toBe(201)
    const files = [
      ["deployed", "deployed-205.json", JSON.stringify(ROLLED_BACK)],
      ["deploy", "deploy-205.json", JSON.stringify(ASK)],
    ] as const
    for (const [folder, name, body] of files) {
      const sha = createHash("sha256").update(body).digest("hex")
      for (const token of [ROUTINE, HOME, ARCHIVE]) {
        expect(
          (
            await send(d, "DELETE", `/v1/${folder}/items/${name}`, {
              token,
              headers: { "if-match": `"${sha}"` },
            })
          ).status
        ).toBe(403)
        expect(
          (await send(d, "GET", `/v1/${folder}/archived`, { token })).status
        ).toBe(403)
        expect(
          (await send(d, "PUT", `/v1/${folder}/wanted/${name}`, { token }))
            .status
        ).toBe(403)
        expect(
          (await send(d, "GET", `/v1/${folder}/wanted`, { token })).status
        ).toBe(403)
      }
    }
  })

  it.each([
    [
      "an image",
      { ...ASK, image: "pgathondu/server@sha256:00" },
      "image is not part of a deploy ask",
    ],
    [
      "a command",
      { ...ASK, command: "make home-deploy" },
      "command is not part of a deploy ask",
    ],
    ["a serial of 0", { ...ASK, serial: 0 }, "serial must be"],
    ["a short commit", { ...ASK, commit: "7e6a394" }, "commit must be"],
    [
      "another serial than its name's",
      { ...ASK, serial: 206 },
      "the name must carry the serial",
    ],
    ["no time", { ...ASK, askedAt: "today" }, "askedAt must be"],
    ["no asker", { ...ASK, by: "" }, "by must name who asked"],
    [
      "an asker with a space",
      { ...ASK, by: "the coordinator" },
      "by must name who asked",
    ],
  ] as const)("refuses an ask with %s", async (_what, body, why) => {
    await refused(asking(deps(), body), why)
  })

  it.each([
    [
      "an image",
      { ...READY, image: "x" },
      "image is not part of a deploy record",
    ],
    [
      "an outcome home has no word for",
      { ...READY, outcome: "failed" },
      "outcome must be",
    ],
    [
      "a reason on a ready deploy",
      { ...READY, reason: "fine" },
      "a ready deploy carries no reason",
    ],
    [
      "no reason for a rollback",
      { ...ROLLED_BACK, reason: undefined },
      "reason must say why",
    ],
    [
      "a reason over two lines",
      { ...ROLLED_BACK, reason: "a\nb" },
      "reason must say why",
    ],
    [
      "a reason over a paragraph separator",
      { ...ROLLED_BACK, reason: "a\u2029b" },
      "reason must say why",
    ],
    [
      "a reason with space at its start",
      { ...ROLLED_BACK, reason: " went back" },
      "reason must say why",
    ],
    [
      "a reason of 501 characters",
      { ...ROLLED_BACK, reason: `${"no, ".repeat(125)}a` },
      "reason must say why",
    ],
    ["no time", { ...READY, at: 7 }, "at must be"],
    [
      "another serial than its name's",
      { ...READY, serial: 204 },
      "the name must carry the serial",
    ],
  ] as const)("refuses a record with %s", async (_what, body, why) => {
    await refused(telling(deps(), body), why)
  })

  it("takes a reason of 500 characters, a character outside the BMP counted once", async () => {
    const reason = `${"no, ".repeat(124)}ok 🛠`
    expect([...reason]).toHaveLength(500)
    expect((await telling(deps(), { ...ROLLED_BACK, reason })).status).toBe(201)
  })

  it("takes a stuck deploy only with its reason", async () => {
    const stuck = { ...ROLLED_BACK, outcome: "stuck" }
    expect((await telling(deps(), stuck)).status).toBe(201)
    await refused(
      telling(deps(), { ...stuck, reason: undefined }),
      "reason must say why"
    )
  })

  it("takes a refusal with its reason, and a later ask of the same release under its number", async () => {
    const d = deps()
    expect(
      (
        await telling(d, {
          ...READY,
          outcome: "refused",
          reason: "serial 205 is not main's current release (206)",
        })
      ).status
    ).toBe(201)
    expect((await asking(d, ASK, "deploy-205-2.json")).status).toBe(201)
    for (const name of [
      "deploy-205-1.json",
      "deploy-205-100.json",
      "deploy-0205.json",
      "deploy-205",
      "wanted.json",
    ]) {
      expect((await asking(d, ASK, name)).status).toBe(422)
    }
  })
})

/**
 * MB7: every body home's mailbox pass puts, as paulgsc/server's
 * `mailbox::pass::transcript_body` and `pickup_body` build it, is taken
 * whole. `fixtures/home-mailbox-bodies.snapshot.json` holds one of each
 * shape home files: heard, garbled, silent, failed, kept before verdicts,
 * a pickup with and without its verdict, and a note said with Speak: as it was
 * said, said to be about the app, and taken back.
 */
describe("what home puts (MB7)", () => {
  type Filed = {
    readonly id: string
    readonly folder: Folder
    readonly name: string
    readonly body: Readonly<Record<string, unknown>>
  }
  const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value)
  const FOLDERS_HOME_PUTS: ReadonlyArray<Folder> = [
    "transcript",
    "pickup",
    "spoken",
  ]
  const read: unknown = JSON.parse(
    readFileSync(
      fileURLToPath(
        new URL("fixtures/home-mailbox-bodies.snapshot.json", import.meta.url)
          .href
      ),
      "utf8"
    )
  )
  const filed: ReadonlyArray<Filed> = (Array.isArray(read) ? read : []).map(
    (item: unknown): Filed => {
      if (!isObject(item) || !isObject(item.body)) {
        throw new Error("each fixture is an object with a body")
      }
      const folder = FOLDERS_HOME_PUTS.find((f) => f === item.folder)
      const { id, name, body } = item
      if (
        folder === undefined ||
        typeof id !== "string" ||
        typeof name !== "string"
      ) {
        throw new Error("each fixture names its id, folder and name")
      }
      return { id, folder, name, body }
    }
  )

  it("holds every shape home files", () => {
    expect(filed.map((item) => item.id)).toEqual([
      "heard",
      "garbled",
      "nothing-said",
      "failed",
      "before-verdicts",
      "pickup",
      "pickup-before-verdicts",
      "spoken",
      "spoken-about-the-app",
      "spoken-taken-back",
    ])
  })

  it.each(filed.map((item) => [item.id, item] as const))(
    "takes home's %s body",
    async (_id, item) => {
      const response = await put(deps(), item.folder, item.name, {
        token: HOME,
        body: JSON.stringify(item.body),
      })
      expect([response.status, await response.text()]).toEqual([
        201,
        expect.any(String),
      ])
    }
  )

  const transcript = filed.find((item) => item.id === "heard")
  const silence = filed.find((item) => item.id === "nothing-said")
  if (transcript === undefined || silence === undefined) {
    throw new Error("the fixture lost a case")
  }
  const { verdict } = transcript.body
  if (!isObject(verdict) || !isObject(verdict.signals)) {
    throw new Error("the heard fixture carries its verdict and signals")
  }
  const { signals } = verdict
  const refuses = async (
    item: Filed,
    body: Record<string, unknown>,
    why: string
  ): Promise<void> => {
    const response = await put(deps(), item.folder, item.name, {
      token: HOME,
      body: JSON.stringify(body),
    })
    expect([response.status, await response.text()]).toEqual([
      422,
      expect.stringContaining(why),
    ])
  }
  /** The same note, where one said with Speak goes. */
  const spokenItem: Filed = {
    ...transcript,
    folder: "spoken",
    name: transcript.name.replace(/^transcript-/, "spoken-"),
  }
  const SHAPE = "verdict must be what home made of it"

  it.each([
    ["a kind home has no name for", { ...verdict, kind: "fine" }],
    ["a key a verdict lacks", { ...verdict, score: 1 }],
    ["a missing key", { kind: "heard", reasons: [], rule: "heard-1" }],
    ["a reason that is not a word", { ...verdict, reasons: ["a b"] }],
    ["a rule that is not a word", { ...verdict, rule: "" }],
    [
      "a signal home has no name for",
      { ...verdict, signals: { ...signals, loud: 1 } },
    ],
    [
      "a signal that is not a number",
      { ...verdict, signals: { ...signals, avgLogprob: "low" } },
    ],
    [
      "a language that is not a code",
      { ...verdict, signals: { ...signals, language: "English" } },
    ],
    [
      "speech that is not whole milliseconds",
      { ...verdict, signals: { ...signals, speechMs: 1.5 } },
    ],
    ["a verdict that is not an object", "heard"],
  ] as const)("refuses %s", async (_what, bad) => {
    await refuses(transcript, { ...transcript.body, verdict: bad }, SHAPE)
  })

  it("files no text only for a take home heard nothing in", async () => {
    const heardVerdict = { ...verdict, signals: null }
    await refuses(
      silence,
      { ...silence.body, verdict: heardVerdict },
      "text must be what home heard"
    )
    await refuses(
      silence,
      { ...silence.body, verdict: null },
      "text must be what home heard"
    )
    await refuses(
      silence,
      { ...silence.body, of: "diary" },
      "of must be reflection, jobs, scene, studio, rust-round, interview or quickfire"
    )
    const { verdict: _v, ...unjudged } = silence.body
    await refuses(silence, unjudged, "text must be what home heard")
    await refuses(
      silence,
      { ...silence.body, language: "en" },
      "language must be null for a take home heard nothing in"
    )
    await refuses(
      silence,
      {
        ...silence.body,
        words: [{ text: "x", startMs: 0, endMs: 1 }],
      },
      "words must be empty for a take home heard nothing in"
    )
  })

  it.each([
    "reflection",
    "jobs",
    "scene",
    "studio",
    "rust-round",
    "interview",
    "quickfire",
  ])(
    "takes a %s note home heard nothing in, or never heard (C2956)",
    async (of) => {
      for (const kind of ["nothing_said", "failed"]) {
        const response = await put(deps(), silence.folder, silence.name, {
          token: HOME,
          body: JSON.stringify({
            ...silence.body,
            of,
            verdict: { ...verdict, kind },
          }),
        })
        expect([kind, response.status]).toEqual([kind, 201])
      }
    }
  )

  it("takes a note said with Speak by its wing, and by what I said it is about (C3205)", async () => {
    const spoken = { ...transcript.body, of: "soundbite" }
    const STAYS = "a note said there stays home, unless it is about the app"
    const open = [
      "practice:session:s1",
      "studio",
      "jobs:company:ask-1",
      "cast:look",
    ]
    const home = ["self:history", "clock", "start", "settings:home"]
    for (const ref of [...open, ...home])
      for (const about of [undefined, "this", "app"]) {
        const body = {
          ...spoken,
          ref,
          ...(about === undefined ? {} : { about }),
        }
        if (home.includes(ref) && about !== "app")
          await refuses(spokenItem, body, STAYS)
        else {
          const taken = await put(deps(), spokenItem.folder, spokenItem.name, {
            token: HOME,
            body: JSON.stringify(body),
          })
          expect([ref, about, taken.status]).toEqual([ref, about, 201])
        }
      }
    const WING = "ref must start with the note's wing"
    for (const ref of [
      "direct",
      "sessions",
      "reminder",
      "capture",
      "wrap",
      "jobsy:record",
      ":jobs",
    ])
      await refuses(spokenItem, { ...spoken, ref, about: "app" }, WING)
    for (const about of ["both", null])
      await refuses(
        spokenItem,
        { ...spoken, ref: "jobs", about },
        "about must be this or app, or left out while nobody said"
      )
    await refuses(spokenItem, transcript.body, "of must be soundbite")
    // Nor does the transcript folder take one, or the word on it.
    await refuses(transcript, { ...spoken, ref: "jobs" }, "of must be")
    await refuses(
      transcript,
      { ...transcript.body, about: "app" },
      "about is not part of a transcript"
    )
  })

  it("takes no note said with Speak that home found silent or couldn't hear: it is for nobody", async () => {
    for (const kind of ["nothing-said", "failed"]) {
      const quiet = filed.find((item) => item.id === kind)
      await refuses(
        spokenItem,
        {
          ...quiet?.body,
          note: transcript.body.note,
          of: "soundbite",
          ref: "jobs",
          about: "app",
        },
        "text must be what home heard"
      )
    }
  })

  it("takes back a note said in Self that is not about the app after all, and never its words", async () => {
    const back = {
      ...transcript.body,
      of: "soundbite",
      ref: "self:history",
      about: "this",
      text: "",
      language: null,
      words: [],
      verdict: null,
    }
    const taken = await put(deps(), spokenItem.folder, spokenItem.name, {
      token: HOME,
      body: JSON.stringify(back),
    })
    expect(taken.status).toBe(201)
    const STAYS = "a note said there stays home, unless it is about the app"
    await refuses(spokenItem, { ...back, text: "a word" }, STAYS)
    await refuses(spokenItem, { ...back, about: undefined }, STAYS)
    await refuses(spokenItem, { ...back, verdict }, STAYS)
    await refuses(
      spokenItem,
      { ...back, words: [{ text: "x", startMs: 0, endMs: 1 }] },
      "words must be empty for a take home heard nothing in"
    )
    await refuses(
      spokenItem,
      { ...back, ref: "jobs" },
      "text must be what home heard"
    )
  })

  it("takes none of a reason I said when I let an ask pass, whatever home heard (C3095)", async () => {
    for (const item of [transcript, silence]) {
      await refuses(item, { ...item.body, of: "jobs-answer" }, "of must be")
    }
  })
})

describe("an outcome read from a reply (#3789)", () => {
  /** job-desk's own sample, so the Worker takes what the schema's owner writes. */
  const SAMPLE = readFileSync(
    fileURLToPath(
      new URL(
        "../../../../packages/job-desk/src/sample.outcome.json",
        import.meta.url
      ).href
    ),
    "utf8"
  )
  const READ: Record<string, unknown> = JSON.parse(SAMPLE)
  const NAME = `outcome-${String(READ.id)}.json`
  const asRoutine = (
    d: Deps,
    name: string = NAME,
    body: string = SAMPLE
  ): Promise<Response> => put(d, "outcome", name, { body })

  it("the routine puts job-desk's sample once, which rings home, and home reads it", async () => {
    const rings: Array<Folder> = []
    const d = deps(memoryStore(), [], rings)
    expect((await asRoutine(d)).status).toBe(201)
    expect(rings).toEqual(["outcome"])
    // The same message read again is the same item; read otherwise, a conflict.
    expect((await asRoutine(d)).status).toBe(200)
    expect(
      (
        await asRoutine(
          d,
          NAME,
          JSON.stringify({ ...READ, outcome: "interview" })
        )
      ).status
    ).toBe(409)
    expect(rings).toEqual(["outcome"])
    const path = `/v1/outcome/items/${NAME}`
    const read = await send(d, "GET", path, { token: HOME })
    expect(read.status).toBe(200)
    expect(await read.text()).toBe(SAMPLE)
    expect((await send(d, "GET", path)).status).toBe(200)
    expect((await send(d, "GET", path, { token: ARCHIVE })).status).toBe(200)
  })

  it("home and the archive role put none, and the routine asks none back", async () => {
    const d = deps()
    expect(
      (await put(d, "outcome", NAME, { token: HOME, body: SAMPLE })).status
    ).toBe(403)
    expect(
      (await put(d, "outcome", NAME, { token: ARCHIVE, body: SAMPLE })).status
    ).toBe(404)
    expect((await asRoutine(d)).status).toBe(201)
    expect((await send(d, "GET", "/v1/outcome/archived")).status).toBe(403)
    expect((await send(d, "PUT", `/v1/outcome/wanted/${NAME}`)).status).toBe(
      403
    )
  })

  it("names an outcome only as outcome-<id>.json, the body's id", async () => {
    const d = deps()
    for (const name of [
      "outcome-mail 1.json",
      `outcome-${"a".repeat(65)}.json`,
      `outcome-${String(READ.id)}.txt`,
      `${String(READ.id)}.json`,
    ]) {
      expect([name, await json(await asRoutine(d, name))]).toEqual([
        name,
        { error: "the name does not fit this folder" },
      ])
    }
    expect(await json(await asRoutine(d, "outcome-mail-other.json"))).toEqual({
      error: "the name must carry the outcome's id",
    })
    expect(
      await json(
        await asRoutine(
          d,
          "outcome-x.json",
          JSON.stringify({ ...READ, id: "mail 1" })
        )
      )
    ).toEqual({ error: "id must be the outcome's event id" })
  })

  it.each([
    [{ ...READ, body: "Dear applicant" }, "body is not part of a job outcome"],
    [{ ...READ, from: "Ana" }, "from is not part of a job outcome"],
    [{ ...READ, audio: "x" }, "an outcome carries no audio"],
    [{ ...READ, driveFileId: "x" }, "an outcome names no Drive file"],
    [{ ...READ, fingerprint: "acme" }, "fingerprint must name the application"],
    [{ ...READ, outcome: "ghosted" }, "outcome must be one the record holds"],
    [{ ...READ, on: "2026-02-30" }, "on must be the day the reply was sent"],
    [
      { ...READ, sent: "2026-12-07T10:22:10-08:00" },
      "sent must be when the reply was sent, in UTC",
    ],
    [{ ...READ, sent: "2026-12-07T18:22Z" }, "sent must be when the reply"],
    [{ ...READ, sent: "2026-02-30T00:00:00Z" }, "sent must be when the reply"],
    [{ ...READ, sent: "2026-12-07T24:00:00Z" }, "sent must be when the reply"],
    [{ ...READ, sent: 1765131730 }, "sent must be when the reply"],
    [{ ...READ, fingerprint: 7 }, "fingerprint must name the application"],
    [
      { ...READ, fingerprint: "acme|dana said\nto call|remote" },
      "fingerprint must name the application",
    ],
    [
      { ...READ, fingerprint: `acme|${"dana said ".repeat(30)}so|remote` },
      "fingerprint must name the application",
    ],
    [{ ...READ, note: "a".repeat(201) }, "note must be at most 200 characters"],
    [{ ...READ, note: null }, "note must be at most 200 characters"],
    [{ ...READ, schema: "some-ui.job-outcome/2" }, "schema must be"],
  ])("refuses %j", async (body, why) => {
    const response = await asRoutine(deps(), NAME, JSON.stringify(body))
    expect([response.status, await response.text()]).toEqual([
      422,
      expect.stringContaining(why),
    ])
  })

  it("takes an empty note and every outcome the record holds", async () => {
    const d = deps()
    for (const [n, outcome] of [
      "viewed",
      "reply",
      "screen",
      "interview",
      "offer",
      "rejected",
      "no-reply-30d",
    ].entries()) {
      const id = `mail-${String(n)}`
      const body = JSON.stringify({ ...READ, id, outcome, note: "" })
      expect([
        outcome,
        (await asRoutine(d, `outcome-${id}.json`, body)).status,
      ]).toEqual([outcome, 201])
    }
  })
})

describe("the rest of the family of jobs events read from mail (C1940)", () => {
  /** job-desk's own samples, so the Worker takes what the schema's owner writes. */
  const sample = (file: string): string =>
    readFileSync(
      fileURLToPath(
        new URL(`../../../../packages/job-desk/src/${file}`, import.meta.url)
          .href
      ),
      "utf8"
    )
  const APPLIED = sample("sample.application.json")
  const WAITING = sample("sample.waiting.json")
  const GOING_ON = sample("sample.going-on.json")
  const TIES = sample("sample.ties.json")
  const SUGGESTION = sample("sample.suggestion.json")
  const SUGGESTION_BODY: Record<string, unknown> = JSON.parse(SUGGESTION)
  const SUGGESTION_AS = `suggestion-${String(SUGGESTION_BODY.id)}.json`
  const APPLIED_BODY: Record<string, unknown> = JSON.parse(APPLIED)
  const WAITING_BODY: Record<string, unknown> = JSON.parse(WAITING)
  const APPLIED_AS = `applied-${String(APPLIED_BODY.id)}.json`
  const WAITING_AS = `waiting-${String(WAITING_BODY.id)}.json`
  const GOING_ON_BODY: Record<string, unknown> = JSON.parse(GOING_ON)
  const GOING_ON_AS = `going-on-${String(GOING_ON_BODY.id)}.json`
  const TIES_BODY: Record<string, unknown> = JSON.parse(TIES)
  const TIES_AS = `${String(TIES_BODY.id)}.json`
  const asRoutine = (d: Deps, name: string, body: string): Promise<Response> =>
    put(d, "outcome", name, { body })

  it("the routine puts each sample once, under its own name, which rings home", async () => {
    const rings: Array<Folder> = []
    const d = deps(memoryStore(), [], rings)
    expect((await asRoutine(d, APPLIED_AS, APPLIED)).status).toBe(201)
    expect((await asRoutine(d, WAITING_AS, WAITING)).status).toBe(201)
    expect((await asRoutine(d, GOING_ON_AS, GOING_ON)).status).toBe(201)
    expect((await asRoutine(d, TIES_AS, TIES)).status).toBe(201)
    expect((await asRoutine(d, SUGGESTION_AS, SUGGESTION)).status).toBe(201)
    expect((await asRoutine(d, APPLIED_AS, APPLIED)).status).toBe(200)
    expect(rings).toEqual(Array.from({ length: 5 }, () => "outcome"))
    const read = await send(d, "GET", `/v1/outcome/items/${APPLIED_AS}`, {
      token: HOME,
    })
    expect(await read.text()).toBe(APPLIED)
  })

  it("holds each member to its own name: no member under another's", async () => {
    const d = deps()
    const swapped = `outcome-${String(APPLIED_BODY.id)}.json`
    expect((await asRoutine(d, swapped, APPLIED)).status).toBe(422)
    expect(
      (await asRoutine(d, `applied-${String(WAITING_BODY.id)}.json`, WAITING))
        .status
    ).toBe(422)
    expect(
      await json(await asRoutine(d, "applied-other.json", APPLIED))
    ).toEqual({ error: "the name must carry the application's id" })
  })

  it.each([
    [{ ...APPLIED_BODY, body: "Thanks for applying" }, "body is not part of"],
    [{ ...APPLIED_BODY, recruiter: "Sam" }, "recruiter is not part of"],
    [{ ...APPLIED_BODY, board: "monster" }, "board must be one"],
    [{ ...APPLIED_BODY, note: "via Indeed" }, "note must be"],
    [{ ...APPLIED_BODY, title: "Analyst " }, "company, title and location"],
    [{ ...APPLIED_BODY, title: "Data\tAnalyst" }, "company, title and"],
    [{ ...APPLIED_BODY, company: "Acme\u0085" }, "company, title and"],
    [{ ...APPLIED_BODY, company: "" }, "company, title and location"],
    [{ ...APPLIED_BODY, location: "a".repeat(201) }, "company, title and"],
    [
      { ...APPLIED_BODY, fingerprint: "acme|data analyst|new york" },
      "fingerprint must be the posting's",
    ],
    [{ ...APPLIED_BODY, on: "2026-02-30" }, "on must be the day the message"],
    [
      { ...APPLIED_BODY, sent: "2026-12-07T10:22:10-08:00" },
      "sent must be when the message was sent",
    ],
  ])("refuses the application %j", async (body, why) => {
    const response = await asRoutine(deps(), APPLIED_AS, JSON.stringify(body))
    expect([response.status, await response.text()]).toEqual([
      422,
      expect.stringContaining(why),
    ])
  })

  it.each([
    [
      { ...TIES_BODY, from: "sam@acme.example" },
      "from is not part of a file of ties",
    ],
    [{ ...TIES_BODY, id: "ties-other" }, "the name must carry the email's id"],
    [{ ...TIES_BODY, role: "Data\nAnalyst" }, "role must be the job"],
    [{ ...TIES_BODY, role: undefined }, "role must be the job"],
    [{ ...TIES_BODY, cleaned: 2 }, "cleaned must be 1"],
    [
      { ...TIES_BODY, sender: { site: "acme.example", isLikeName: true } },
      "sender must be its domain's code",
    ],
    [
      { ...TIES_BODY, sender: { site: "4f2a9c01d7be3386" } },
      "sender must be its domain's code",
    ],
    [
      { ...TIES_BODY, ties: [{ is: "link", code: "https://x.example/sam" }] },
      "ties must each be a kind and its code",
    ],
    [
      { ...TIES_BODY, ties: [{ is: "subject", code: "4f2a9c01d7be3386" }] },
      "ties must each be a kind and its code",
    ],
    [
      {
        ...TIES_BODY,
        ties: [{ is: "link", code: "4f2a9c01d7be3386", url: "x.example" }],
      },
      "ties must each be a kind and its code",
    ],
    [
      {
        ...TIES_BODY,
        ties: Array.from({ length: 13 }, () => ({
          is: "link",
          code: "4f2a9c01d7be3386",
        })),
      },
      "ties must each be a kind and its code",
    ],
    [{ ...TIES_BODY, on: "2026-02-30" }, "on must be the day the message"],
  ])("refuses the ties %j", async (body, why) => {
    const response = await asRoutine(deps(), TIES_AS, JSON.stringify(body))
    expect([response.status, await response.text()]).toEqual([
      422,
      expect.stringContaining(why),
    ])
  })

  it("refuses ties whose text holds more than they read as", async () => {
    const twice = JSON.stringify(TIES_BODY).replace(
      '"role":',
      '"role":"they wrote no","role":'
    )
    expect(JSON.parse(twice)).toEqual(TIES_BODY)
    for (const [name, text] of [
      [TIES_AS, twice],
      [
        "ties-sam-at-acme.json",
        JSON.stringify({ ...TIES_BODY, id: "ties-sam-at-acme" }),
      ],
    ] as const)
      expect((await asRoutine(deps(), name, text)).status).toBe(422)
  })

  it("takes U+FEFF at an edge, as job-desk does: it is no White_Space", async () => {
    const body = {
      ...APPLIED_BODY,
      company: "\uFEFFAcme",
      fingerprint: "acme|data analyst|remote",
    }
    expect(
      (await asRoutine(deps(), APPLIED_AS, JSON.stringify(body))).status
    ).toBe(201)
  })

  it("takes a fingerprint of accents and punctuation as job-desk makes it", async () => {
    const body = {
      ...APPLIED_BODY,
      company: "Café Ünited, Inc.",
      title: "Sr. Engineer (II)",
      location: "São Paulo",
      fingerprint: "cafe united inc|sr engineer ii|sao paulo",
    }
    expect(
      (await asRoutine(deps(), APPLIED_AS, JSON.stringify(body))).status
    ).toBe(201)
  })

  it("counts a waiting note in characters, as job-desk does", async () => {
    const body = { ...WAITING_BODY, note: "\u{1F600}".repeat(150) }
    expect(
      (await asRoutine(deps(), WAITING_AS, JSON.stringify(body))).status
    ).toBe(201)
  })

  it.each([
    [
      { ...WAITING_BODY, outcome: "rejected" },
      "outcome must be one that waits",
    ],
    [{ ...WAITING_BODY, outcome: "viewed" }, "outcome must be one that waits"],
    [{ ...WAITING_BODY, title: "Analyst" }, "title is not part of"],
    [{ ...WAITING_BODY, fingerprint: "a|b|c" }, "fingerprint is not part of"],
    [{ ...WAITING_BODY, company: " Acme" }, "company must be"],
    [{ ...WAITING_BODY, note: "a".repeat(201) }, "note must be at most"],
  ])("refuses the reply that waits %j", async (body, why) => {
    const response = await asRoutine(deps(), WAITING_AS, JSON.stringify(body))
    expect([response.status, await response.text()]).toEqual([
      422,
      expect.stringContaining(why),
    ])
  })

  it.each([
    [{ ...GOING_ON_BODY, note: "" }, "note is not part of"],
    [{ ...GOING_ON_BODY, outcome: "reply" }, "outcome is not part of"],
    [{ ...GOING_ON_BODY, company: "Acme" }, "company is not part of"],
    [{ ...GOING_ON_BODY, fingerprint: "acme" }, "fingerprint must name"],
    [{ ...GOING_ON_BODY, id: "mail-other" }, "the name must carry"],
    [{ ...GOING_ON_BODY, on: "2026-02-30" }, "on must be the day"],
    [{ ...GOING_ON_BODY, sent: "2026-12-07" }, "sent must be when"],
  ])("refuses the news that an application goes on %j", async (body, why) => {
    const response = await asRoutine(deps(), GOING_ON_AS, JSON.stringify(body))
    expect([response.status, await response.text()]).toEqual([
      422,
      expect.stringContaining(why),
    ])
  })

  /** job-desk's table of what its schema takes and refuses, part by part. */
  const CASES: Record<
    "takes" | "refuses",
    ReadonlyArray<Record<string, unknown>>
  > = JSON.parse(sample("__tests__/fixtures/suggestions.json"))
  const suggested = (part: Record<string, unknown>): Promise<Response> => {
    const body = { ...SUGGESTION_BODY, ...part }
    const name = `suggestion-${String(body.id)}.json`
    return asRoutine(deps(), name, JSON.stringify(body))
  }
  it.each(CASES.takes)("takes the suggested job with %j", async (part) => {
    expect((await suggested(part)).status).toBe(201)
  })
  it.each(CASES.refuses)("refuses the suggested job with %j", async (part) => {
    expect((await suggested(part)).status).toBe(422)
  })
  it.each(Object.keys(SUGGESTION_BODY))(
    "refuses a suggested job with no %s",
    async (key) => {
      expect((await suggested({ [key]: undefined })).status).toBe(422)
    }
  )
  it("refuses a suggested job under another's name, or a longer one", async () => {
    for (const name of [
      "suggestion-mail-2.json",
      `a-${SUGGESTION_AS}`,
      `${SUGGESTION_AS}x`,
    ])
      expect((await asRoutine(deps(), name, SUGGESTION)).status).toBe(422)
  })
  it("refuses a key given twice, whose first value no check reads", async () => {
    const twice = JSON.stringify(SUGGESTION_BODY).replace(
      '"pay":',
      '"pay":"Dana says hi","pay":'
    )
    expect(JSON.parse(twice)).toEqual(SUGGESTION_BODY)
    expect((await asRoutine(deps(), SUGGESTION_AS, twice)).status).toBe(422)
    const line = `${JSON.stringify(SUGGESTION_BODY)}\n`
    expect((await asRoutine(deps(), SUGGESTION_AS, line)).status).toBe(201)
  })
})

describe("a step settled from mail rides outcome (MB2, JOBMAIL-ACT)", () => {
  const STEP = {
    schema: "some-ui.job-step/1",
    id: "step-mail-18c2f0a9b3d4e5f6",
    outcomeId: "mail-18c2f0a9b3d4e5f6",
    due: "2026-12-12",
    settled: "scheduled",
    on: "2026-12-15",
    evidence: "invite",
  }
  const STEP_AS = "step-mail-18c2f0a9b3d4e5f6.json"
  const asRoutine = (body: unknown, name = STEP_AS): Promise<Response> =>
    put(deps(), "outcome", name, { body: JSON.stringify(body) })

  it.each([
    ["a scheduled step", STEP],
    [
      "a done step",
      { ...STEP, settled: "done", on: undefined, evidence: "completed" },
    ],
    [
      "a lapsed step",
      { ...STEP, settled: "lapsed", on: undefined, evidence: undefined },
    ],
  ])("takes %s", async (_, body) => {
    expect((await asRoutine(body)).status).toBe(201)
  })

  it.each([
    [
      { ...STEP, subject: "Your interview is booked" },
      "subject is not part of",
    ],
    [{ ...STEP, id: "step-mail-other" }, "id must be step- and the reply's id"],
    [{ ...STEP, due: "2026-02-30" }, "due must be the day"],
    [
      { ...STEP, settled: "booked" },
      "settled must be scheduled, done or lapsed",
    ],
    [{ ...STEP, evidence: "completed" }, "evidence must be what showed it"],
    [
      { ...STEP, settled: "lapsed", on: undefined },
      "evidence must be what showed it",
    ],
    [
      { ...STEP, settled: "done", evidence: "completed" },
      "on must be the day a scheduled step",
    ],
  ])("refuses the step %j", async (body, why) => {
    const response = await asRoutine(body)
    expect([response.status, await response.text()]).toEqual([
      422,
      expect.stringContaining(why),
    ])
  })

  it("takes each of job-desk's sample bookings, and nothing less or more than one (#4550)", async () => {
    const samples: ReadonlyArray<{
      event: { id: string; appointment?: object }
    }> = JSON.parse(
      readFileSync(
        fileURLToPath(
          new URL(
            "../../../../packages/job-desk/src/sample.bookings.json",
            import.meta.url
          ).href
        ),
        "utf8"
      )
    )
    const d = deps()
    for (const { event } of samples) {
      const body = JSON.stringify(event)
      const response = await put(d, "outcome", `${event.id}.json`, { body })
      expect([event.id, response.status]).toEqual([event.id, 201])
    }
    const booked = samples[0]?.event
    if (booked === undefined) throw new Error("a sample")
    const { appointment } = booked
    const { join: _join, ...missing } = { join: null, ...appointment }
    for (const [part, why] of [
      [{ appointment: missing }, "a booking says cancelled, or booked"],
      [{ appointment: { ...appointment, note: "x" } }, "a booking says"],
      [{ appointment: undefined }, "a booking says cancelled, or booked"],
      [{ says: "cancelled" }, "a booking says cancelled, or booked"],
      [{ says: "moved" }, "a booking says cancelled, or booked"],
      [{ outcomeId: "a b" }, "outcomeId must be"],
      [{ outcomeId: "mail-other" }, "id must be booking-"],
      [{ sent: "2026-12-30" }, "sent must be when"],
      [{ sent: "2026-12-30T16:05:00.5Z" }, "sent must be when"],
      [{ sent: "2026-02-30T16:05:00Z" }, "sent must be when"],
      [{ note: "x" }, "note is not part of"],
    ] as const) {
      const response = await asRoutine(
        { ...booked, ...part },
        `${booked.id}.json`
      )
      expect([response.status, await response.text()]).toEqual([
        422,
        expect.stringContaining(why),
      ])
    }
    const appointments: {
      takes: ReadonlyArray<object>
      refuses: ReadonlyArray<object>
    } = JSON.parse(
      readFileSync(
        fileURLToPath(
          new URL(
            "../../../../packages/job-desk/src/__tests__/fixtures/appointments.json",
            import.meta.url
          ).href
        ),
        "utf8"
      )
    )
    const said = async (appointment: object): Promise<string | null> => {
      const response = await asRoutine(
        { ...booked, appointment },
        `${booked.id}.json`
      )
      return response.status === 201 ? null : await response.text()
    }
    for (const appointment of appointments.takes) {
      expect([appointment, await said(appointment)]).toEqual([
        appointment,
        null,
      ])
    }
    for (const appointment of appointments.refuses) {
      expect([appointment, await said(appointment)]).toEqual([
        appointment,
        expect.stringMatching(
          /^{"error":"the appointment's (at|mode|join|place) must be null or/
        ),
      ])
    }
    expect(await json(await asRoutine(booked, "booking-other.json"))).toEqual({
      error: "the name must carry the booking's id",
    })
  })

  it("holds it to its own name", async () => {
    expect(await json(await asRoutine(STEP, "step-mail-other.json"))).toEqual({
      error: "the name must carry the step's id",
    })
  })
})
