/**
 * @vitest-environment node
 *
 * IA2: home answers `deleted_for_good` both for a take the owner deleted and
 * for one whose recording alone it let go of as an interview week closed. The
 * phone's copy of either goes, each as what became of it (C2920).
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { createTurns } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import { letGoRefused } from "@/lib/home-link/went-at-close"
import { exchangeVoice } from "@/lib/voice-home/home"
import type { NoteAnswered, VoiceOf, VoiceOut } from "@/lib/voice-home/model"
import { INITIAL_VOICE_HOME, VOICE_OFS } from "@/lib/voice-home/model"

const listed = (...notes: ReadonlyArray<unknown>): HomeAnswer => ({
  status: 200,
  body: JSON.stringify({ kinds: [], weeks: [], notes }),
})

/** One run of the lane with a take home refuses as deleted for good. */
async function run(
  of: VoiceOf,
  kept: HomeAnswer,
  goes = true
): Promise<{
  gone: Array<string>
  went: Array<string>
  settled: Array<string>
  heldBack: ReadonlyArray<string>
  asked: ReadonlyArray<string>
}> {
  const gone: Array<string> = []
  const went: Array<string> = []
  const settled: Array<string> = []
  const asked: Array<string> = []
  const heldBack = new Map<string, "unready" | "failed">()
  const note: VoiceOut = {
    id: "t1",
    of,
    ref: "2026-w47:conflict",
    at: "2026-11-18T18:00:00.000Z",
    contentType: "audio/webm",
  }
  const send: HomeCall = (method, path) => {
    if (method === "GET") {
      asked.push(path)
      return Promise.resolve(kept)
    }
    return Promise.resolve({
      status: 409,
      body: JSON.stringify({ error: { code: "deleted_for_good" } }),
    })
  }
  const answers: Array<NoteAnswered> = []
  await exchangeVoice(
    {
      state: () => ({ ...INITIAL_VOICE_HOME, waiting: [note] }),
      audio: () => Promise.resolve(new Blob(["a"])),
      turns: createTurns(Infinity),
      encode: () => Promise.resolve({ base64: "", sha256: "s" }),
      answered: (answer) => {
        answers.push(answer)
      },
    },
    send,
    {
      letGo: (kind, refused) =>
        letGoRefused(
          send,
          {
            letGo: (_of, ids) => {
              gone.push(...ids)
              return Promise.resolve(true)
            },
            letGoWent: (ids) => {
              went.push(...ids)
              return Promise.resolve(goes)
            },
            settle: (ids) => {
              settled.push(...ids)
            },
          },
          kind,
          refused
        ),
      ready: () => true,
      note: () => undefined,
      heldBack,
    },
    "p1",
    { own: () => Promise.resolve(null), home: () => Promise.resolve(false) },
    { at: () => null, taken: () => true }
  )
  expect(answers).toEqual([])
  return { gone, went, settled, heldBack: [...heldBack.keys()], asked }
}

const WENT = { id: "t1", recordingLetGoAt: "2026-11-23T08:00:00.000Z" }

describe("IA2: an interview take home refuses as deleted for good", () => {
  it("lets its audio go, not said deleted, and is sent no more, when home let only its recording go", async () => {
    expect(await run("interview", listed(WENT))).toEqual({
      gone: [],
      went: ["t1"],
      settled: ["t1"],
      heldBack: [],
      asked: ["/voice-notes/kept?of=interview&note=t1"],
    })
  })

  it("waits for another launch, the run going on, when its audio couldn't go", async () => {
    expect(await run("interview", listed(WENT), false)).toMatchObject({
      went: ["t1"],
      settled: [],
      heldBack: ["t1"],
    })
  })

  it("goes when home doesn't name it: the owner deleted it", async () => {
    expect(
      await run("interview", listed({ ...WENT, id: "another" }))
    ).toMatchObject({ gone: ["t1"], went: [], settled: [], heldBack: [] })
  })

  it.each([
    ["names it as there", listed({ id: "t1", recordingLetGoAt: null })],
    ["names it without saying", listed({ id: "t1" })],
    ["lists nothing this phone can read", { status: 200, body: "{}" }],
    ["refuses", { status: 500, body: "" }],
    ["is busy", { status: 429, body: "" }],
  ])("stays and waits for another launch when home %s", async (_why, kept) => {
    expect(await run("interview", kept)).toMatchObject({
      gone: [],
      went: [],
      settled: [],
      heldBack: ["t1"],
    })
  })

  it.each(VOICE_OFS.filter((of) => of !== "interview"))(
    "asks nothing for a %s note, which home only refuses once deleted",
    async (of) => {
      expect(await run(of, listed(WENT))).toEqual({
        gone: ["t1"],
        went: [],
        settled: [],
        heldBack: [],
        asked: [],
      })
    }
  )
})
