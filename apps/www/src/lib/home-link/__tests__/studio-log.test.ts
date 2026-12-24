/**
 * @vitest-environment jsdom
 *
 * SFL1 (#4276): an answer to how a Studio sitting went leaves the phone once
 * home gives that very answer back, while the phone is still paired with that
 * home, and never otherwise.
 */
import { noAnswer } from "@/test-support/no-answer"
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { canonicalJson, isRecord, jsonOf } from "@some-ui/core-utils"
import type { Friction, Project, StudioKeeping } from "@some-ui/soundbites"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { studioGoing } from "@/lib/home-link/going"
import type { LogReport } from "@/lib/home-link/leetype-log"
import { emptyLogReport } from "@/lib/home-link/leetype-log"
import { readSent, rememberSent } from "@/lib/home-link/sent"
import { sendStudio } from "@/lib/home-link/studio-log"

const app = vi.hoisted((): { studio: unknown; pairing: string | null } => ({
  studio: null,
  pairing: null,
}))
vi.mock("@/lib/studio-keeping", () => ({
  studioKeeping: (): unknown => app.studio,
}))
vi.mock("@/lib/home-link/index", async (actual) => ({
  ...(await actual<object>()),
  pairing: (): unknown =>
    app.pairing === null
      ? { kind: "unpaired" }
      : { kind: "paired", id: app.pairing },
}))
vi.mock("@some-ui/intent-kit", async (actual) => ({
  ...(await actual<object>()),
  reportFailure: vi.fn(),
}))

const HOME = "home-a"
const AT = "2026-12-24T10:20:00.000Z"

const PROJECT: Project = {
  schema: "some-ui.studio-project/1",
  id: "p1",
  revisions: [],
  notes: [],
  takes: [],
  chosen: {},
  sittings: ["k1", "k2"].map((id) => ({
    id,
    openedAt: "2026-12-24T10:00:00.000Z",
    closedAt: AT,
    done: "",
    next: "",
    shot: null,
  })),
}

const answered = (sitting: string, over: Partial<Friction> = {}): Friction => ({
  project: "p1",
  sitting,
  shot: null,
  at: AT,
  went: "smooth",
  gotInTheWay: null,
  ...over,
})

/** As paulgsc/server answers: what neither says is null, `voice` always. */
const giving =
  (over: Record<string, unknown> = {}, status = 200): HomeCall =>
  (_method, _path, body) => {
    const sent = jsonOf(typeof body === "string" ? body : "")
    return Promise.resolve({
      status,
      body: JSON.stringify({
        change: "added",
        report: {
          cause: null,
          shot: null,
          voice: null,
          ...(isRecord(sent) ? sent : {}),
          ...over,
        },
      }),
    })
  }
const saying =
  (answer: HomeAnswer): HomeCall =>
  () =>
    Promise.resolve(answer)

/**
 * Studio's store as far as its answers go: the phone's own is soundbites',
 * which only its phone build may load; what it leaves in a let go answer's
 * place is its own test's (`lib/project/__tests__/store.test.ts`).
 */
function answersStore(kept: ReadonlyArray<Friction>): {
  readonly store: StudioKeeping["store"]
  readonly left: () => ReadonlyArray<string>
  readonly keep: (kept: ReadonlyArray<Friction>) => void
} {
  let answers = kept
  return {
    left: () => answers.map(({ sitting }) => sitting),
    keep: (next): void => {
      answers = next
    },
    store: {
      list: () => Promise.resolve([PROJECT]),
      audio: () => Promise.resolve(null),
      friction: () => Promise.resolve([...answers]),
      letGoFriction: (gone): Promise<void> => {
        const ids = new Set(gone.map((each) => canonicalJson(each)))
        answers = answers.filter((each) => !ids.has(canonicalJson(each)))
        return Promise.resolve()
      },
      subscribe: () => (): void => undefined,
    },
  }
}

const K1 = answered("k1")
const K2 = answered("k2", { went: "snags", gotInTheWay: "the mic", shot: "s3" })

let memory: ReturnType<typeof answersStore>
let storage: ReturnType<typeof memoryStorage>

/** One run's Studio part, under home A's pairing. */
async function run(send: HomeCall): Promise<LogReport> {
  const report = emptyLogReport()
  await sendStudio(
    await studioGoing(HOME, storage),
    send,
    report,
    () => undefined,
    { took: () => false, take: () => undefined, forget: () => undefined }
  )
  return report
}

