/**
 * @vitest-environment node
 *
 * Studio's videos kept for home to make (ST33, `../videos`): one `PUT
 * /studio/videos/:video/queued/:rev` of each that home doesn't hold, its DNA
 * as the body, each answer home can give read as its handler means it, then
 * home's list read for where each stands; and Finish's port over it
 * (`../studio-videos`), in the person's terms.
 */
import type { HomeCall } from "@some-ui/core-utils"
import { reportFailure } from "@some-ui/intent-kit"
import type { StudioKeeping, VideoForHome } from "@some-ui/soundbites"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Pairing } from "@/lib/home-link/model"
import { READING, UNPAIRED } from "@/lib/home-link/model"
import {
  phoneVideos,
  sendVideos,
  videoAnswers,
  videoHanded,
  videosListed,
  videosMoved,
  videosCounts,
} from "@/lib/home-link/videos"
import { FRESH_MS } from "@/lib/pull-refresh/policy"
import { keepStudio } from "@/lib/studio-keeping"

/** A pairing by its id (#3152's union). */
const pairedAs = (id: string): Pairing => ({ kind: "paired", id })

vi.mock("@some-ui/intent-kit", async (actual) => ({
  ...(await actual<object>()),
  reportFailure: vi.fn(),
}))

function video(
  name: string,
  rev = 1,
  body = `{"video":"${name}"}`,
  gone: ReadonlyArray<string> = []
): VideoForHome {
  return {
    key: `${name}/${String(rev)}`,
    video: name,
    rev,
    queuedAt: "2026-11-05T17:02:11.123Z",
    body,
    gone,
  }
}

let kept: ReadonlyArray<VideoForHome> = []
const studio: StudioKeeping = {
  store: {
    list: () => Promise.resolve([]),
    audio: () => Promise.resolve(null),
    friction: () => Promise.resolve([]),
    letGoFriction: () => Promise.resolve(),
    subscribe: () => (): void => undefined,
  },
  timeLog: () => [],
  notesForHome: () => [],
  letGoHeldTakes: () => Promise.resolve(0),
  letGoDeletedTakes: () => Promise.resolve(true),
  letGo: () => null,
  keeps: () => undefined,
  atHome: (): void => undefined,
  waitingIds: () => [],
  letGoOnDrive: () => Promise.resolve(0),
  sittingKey: () => "s",
  videosForHome: () => kept,
}
keepStudio(studio)

/** Home's answer to one request, by its path. */
type Answer = { readonly status: number; readonly body?: unknown }

const LIST: Answer = {
  status: 200,
  body: {
    videos: [
      {
        video: "w3",
        rev: 1,
        title: "Weekly",
        queuedAt: "2026-11-05T17:02:11.123Z",
        storedAt: "2026-11-05T17:05:00.000Z",
        stage: "queued",
      },
      {
        video: "w/4",
        rev: 2,
        title: "Weekly",
        queuedAt: "2026-11-05T17:02:11.123Z",
        storedAt: "2026-11-06T08:00:00.000Z",
        stage: "filled",
      },
    ],
  },
}

/** Home, answering by path: kept (`added`) and the list above by default. */
function home(
  answers: Readonly<Record<string, Answer>>,
  sent: Array<[string, string, unknown]>
): HomeCall {
  return (method, path, body) => {
    sent.push([method, path, body])
    const answer =
      answers[path] ??
      (method === "GET" ? LIST : { status: 200, body: { change: "added" } })
    return Promise.resolve({
      status: answer.status,
      body: JSON.stringify(answer.body ?? {}),
    })
  }
}

/** Home's refusal of takes it doesn't hold, as `PUT /ideas/:id` gives it too. */
const missing = (notes: ReadonlyArray<string>): Answer => ({
  status: 409,
  body: { error: { code: "conflict", details: { notes } } },
})

// Each test, and each run in one, comes a while after the last but where it says not.
let now = Date.now()
const later = (): void => {
  now += FRESH_MS
  vi.spyOn(Date, "now").mockReturnValue(now)
}
beforeEach(later)

