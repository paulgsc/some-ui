import { canonicalJson, fingerprintOf, sha256Hex } from "@some-ui/core-utils"
import type { Session } from "@some-ui/rust-rounds"
import { keptRounds, LOG_SCHEMA, sittingItem } from "@some-ui/rust-rounds"
/**
 * What this phone sent and home's list lacks goes home again (LG2, #4277),
 * and nothing else does. The two together with their leaving, over random
 * orders, are `./sittings-random.test.ts`'s.
 */
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { expect, it, vi } from "vitest"

import type { Held } from "@/lib/home-link/home-copy"
import type { Listed } from "@/lib/home-link/listed-copy"
import { readSent, rememberSent } from "@/lib/home-link/sent"
import type { OfferPorts } from "@/lib/home-link/sittings-offer"
import { offerLost } from "@/lib/home-link/sittings-offer"
import type { Asked } from "@/lib/home-link/while-busy"

const reported = vi.hoisted(() => vi.fn())
vi.mock("@some-ui/intent-kit", async (original) => ({
  ...(await original<object>()),
  reportFailure: reported,
}))

const sitting = (id: string, cards = 2): Session => ({
  id,
  startedAt: "2026-12-20T09:00:00.000Z",
  cards: Array.from({ length: cards }, (_, n) => ({
    round: "indexing-01",
    card: `c${String(n)}`,
    at: new Date(Date.UTC(2026, 11, 20, 9, n)).toISOString(),
    picked: null,
    note: null,
    refines: null,
    skipped: false,
    rustc: null,
  })),
  pinned: [],
  fromMyDesk: [],
  tutorGuessedWrong: [],
})
const held = (session: Session): Held => ({ schema: LOG_SCHEMA, ...session })
const listed = async (session: Session): Promise<Listed> => ({
  id: session.id,
  mark: await sha256Hex(canonicalJson(held(session))),
  at: session.startedAt,
})

type World = {
  readonly storage: ReturnType<typeof memoryStorage>
  readonly offer: (
    all: ReadonlyArray<Listed>,
    over?: Partial<OfferPorts>
  ) => Promise<boolean>
  readonly log: () => ReadonlyArray<string>
  readonly sent: () => ReadonlyArray<string>
  readonly asked: Array<string>
  readonly adopted: Array<string>
}

/** A phone whose copy holds `copied`, having sent `sent`; home gives `atHome`. */
function world(
  copied: ReadonlyArray<Session>,
  sent: ReadonlyArray<Session> = copied,
  atHome: ReadonlyArray<Session> = []
): World {
  const storage = memoryStorage()
  rememberSent(storage, readSent(storage, "p1"), {
    roundLog: Object.fromEntries(
      sent.map((each) => [each.id, fingerprintOf(sittingItem(each).wire)])
    ),
  })
  const store = keptRounds(storage)
  const asked: Array<string> = []
  const adopted: Array<string> = []
  const askOne = (id: string): Promise<Asked> => {
    asked.push(id)
    const there = atHome.find((each) => each.id === id)
    return Promise.resolve({
      kind: "answered",
      answer:
        there === undefined
          ? { status: 500, body: "" }
          : { status: 200, body: canonicalJson(held(there)) },
    })
  }
  return {
    storage,
    asked,
    adopted,
    offer: (all, over = {}) =>
      offerLost(
        {
          storage,
          store,
          copied: () => copied.map(held),
          adopt: (records) => adopted.push(...records.map(({ id }) => id)),
          askOne,
          stands: () => true,
          ...over,
        },
        all,
        "p1"
      ),
    log: () => store.open().log.sessions.map(({ id }) => id),
    sent: () => Object.keys(readSent(storage, "p1").roundLog),
  }
}

it("puts back in the log, to be sent again, what home's list lacks, and nothing it has", async () => {
  const [lost, there] = [sitting("lost"), sitting("there")]
  const phone = world([lost, there])
  expect(await phone.offer([await listed(there)])).toBe(true)
  expect(phone.log()).toEqual(["lost"])
  expect(phone.sent()).toEqual(["there"])
  expect(phone.asked).toEqual([])
  // Once more: it is on its way, and nothing is offered twice.
  expect(await phone.offer([await listed(there)])).toBe(false)
  expect(phone.log()).toEqual(["lost"])
})

it("offers none that another phone made", async () => {
  const phone = world([sitting("theirs")], [])
  expect(await phone.offer([])).toBe(false)
  expect(phone.log()).toEqual([])
})