/** Hands Studio's store in, keeping `kept`. */
function keeping(kept: ReadonlyArray<Friction>): void {
  memory = answersStore(kept)
  const studio: Pick<StudioKeeping, "store" | "timeLog" | "sittingKey"> = {
    store: memory.store,
    timeLog: () => [],
    sittingKey: ({ id }) => id,
  }
  app.studio = studio
}

beforeEach(() => {
  app.pairing = HOME
  storage = memoryStorage()
  keeping([K1, K2])
})

describe("SFL1: an answer to how a sitting went", () => {
  it("leaves once home gives it back as it was sent", async () => {
    expect(await run(giving())).toMatchObject({ held: 2, differs: 0 })
    expect(memory.left()).toEqual([])
    // Nothing is left to send.
    expect((await studioGoing(HOME, storage)).reports).toEqual([])
  })

  it("leaves, sent once more, when an earlier build had only noted it as held", async () => {
    const { reports } = await studioGoing(HOME, storage)
    rememberSent(storage, readSent(storage, HOME), {
      studio: Object.fromEntries(
        reports.map((each) => [`report:${each.id}`, canonicalJson(each)])
      ),
    })
    const send = vi.fn(giving())
    await run(send)
    expect(send).toHaveBeenCalledTimes(2)
    expect(memory.left()).toEqual([])
  })

  it.each<{ what: string; send: HomeCall }>([
    { what: "gives another answer back", send: giving({ how: "rough" }) },
    { what: "gives another sitting's back", send: giving({ sitting: "k9" }) },
    { what: "gives a cause nobody sent", send: giving({ cause: "x" }) },
    { what: "names a voice note nobody sent", send: giving({ voice: "v" }) },
    {
      what: "says only that it was kept",
      send: saying({ status: 200, body: '{"change":"unchanged"}' }),
    },
    { what: "can't be read", send: saying({ status: 200, body: "<html>" }) },
    { what: "holds another under its id", send: giving({}, 409) },
    { what: "refuses it", send: giving({}, 422) },
    { what: "fails", send: giving({}, 503) },
    { what: "no longer knows this phone", send: giving({}, 401) },
    { what: "is busy", send: giving({}, 429) },
  ])("stays when home $what", async ({ send }) => {
    await run(send)
    expect(memory.left()).toEqual(["k1", "k2"])
  })

  it.each(["home-b", null])(
    "stays when the phone is paired with %s by the time home gives it back (HP1)",
    async (now) => {
      const give = giving()
      await run((...call) => {
        app.pairing = now
        return give(...call)
      })
      expect(memory.left()).toEqual(["k1", "k2"])
    }
  )

  it.each<{ how: string; next: HomeCall }>([
    { how: "is busy", next: giving({}, 429) },
    {
      how: "doesn't answer",
      next: (): Promise<never> => Promise.reject(noAnswer()),
    },
    {
      how: "can't be asked for this phone's own fault",
      next: (): Promise<never> => Promise.reject(new Error("the keystore")),
    },
  ])(
    "leaves though the run ends as home $how at the next, which stays",
    async ({ next }) => {
      const give = giving()
      let asked = 0
      // Ignored: a fault on this phone is the drain's to say.
      await run((...call) => {
        asked += 1
        return asked === 1 ? give(...call) : next(...call)
      }).catch(() => undefined)
      expect(asked).toBe(2)
      expect(memory.left()).toEqual(["k2"])
    }
  )

  it("stays when it was changed here after it was sent", async () => {
    const give = giving()
    const changed = { ...K1, went: "rough" as const }
    await run((...call) => {
      memory.keep([changed, K2])
      return give(...call)
    })
    expect(memory.left()).toEqual(["k1"])
  })

  it("stays, and goes again next run, when the phone couldn't let it go", async () => {
    vi.spyOn(memory.store, "letGoFriction").mockRejectedValueOnce(
      new Error("idb")
    )
    await run(giving())
    expect(memory.left()).toEqual(["k1", "k2"])
    await run(giving())
    expect(memory.left()).toEqual([])
  })

  it("stays, never sent, when its project no longer names its sitting", async () => {
    keeping([K1, K2, answered("k9")])
    const paths: Array<string> = []
    const give = giving()
    await run((method, path, body) => {
      paths.push(path)
      return give(method, path, body)
    })
    expect(paths).toEqual(["/studio/friction/k1", "/studio/friction/k2"])
    expect(memory.left()).toEqual(["k9"])
  })
})
