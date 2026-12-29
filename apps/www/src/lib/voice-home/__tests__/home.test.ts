/**
 * One exchange of voice notes with home (`../home`), against a home that
 * answers as paulgsc/server's `PUT /voice-notes/:id` does: a note held once
 * its hash is the phone's, a replay unchanged, other audio a refusal, a
 * field home won't take a refusal, a body that didn't arrive a wait, a note
 * deleted for good let go, and a stopped choice the end of it.
 */
import type { HomeAnswer, HomeBytes, HomeCall } from "@some-ui/core-utils"
import { createTurns } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import type {
  AskHome,
  DeletedPort,
  Elsewhere,
  LetGoFirst,
  VoiceHomePort,
} from "@/lib/voice-home/home"
import { exchangeVoice, NOTE_CEILING } from "@/lib/voice-home/home"
import type { VoiceHomeState, VoiceOf, VoiceOut } from "@/lib/voice-home/model"
import { INITIAL_VOICE_HOME, stepVoiceHome } from "@/lib/voice-home/model"

const note = (id: string, of: VoiceOf = "reflection"): VoiceOut => ({
  id,
  of,
  ref: of === "jobs" ? "2026-10-25:pick-1" : "session-7f2a",
  at: "2026-10-25T03:10:00.000Z",
  contentType: "audio/webm;codecs=opus",
})

/** The pairing a run goes under: what home holds is its word (HP1). */
const PAIRING = "pairing-1"
const paired: VoiceHomeState = { ...INITIAL_VOICE_HOME, pairing: PAIRING }

/** A port over a record, with each note's audio its id's bytes. */
function port(
  notes: ReadonlyArray<VoiceOut>,
  audio: (id: string) => Blob | null = (id) => new Blob([id])
): VoiceHomePort & {
  current: () => VoiceHomeState
  pairedWith: (pairing: string) => void
} {
  let state = notes.reduce(
    (s, n) => stepVoiceHome(s, { kind: "copied", note: n }),
    paired
  )
  return {
    current: () => state,
    turns: createTurns(Infinity),
    pairedWith: (pairing): void => {
      state = stepVoiceHome(state, { kind: "paired", pairing })
    },
    state: () => state,
    audio: (id) => Promise.resolve(audio(id)),
    encode: async (blob): Promise<{ base64: string; sha256: string }> => {
      const text = await blob.text()
      return { base64: btoa(text), sha256: `sha-of-${text}` }
    },
    answered: (answer): void => {
      state = stepVoiceHome(
        state,
        answer.kind === "held"
          ? { ...answer, at: "2026-10-25T03:12:00Z" }
          : answer
      )
    },
  }
}

type Sent = { path: string; body: HomeBytes }

/** Home, answering each note from `answer` (by default holding it). */
function home(answer?: (id: string, body: HomeBytes) => HomeAnswer): {
  send: HomeCall
  sent: Array<Sent>
} {
  const sent: Array<Sent> = []
  const held = (id: string, body: HomeBytes): HomeAnswer => ({
    status: 200,
    body: JSON.stringify({
      change: "added",
      note: { id, sha256: `sha-of-${atob(body.base64)}` },
    }),
  })
  return {
    sent,
    send: (method, path, body): Promise<HomeAnswer> => {
      expect(method).toBe("PUT")
      if (typeof body !== "object") throw new Error("not bytes")
      sent.push({ path, body })
      const id = decodeURIComponent(path.split("/")[2]?.split("?")[0] ?? "")
      return Promise.resolve((answer ?? held)(id, body))
    },
  }
}

const refusal = (details: Record<string, Array<string>>): HomeAnswer => ({
  status: 422,
  body: JSON.stringify({ error: { details } }),
})

/** Every kind's let-go ready but Studio's, as before its store is handed in. */
const beforeStudio = (of: VoiceOf): boolean => of !== "studio"

/** Every kind's let-go ready. */
const allReady = (): boolean => true

/** The exchange, by default before Studio's store is handed in. */
function exchange(
  p: VoiceHomePort,
  send: HomeCall,
  deleted: Omit<DeletedPort, "note"> & Partial<Pick<DeletedPort, "note">> = {
    letGo: () => Promise.resolve(true),
    ready: beforeStudio,
    heldBack: new Map(),
  },
  homeHas: AskHome = () => Promise.resolve(false),
  own: Elsewhere["own"] = () => Promise.resolve(null),
  letGoFirst: LetGoFirst = { at: () => null, taken: () => true }
): ReturnType<typeof exchangeVoice> {
  return exchangeVoice(
    p,
    send,
    { note: () => undefined, ...deleted },
    PAIRING,
    { own, home: homeHas },
    letGoFirst
  )
}