it("offers one still in the log again, without the copy", async () => {
  const one = sitting("one")
  const phone = world([], [one])
  phone.storage.setItem(
    "some-ui:rust-rounds.log",
    JSON.stringify({ schema: LOG_SCHEMA, sessions: [one] })
  )
  expect(await phone.offer([])).toBe(true)
  expect(phone.log()).toEqual(["one"])
  expect(phone.sent()).toEqual([])
})

it("keeps what it can no longer send as it was: home has it no more, nor the phone", async () => {
  const phone = world([], [sitting("gone")])
  expect(await phone.offer([])).toBe(false)
  expect(phone.sent()).toEqual(["gone"])
})

it("offers one home holds an earlier version of, never one home holds more of or another", async () => {
  const ours = sitting("one", 3)
  const other = { ...ours, startedAt: "2026-12-21T09:00:00.000Z" }
  for (const [there, isLost] of [
    [sitting("one", 1), true],
    [ours, false],
    [sitting("one", 4), false],
    [other, false],
  ] as const) {
    const phone = world([ours], [ours], [there])
    expect(await phone.offer([await listed(there)])).toBe(isLost)
    expect(phone.log()).toEqual(isLost ? ["one"] : [])
    expect(phone.asked).toEqual(there === ours ? [] : ["one"])
  }
  // And none while home doesn't give it.
  const phone = world([ours], [ours], [])
  expect(await phone.offer([await listed(sitting("one", 1))])).toBe(false)
  expect(phone.log()).toEqual([])
})

it("offers nothing once the pairing it was listed under has changed", async () => {
  const phone = world([sitting("one")])
  expect(await phone.offer([], { stands: () => false })).toBe(false)
  expect(phone.log()).toEqual([])
  expect(phone.sent()).toEqual(["one"])
})

it("waits its turn on a busy link", async () => {
  const ours = sitting("one", 3)
  const early = sitting("one", 1)
  const phone = world([ours], [ours])
  let asks = 0
  const done = phone.offer([await listed(early)], {
    askOne: (): Promise<Asked> => {
      asks += 1
      return Promise.resolve(
        asks < 3
          ? { kind: "busy" }
          : {
              kind: "answered",
              answer: { status: 200, body: canonicalJson(held(early)) },
            }
      )
    },
  })
  // In real time: the hash isn't on a fake clock.
  expect(await done).toBe(true)
  expect(asks).toBe(3)
})

it("leaves one that grew since it was sent to go by itself, asking nothing", async () => {
  const phone = world([], [sitting("one", 1)])
  phone.storage.setItem(
    "some-ui:rust-rounds.log",
    JSON.stringify({ schema: LOG_SCHEMA, sessions: [sitting("one", 2)] })
  )
  expect(await phone.offer([await listed(sitting("one", 1))])).toBe(false)
  expect(phone.asked).toEqual([])
  expect(phone.sent()).toEqual(["one"])
})

it("never forgets one this build can't put back", async () => {
  const [one, odd] = [sitting("one"), sitting("odd")]
  const phone = world([one, odd])
  const later = { ...held(odd), schema: "some-ui.rust-round-log/2" }
  rememberSent(phone.storage, readSent(phone.storage, "p1"), {
    roundLog: { odd: fingerprintOf(later) },
  })
  expect(await phone.offer([], { copied: () => [held(one), later] })).toBe(true)
  expect(phone.log()).toEqual(["one"])
  expect(phone.sent()).toEqual(["odd"])
})

it("stays forgotten when a run that began before ends after", async () => {
  const phone = world([sitting("one")])
  const began = readSent(phone.storage, "p1")
  expect(await phone.offer([])).toBe(true)
  rememberSent(phone.storage, began, { ideas: { i1: "held" } })
  expect(phone.sent()).toEqual([])
  expect(readSent(phone.storage, "p1").ideas).toEqual({ i1: "held" })
})

it("offers nothing, and says so to the native log, when it can't look", async () => {
  const phone = world([sitting("one")])
  expect(
    await phone.offer([], {
      stands: () => {
        throw new Error("no")
      },
    })
  ).toBe(false)
  expect(reported).toHaveBeenCalledOnce()
})

it("keeps it in the copy, still to be offered, on a phone with no room", async () => {
  const phone = world([sitting("one")])
  phone.storage.full = true
  expect(await phone.offer([])).toBe(false)
  expect(phone.adopted).toEqual(["one"])
  expect(phone.sent()).toEqual(["one"])
  phone.storage.full = false
  expect(await phone.offer([])).toBe(true)
})