describe("Studio's videos made on home (ST33)", () => {
  it("puts each video home doesn't hold, its DNA as the body, then reads where each stands", async () => {
    const storage = memoryStorage()
    kept = [video("w3"), video("w/4", 2)]
    const sent: Array<[string, string, unknown]> = []
    const moved = vi.fn()
    const stop = videosMoved.subscribe(moved)
    expect(
      await sendVideos(phoneVideos(storage, "p1"), home({}, sent))
    ).toEqual({ kind: "synced" })
    stop()
    expect(sent).toEqual([
      ["PUT", "/studio/videos/w3/queued/1", '{"video":"w3"}'],
      ["PUT", "/studio/videos/w%2F4/queued/2", '{"video":"w/4"}'],
      ["GET", "/studio/videos", undefined],
    ])
    expect(moved).toHaveBeenCalled()
    expect(videoAnswers(storage, pairedAs("p1"))).toEqual({
      "w3/1": { kind: "held" },
      "w/4/2": { kind: "held" },
    })
    expect(videosCounts(storage, pairedAs("p1")).waiting).toBe(0)
    // A stage this version can't name is shown, as one it can't name yet.
    expect(videosListed(pairedAs("p1"))).toEqual({
      "w3/1": { storedAt: "2026-11-05T17:05:00.000Z", stage: "queued" },
      "w/4/2": { storedAt: "2026-11-06T08:00:00.000Z", stage: "other" },
    })
    expect(videosListed(pairedAs("p2"))).toEqual({})

    // Moments after, nothing is asked (#4572), but under another pairing.
    const again: Array<[string, string, unknown]> = []
    await sendVideos(phoneVideos(storage, "p1"), home({}, again))
    expect(again).toEqual([])
    later()
    await sendVideos(phoneVideos(storage, "p1"), home({}, again))
    expect(again).toEqual([["GET", "/studio/videos", undefined]])
    // One more kept since is not in the list read before it.
    kept = [...kept, video("w5")]
    again.length = 0
    await sendVideos(phoneVideos(storage, "p1"), home({}, again))
    expect(again.map(([method]) => method)).toEqual(["PUT", "GET"])
    kept = [video("w3"), video("w/4", 2)]
    await phoneVideos(storage, "p1").going()
    // Under another pairing, every one goes; unpaired, every one waits.
    expect(videosCounts(storage, pairedAs("p2")).waiting).toBe(2)
    expect(videosCounts(storage, UNPAIRED).waiting).toBe(2)
    expect(videoAnswers(storage, UNPAIRED)).toEqual({})
    // While the record is read, nothing is known held either (#3152).
    expect(videosCounts(storage, READING).waiting).toBe(2)
    expect(videoAnswers(storage, READING)).toEqual({})
  })

  it("names the takes home doesn't hold yet, and sends the video again on the next run", async () => {
    const storage = memoryStorage()
    kept = [video("w3")]
    await sendVideos(
      phoneVideos(storage, "p1"),
      home({ "/studio/videos/w3/queued/1": missing(["t-open", "t-close"]) }, [])
    )
    expect(videoAnswers(storage, pairedAs("p1"))).toEqual({
      "w3/1": { kind: "missing", notes: ["t-open", "t-close"] },
    })
    expect(videosCounts(storage, pairedAs("p1")).waiting).toBe(1)
    const again: Array<[string, string, unknown]> = []
    await sendVideos(phoneVideos(storage, "p1"), home({}, again))
    expect(again.map(([method]) => method)).toEqual(["PUT", "GET"])
    expect(videoAnswers(storage, pairedAs("p1"))).toEqual({
      "w3/1": { kind: "held" },
    })
  })

  it("stops sending a video whose missing takes home deleted for good, and counts it as one home didn't take, waiting no more (WOR1)", async () => {
    const storage = memoryStorage()
    kept = [video("w6", 1, '{"video":"w6"}', ["t-close"])]
    await sendVideos(
      phoneVideos(storage, "p1"),
      home({ "/studio/videos/w6/queued/1": missing(["t-close"]) }, [])
    )
    expect(videoAnswers(storage, pairedAs("p1"))).toEqual({
      "w6/1": { kind: "missing", notes: ["t-close"] },
    })
    expect(videosCounts(storage, pairedAs("p1"))).toEqual({
      held: 0,
      waiting: 0,
      refused: 1,
      since: [],
    })
    later()
    const again: Array<[string, string, unknown]> = []
    await sendVideos(phoneVideos(storage, "p1"), home({}, again))
    expect(again.map(([method]) => method)).toEqual(["GET"])
    // Finished again without that take, and held: the first is missed no more.
    kept = [...kept, video("w6", 2, '{"video":"w6","rev":2}')]
    await sendVideos(phoneVideos(storage, "p1"), home({}, []))
    expect(videosCounts(storage, pairedAs("p1"))).toEqual({
      held: 1,
      waiting: 0,
      refused: 0,
      since: [],
    })
    // A version finished after the one home holds, and refused: that one is missed.
    kept = [...kept, video("w6", 3, '{"video":"w6","rev":3}')]
    await sendVideos(
      phoneVideos(storage, "p1"),
      home({ "/studio/videos/w6/queued/3": { status: 422 } }, [])
    )
    expect(videosCounts(storage, pairedAs("p1"))).toEqual({
      held: 1,
      waiting: 0,
      refused: 1,
      since: [],
    })
    // Nor is a refused one missed once a later one is home's.
    kept = [...kept, video("w6", 4, '{"video":"w6","rev":4}')]
    await sendVideos(phoneVideos(storage, "p1"), home({}, []))
    expect(videosCounts(storage, pairedAs("p1"))).toEqual({
      held: 2,
      waiting: 0,
      refused: 0,
      since: [],
    })
    // A take still to come, beside the one deleted: it goes again.
    kept = [video("w7", 1, '{"video":"w7"}', ["t-close"])]
    await sendVideos(
      phoneVideos(storage, "p1"),
      home({ "/studio/videos/w7/queued/1": missing(["t-close", "t-open"]) }, [])
    )
    expect(videosCounts(storage, pairedAs("p1")).waiting).toBe(1)
  })

  it("keeps a refused video on the phone, says so as a fault, and offers it again only once its body changes", async () => {
    vi.mocked(reportFailure).mockClear()
    const storage = memoryStorage()
    kept = [video("w3"), video("w4"), video("w5")]
    await sendVideos(
      phoneVideos(storage, "p1"),
      home(
        {
          // Other bytes under a revision home holds: a 409 naming no notes.
          "/studio/videos/w3/queued/1": {
            status: 409,
            body: { error: { code: "conflict" } },
          },
          // A body home can't read as a DNA, whatever its details name.
          "/studio/videos/w4/queued/1": { status: 422 },
          "/studio/videos/w5/queued/1": {
            status: 422,
            body: {
              error: { code: "unprocessable", details: { notes: ["x"] } },
            },
          },
        },
        []
      )
    )
    expect(vi.mocked(reportFailure)).toHaveBeenCalledTimes(3)
    expect(videoAnswers(storage, pairedAs("p1"))).toEqual({
      "w3/1": { kind: "refused" },
      "w4/1": { kind: "refused" },
      "w5/1": { kind: "refused" },
    })
    expect(videosCounts(storage, pairedAs("p1")).waiting).toBe(0)
    kept = [
      video("w3", 1, '{"video":"w3","again":true}'),
      video("w4"),
      video("w5"),
    ]
    const again: Array<[string, string, unknown]> = []
    await sendVideos(phoneVideos(storage, "p1"), home({}, again))
    expect(again.map(([, path]) => path)).toEqual([
      "/studio/videos/w3/queued/1",
      "/studio/videos",
    ])
  })

  it("stops at a home that keeps no videos yet, saying so once a launch, and at one that forgot this phone", async () => {
    vi.mocked(reportFailure).mockClear()
    const storage = memoryStorage()
    kept = [video("w3"), video("w4")]
    const sent: Array<[string, string, unknown]> = []
    const older = home({ "/studio/videos/w3/queued/1": { status: 404 } }, sent)
    expect(await sendVideos(phoneVideos(storage, "p1"), older)).toEqual({
      kind: "synced",
    })
    await sendVideos(phoneVideos(storage, "p1"), older)
    expect(sent.map(([method]) => method)).toEqual(["PUT", "PUT"])
    expect(vi.mocked(reportFailure)).toHaveBeenCalledTimes(1)
    expect(videosCounts(storage, pairedAs("p1")).waiting).toBe(2)
    expect(
      await sendVideos(
        phoneVideos(storage, "p1"),
        home({ "/studio/videos/w3/queued/1": { status: 401 } }, [])
      )
    ).toEqual({ kind: "forgotten" })
    expect(
      (
        await sendVideos(
          phoneVideos(storage, "p1"),
          home({ "/studio/videos/w3/queued/1": { status: 503 } }, [])
        )
      ).kind
    ).toBe("failed")
    // Only the one home failed at still waits (ITEM1).
    expect(videosCounts(storage, pairedAs("p1")).waiting).toBe(1)
  })

  it("STEP1: reads where each video stands though home fails at one, and still ends failed", async () => {
    kept = [video("w3")]
    const sent: Array<[string, string, unknown]> = []
    const ended = await sendVideos(
      phoneVideos(memoryStorage(), "p1"),
      home({ "/studio/videos/w3/queued/1": { status: 500 } }, sent)
    )
    expect(ended.kind).toBe("failed")
    expect(sent.at(-1)?.slice(0, 2)).toEqual(["GET", "/studio/videos"])
  })

  it("ends the run on a list it can't read, and says nothing of a home with no list", async () => {
    const storage = memoryStorage()
    kept = [video("w5")]
    expect(
      (
        await sendVideos(
          phoneVideos(storage, "p9"),
          home({ "/studio/videos": { status: 200, body: { videos: 3 } } }, [])
        )
      ).kind
    ).toBe("failed")
    expect(
      await sendVideos(
        phoneVideos(storage, "p9"),
        home({ "/studio/videos": { status: 404 } }, [])
      )
    ).toEqual({ kind: "synced" })
    expect(videosListed(pairedAs("p9"))).toEqual({})
  })

  it("counts a video Finish hands over as waiting at once, before the lane reads the projects", () => {
    const storage = memoryStorage()
    kept = []
    const before = videosCounts(storage, pairedAs("p7")).waiting
    const moved = vi.fn()
    const stop = videosMoved.subscribe(moved)
    videoHanded(video("new-one"))
    videoHanded(video("new-one"))
    stop()
    expect(moved).toHaveBeenCalledTimes(1)
    expect(videosCounts(storage, pairedAs("p7")).waiting).toBe(before + 1)
  })

  it("says what home answered for a video kept on an earlier launch once Studio is handed in, before any run", async () => {
    // An earlier launch: home held w3, and nothing has run since.
    const storage = memoryStorage()
    kept = [video("w3")]
    await sendVideos(phoneVideos(storage, "p1"), home({}, []))
    vi.resetModules()
    const fresh = await import("@/lib/home-link/videos")
    const keeping = await import("@/lib/studio-keeping")
    expect(fresh.videoAnswers(storage, pairedAs("p1"))).toEqual({})
    const moved = vi.fn()
    fresh.videosMoved.subscribe(moved)
    keeping.keepStudio(studio)
    await vi.waitFor(() => {
      expect(fresh.videoAnswers(storage, pairedAs("p1"))).toEqual({
        "w3/1": { kind: "held" },
      })
    })
    expect(moved).toHaveBeenCalled()
    expect(fresh.videosCounts(storage, pairedAs("p1")).waiting).toBe(0)
  })
})