/** Home's refusal of a note the owner deleted for good from My data. */
const deletedForGood: HomeAnswer = {
  status: 409,
  body: JSON.stringify({
    error: { code: "deleted_for_good", message: "deleted for good" },
  }),
}

describe("sending voice notes home", () => {
  it.each([
    ["with its mark", { when: "2026-10-28T12:05:00.000Z" }, true, 1],
    ["not yet, where home takes no mark", { when: "x" }, false, 0],
    ["not yet, while its store hasn't kept that", "pending" as const, true, 0],
  ])(
    "sends one let go before home had it %s, and the others as ever (SA1)",
    async (_, at, taken, sent) => {
      const p = port([note("n1"), note("n2")])
      const h = home()
      await exchange(p, h.send, undefined, undefined, undefined, {
        at: ({ id }) => (id === "n1" ? at : null),
        taken: () => taken,
      })
      const paths = h.sent.map(({ path }) => path)
      expect(paths).toHaveLength(sent + 1)
      expect(
        paths.filter((path) => path.includes("aside=2026-10-28"))
      ).toHaveLength(sent)
    }
  )

  it("sends each note as its audio, with what it belongs to, and counts it home's once the hash matches", async () => {
    const p = port([note("n1"), note("n2", "jobs")])
    const h = home()
    await expect(exchange(p, h.send)).resolves.toEqual({ kind: "synced" })
    expect(h.sent).toEqual([
      {
        path: "/voice-notes/n1?of=reflection&ref=session-7f2a&at=2026-10-25T03%3A10%3A00.000Z",
        body: { contentType: "audio/webm;codecs=opus", base64: btoa("n1") },
      },
      {
        path: "/voice-notes/n2?of=jobs&ref=2026-10-25%3Apick-1&at=2026-10-25T03%3A10%3A00.000Z",
        body: { contentType: "audio/webm;codecs=opus", base64: btoa("n2") },
      },
    ])
    expect(p.current()).toMatchObject({ waiting: [], held: ["n1", "n2"] })
  })

  it("sends a game bite with every field it keeps, beside what it belongs to", async () => {
    const bite: VoiceOut = {
      ...note("b1"),
      of: "game",
      ref: "401772981",
      fields: { how: "offered", scenario: "in.third-long", strip: "Q3 8:42" },
    }
    const h = home()
    await exchange(port([bite]), h.send)
    expect(h.sent.map(({ path }) => path)).toEqual([
      "/voice-notes/b1?of=game&ref=401772981&at=2026-10-25T03%3A10%3A00.000Z&how=offered&scenario=in.third-long&strip=Q3+8%3A42",
    ])
  })

  it("sends a bite about a game today by its day, with the phone's offset from UTC (GWB22)", async () => {
    const bite: VoiceOut = {
      ...note("b2"),
      of: "game",
      ref: "day:2026-12-07",
      fields: { how: "said-first", strip: "", tz: "-480" },
    }
    const h = home()
    await exchange(port([bite]), h.send)
    expect(h.sent.map(({ path }) => path)).toEqual([
      "/voice-notes/b2?of=game&ref=day%3A2026-12-07&at=2026-10-25T03%3A10%3A00.000Z&how=said-first&strip=&tz=-480",
    ])
  })

  it("takes a replay home answers unchanged as held, and sends nothing held again", async () => {
    const p = port([note("n1")])
    const replay = home((id, body) => ({
      status: 200,
      body: JSON.stringify({
        change: "unchanged",
        note: { id, sha256: `sha-of-${atob(body.base64)}` },
      }),
    }))
    await exchange(p, replay.send)
    expect(p.current().held).toEqual(["n1"])
    const again = home()
    await exchange(p, again.send)
    expect(again.sent).toEqual([])
  })

  it("keeps other audio under the id, and a field home won't take, as refusals, and goes on", async () => {
    const p = port([note("n1"), note("n2"), note("n3")])
    const h = home((id, body) =>
      id === "n1"
        ? { status: 409, body: '{"error":{"code":"conflict"}}' }
        : id === "n2"
          ? refusal({ ref: ["not what the note belongs to"] })
          : {
              status: 200,
              body: JSON.stringify({
                note: { id, sha256: `sha-of-${atob(body.base64)}` },
              }),
            }
    )
    await expect(exchange(p, h.send)).resolves.toEqual({ kind: "synced" })
    expect(p.current()).toMatchObject({
      waiting: [],
      held: ["n3"],
      refused: [
        { id: "n1", why: "home holds another recording under its name" },
        { id: "n2", why: "ref not what the note belongs to" },
      ],
    })
  })

  it("lets a note wait when only its body is refused: the bytes didn't arrive", async () => {
    const p = port([note("n1"), note("n2")])
    const h = home(() => refusal({ body: ["empty"] }))
    await expect(exchange(p, h.send)).resolves.toEqual({
      kind: "failed",
      why: "a voice note: home answered 422",
    })
    expect(h.sent).toHaveLength(1)
    expect(p.current().waiting.map(({ id }) => id)).toEqual(["n1", "n2"])
  })

  it("ends at a forgotten phone, refusing nothing", async () => {
    const forgotten = port([note("n1")])
    await expect(
      exchange(forgotten, home(() => ({ status: 401, body: "" })).send)
    ).resolves.toEqual({ kind: "forgotten" })
    expect(forgotten.current().waiting).toHaveLength(1)
  })

  it("does not count a note home's whose hash home answers otherwise, or an answer it can't read", async () => {
    for (const body of [
      JSON.stringify({ note: { id: "n1", sha256: "another" } }),
      JSON.stringify({ note: { id: "n9", sha256: "sha-of-n1" } }),
      "not json",
    ]) {
      const p = port([note("n1")])
      await expect(
        exchange(p, home(() => ({ status: 200, body })).send)
      ).resolves.toEqual({
        kind: "failed",
        why: "a voice note: home answered 200",
      })
      expect(p.current().waiting).toHaveLength(1)
    }
  })

  it("VO1: lets a note home fails on wait, and sends the notes behind it", async () => {
    const p = port([note("n1"), note("n2"), note("n3")])
    const { send, sent } = home((id, body) =>
      id === "n1"
        ? { status: 500, body: "" }
        : {
            status: 200,
            body: JSON.stringify({
              note: { id, sha256: `sha-of-${atob(body.base64)}` },
            }),
          }
    )
    await expect(exchange(p, send)).resolves.toEqual({
      kind: "failed",
      why: "a voice note: home answered 500",
    })
    expect(sent).toHaveLength(3)
    expect(p.current().waiting.map(({ id }) => id)).toEqual(["n1"])
    expect(p.current().held).toEqual(["n2", "n3"])
  })

  it("VO1: sends every note when failures come between held ones, and reports the first", async () => {
    const p = port([note("n1"), note("n2"), note("n3"), note("n4")])
    const answers: Record<string, HomeAnswer> = {
      n1: { status: 500, body: "" },
      n3: {
        status: 200,
        body: JSON.stringify({ note: { id: "n3", sha256: "another" } }),
      },
    }
    const { send, sent } = home(
      (id, body) =>
        answers[id] ?? {
          status: 200,
          body: JSON.stringify({
            note: { id, sha256: `sha-of-${atob(body.base64)}` },
          }),
        }
    )
    await expect(exchange(p, send)).resolves.toEqual({
      kind: "failed",
      why: "a voice note: home answered 500",
    })
    expect(sent).toHaveLength(4)
    expect(p.current().waiting.map(({ id }) => id)).toEqual(["n1", "n3"])
    expect(p.current().held).toEqual(["n2", "n4"])
  })

  it("VO1: reports the first of two failing notes in a row", async () => {
    const p = port([note("n1"), note("n2"), note("n3")])
    const { send } = home((id) => ({
      status: id === "n1" ? 500 : 501,
      body: "",
    }))
    await expect(exchange(p, send)).resolves.toEqual({
      kind: "failed",
      why: "a voice note: home answered 500",
    })
  })

  it("VO1: counts two failures with only a refused note between them as in a row", async () => {
    const p = port([note("n1"), note("n2"), note("n3"), note("n4")])
    const { send, sent } = home((id) =>
      id === "n2"
        ? {
            status: 409,
            body: JSON.stringify({ error: { code: "other_audio" } }),
          }
        : { status: 500, body: "" }
    )
    await expect(exchange(p, send)).resolves.toEqual({
      kind: "failed",
      why: "a voice note: home answered 500",
    })
    expect(sent).toHaveLength(3)
  })

  it("VO1: reports the run's first failure when home is busy or the bytes don't arrive after it", async () => {
    for (const then of [
      { status: 429, body: "" },
      refusal({ body: ["missing"] }),
    ]) {
      const p = port([note("n1"), note("n2"), note("n3")])
      const { send, sent } = home((id) =>
        id === "n1" ? { status: 500, body: "" } : then
      )
      await expect(exchange(p, send)).resolves.toEqual({
        kind: "failed",
        why: "a voice note: home answered 500",
      })
      expect(sent).toHaveLength(2)
    }
  })

  it("VO1: counts two failures with only a let-go note between them as in a row", async () => {
    const p = port([note("n1"), note("n2"), note("n3"), note("n4")])
    const { send, sent } = home((id) =>
      id === "n2" ? deletedForGood : { status: 500, body: "" }
    )
    await expect(
      exchange(p, send, {
        letGo: () => Promise.resolve(true),
        ready: allReady,
        heldBack: new Map(),
      })
    ).resolves.toEqual({
      kind: "failed",
      why: "a voice note: home answered 500",
    })
    expect(sent).toHaveLength(3)
  })

  it("VO1: lets a note whose answer it can't read wait, and sends the notes behind it", async () => {
    const p = port([note("n1"), note("n2")])
    const { send, sent } = home((id, body) =>
      id === "n1"
        ? { status: 200, body: "not json" }
        : {
            status: 200,
            body: JSON.stringify({
              note: { id, sha256: `sha-of-${atob(body.base64)}` },
            }),
          }
    )
    await expect(exchange(p, send)).resolves.toEqual({
      kind: "failed",
      why: "a voice note: home answered 200",
    })
    expect(sent).toHaveLength(2)
    expect(p.current().held).toEqual(["n2"])
  })

  it("VO1: ends at once when home is busy, encoding nothing more", async () => {
    const p = port([note("n1"), note("n2")])
    const { send, sent } = home(() => ({ status: 429, body: "" }))
    await expect(exchange(p, send)).resolves.toEqual({
      kind: "failed",
      why: "a voice note: home answered 429",
    })
    expect(sent).toHaveLength(1)
  })

  it("VO1: ends at a second failing note in a row, home's trouble, sending no more", async () => {
    const p = port([note("n1"), note("n2"), note("n3")])
    const { send, sent } = home(() => ({ status: 503, body: "" }))
    await expect(exchange(p, send)).resolves.toEqual({
      kind: "failed",
      why: "a voice note: home answered 503",
    })
    expect(sent).toHaveLength(2)
    expect(p.current().waiting).toHaveLength(3)
  })

  it("VO1: sends the note behind two failing ones on the next run, before them", async () => {
    const p = port([note("n1"), note("n2"), note("n3")])
    const { send, sent } = home((id, body) =>
      id === "n3"
        ? {
            status: 200,
            body: JSON.stringify({
              note: { id, sha256: `sha-of-${atob(body.base64)}` },
            }),
          }
        : { status: 500, body: "" }
    )
    await exchange(p, send)
    expect(sent).toHaveLength(2)
    await expect(exchange(p, send)).resolves.toMatchObject({ kind: "failed" })
    expect(sent[2]?.path).toMatch(/^\/voice-notes\/n3\?/)
    expect(p.current().held).toEqual(["n3"])
  })

  it("refuses, without sending, a note whose copy is gone or longer than home keeps", async () => {
    const big = new Blob([new Uint8Array(NOTE_CEILING + 1)])
    const p = port([note("gone"), note("big")], (id) =>
      id === "gone" ? null : big
    )
    const h = home()
    await exchange(p, h.send)
    expect(h.sent).toEqual([])
    expect(p.current().refused).toEqual([
      {
        id: "gone",
        why: "its recording is gone from this phone",
        because: "gone",
        note: note("gone"),
        to: PAIRING,
      },
      {
        id: "big",
        why: "longer than home keeps",
        because: "too-long",
        note: note("big"),
        to: PAIRING,
      },
    ])
  })

  it.each([
    { says: "lists it", has: true, waiting: [], refused: [] },
    {
      says: "gives no list it can read",
      has: { status: 200 },
      waiting: ["lost"],
      refused: [],
    },
    { says: "doesn't list it", has: false, waiting: [], refused: ["lost"] },
  ])(
    "VO5: with no audio of a note here, home asked for it by id $says: said gone only when home hasn't it, held on no list, and those behind it go",
    async ({ has, waiting, refused }) => {
      const p = port([note("lost", "jobs"), note("n2")], (id) =>
        id === "lost" ? null : new Blob([id])
      )
      const asked: Array<VoiceOut> = []
      const end = await exchange(p, home().send, undefined, (each) => {
        asked.push(each)
        return Promise.resolve(has)
      })
      expect(end).toEqual({ kind: "synced" })
      expect(asked).toEqual([note("lost", "jobs")])
      const now = p.current()
      expect(now.waiting.map(({ id }) => id)).toEqual(waiting)
      expect(now.refused.map(({ id }) => id)).toEqual(refused)
      expect(now.held).toEqual(["n2"])
    }
  )

  it("VO5: says nothing gone on the word of a home this phone left as it answered (HP1)", async () => {
    const p = port([note("lost")], () => null)
    const end = await exchange(p, home().send, undefined, () => {
      p.pairedWith("another")
      return Promise.resolve(false)
    })
    expect(end).toEqual({ kind: "synced" })
    expect(p.current().refused).toEqual([])
    expect(p.current().waiting).toEqual([note("lost")])
  })

  it.each([
    { status: 401, end: { kind: "forgotten" } },
    {
      status: 429,
      end: { kind: "failed", why: "a voice note: home answered 429" },
    },
  ])(
    "VO5, VO1: a $status to that asking ends the exchange at once",
    async ({ status, end }) => {
      const p = port([note("lost"), note("n2")], (id) =>
        id === "lost" ? null : new Blob([id])
      )
      const h = home()
      await expect(
        exchange(p, h.send, undefined, () => Promise.resolve({ status }))
      ).resolves.toEqual(end)
      expect(h.sent).toEqual([])
      expect(p.current().waiting).toHaveLength(2)
    }
  )

  it("VO5: no answer at all to that asking ends the exchange, nothing said gone, and it is asked of last on the next run", async () => {
    const p = port([note("lost"), note("n2")], (id) =>
      id === "lost" ? null : new Blob([id])
    )
    const h = home()
    const unreachable = (): Promise<never> =>
      Promise.reject(new Error("unreachable"))
    await expect(exchange(p, h.send, undefined, unreachable)).rejects.toThrow(
      "unreachable"
    )
    expect(h.sent).toEqual([])
    expect(p.current().refused).toEqual([])
    expect(p.current().waiting).toHaveLength(2)
    await expect(exchange(p, h.send, undefined, unreachable)).rejects.toThrow(
      "unreachable"
    )
    expect(p.current().held).toEqual(["n2"])
    expect(p.current().refused).toEqual([])
    expect(p.current().waiting).toEqual([note("lost")])
  })

  it("VO5: sends one with no copy from its own store, asking home nothing", async () => {
    const p = port([note("t1", "studio")], () => null)
    const h = home()
    const asked: Array<string> = []
    const end = await exchange(
      p,
      h.send,
      undefined,
      ({ id }) => {
        asked.push(id)
        return Promise.resolve(false)
      },
      () => Promise.resolve(new Blob(["still here"]))
    )
    expect(end).toEqual({ kind: "synced" })
    expect(h.sent).toHaveLength(1)
    expect(asked).toEqual([])
    expect(p.current()).toMatchObject({
      held: ["t1"],
      refused: [],
      waiting: [],
    })
  })

  it.each([
    { has: true, waiting: [] },
    { has: false, waiting: ["t1"] },
  ])(
    "VO5: while its own store can't be read, one is never said gone (home has it: $has)",
    async ({ has, waiting }) => {
      const p = port([note("t1", "studio")], () => null)
      const end = await exchange(
        p,
        home().send,
        undefined,
        () => Promise.resolve(has),
        () => Promise.resolve(undefined)
      )
      expect(end).toEqual({ kind: "synced" })
      expect(p.current().refused).toEqual([])
      expect(p.current().waiting.map(({ id }) => id)).toEqual(waiting)
    }
  )

  it("lets go of a note home deleted for good, inside the exchange, and refuses nothing", async () => {
    const p = port([note("t1", "studio"), note("t2", "studio")])
    const order: Array<string> = []
    // Recorded once the let-go ends, so an exchange that didn't wait fails.
    const letGo = (
      _of: VoiceOf,
      ids: ReadonlyArray<string>
    ): Promise<boolean> =>
      new Promise((resolve) => {
        setTimeout(() => {
          order.push(`let go ${ids.join()}`)
          resolve(true)
        }, 0)
      })
    const h = home((id) => {
      order.push(`sent ${id}`)
      return deletedForGood
    })
    await expect(
      exchange(p, h.send, { letGo, ready: allReady, heldBack: new Map() })
    ).resolves.toEqual({ kind: "synced" })
    expect(order).toEqual(["sent t1", "let go t1", "sent t2", "let go t2"])
    expect(p.current().refused).toEqual([])
  })

  it("holds back a note home deleted for good until its kind can be let go, then sends it once more", async () => {
    const p = port([note("t1", "studio"), note("n2")])
    const heldBack: DeletedPort["heldBack"] = new Map()
    const answer = (id: string, body: HomeBytes): HomeAnswer =>
      id === "t1"
        ? deletedForGood
        : {
            status: 200,
            body: JSON.stringify({
              note: { id, sha256: `sha-of-${atob(body.base64)}` },
            }),
          }
    const before = home(answer)
    const never = (): Promise<boolean> => Promise.reject(new Error("asked"))
    const noted: Array<string> = []
    await exchange(p, before.send, {
      letGo: never,
      ready: beforeStudio,
      note: (of, id) => {
        noted.push(`${of} ${id}`)
      },
      heldBack,
    })
    // Noted at once, so no other home is sent it meanwhile (DHG1).
    expect(noted).toEqual(["studio t1"])
    expect(before.sent.map(({ path }) => path.split("?")[0])).toEqual([
      "/voice-notes/t1",
      "/voice-notes/n2",
    ])
    expect(p.current()).toMatchObject({
      waiting: [{ id: "t1" }],
      refused: [],
    })

    const still = home(answer)
    await exchange(p, still.send, {
      letGo: never,
      ready: beforeStudio,
      heldBack,
    })
    expect(still.sent).toEqual([])

    const letGone: Array<string> = []
    const after = home(answer)
    await exchange(p, after.send, {
      letGo: (of, ids): Promise<boolean> => {
        letGone.push(...ids.map((id) => `${of} ${id}`))
        return Promise.resolve(true)
      },
      ready: allReady,
      heldBack,
    })
    expect(after.sent).toHaveLength(1)
    expect(letGone).toEqual(["studio t1"])
    expect(heldBack.size).toBe(0)
  })

  it("lets go of another kind's note home deleted for good while Studio's store isn't handed in (HEARD4)", async () => {
    const p = port([note("r1", "rust-round"), note("s1", "studio")])
    const heldBack: DeletedPort["heldBack"] = new Map()
    const letGone: Array<string> = []
    const h = home(() => deletedForGood)
    await exchange(p, h.send, {
      letGo: (of, ids): Promise<boolean> => {
        letGone.push(...ids.map((id) => `${of} ${id}`))
        return Promise.resolve(true)
      },
      ready: beforeStudio,
      heldBack,
    })
    expect(letGone).toEqual(["rust-round r1"])
    expect([...heldBack]).toEqual([["s1", "unready"]])
    expect(p.current().refused).toEqual([])
  })

  it("holds back, for the rest of the launch, a note home deleted for good whose let-go failed", async () => {
    const p = port([note("t1", "studio")])
    const heldBack: DeletedPort["heldBack"] = new Map()
    const asked: Array<string> = []
    const letGo = (
      _of: VoiceOf,
      ids: ReadonlyArray<string>
    ): Promise<boolean> => {
      asked.push(...ids)
      return Promise.resolve(false)
    }
    const first = home(() => deletedForGood)
    await exchange(p, first.send, { letGo, ready: allReady, heldBack })
    const again = home(() => deletedForGood)
    await exchange(p, again.send, { letGo, ready: allReady, heldBack })
    expect(first.sent).toHaveLength(1)
    expect(again.sent).toEqual([])
    expect(asked).toEqual(["t1"])
    expect(p.current().refused).toEqual([])
  })
})
