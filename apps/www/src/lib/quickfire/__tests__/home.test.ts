/**
 * @vitest-environment jsdom
 *
 * Quickfire with a home (QF2, #4471): this week's sets come to a phone, and
 * its picks leave it once home holds them and only then. The family: how home
 * answers each ask (as asked, unchanged, refused, a set it lacks, busy, no
 * longer knowing the phone, nothing), a pairing that ended under the run, and
 * two phones that pick on the same card in either order.
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import type { QuickfirePick } from "@some-ui/interview-week"
import { setIdOf } from "@some-ui/interview-week"
import { describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { askHeard } from "@/lib/home-link/heard"
import type { Pairing } from "@/lib/home-link/model"
import { hearReason, quickfireCopy } from "@/lib/home-link/quickfire-copy"
import { exchangeSets, pickPath, sendPicks } from "@/lib/quickfire/home"
import { broughtBack } from "@/lib/quickfire/moments"
import type { WithReasons } from "@/lib/quickfire/reasons"
import { withReasons } from "@/lib/quickfire/reasons"
import type { Quickfire } from "@/lib/quickfire/runtime"
import {
  createQuickfire,
  pickedOf,
  pickOn,
  saidForOf,
  setsAsked,
} from "@/lib/quickfire/runtime"
import type { QuickfireStore } from "@/lib/quickfire/store"
import { pickId, quickfireStore } from "@/lib/quickfire/store"

import { NOW, REACT, TYPESCRIPT } from "./fixture"

vi.mock("@/lib/home-link/heard", () => ({ askHeard: vi.fn() }))

const SET = TYPESCRIPT.id
const P1: Pairing = { kind: "paired", id: "p1" }

const ChoiceSchema = z.strictObject({ choice: z.string() })

type Home = {
  sets: Array<unknown>
  picks: Array<QuickfirePick>
  /** What it answers a pick in place of keeping it: a status, or nothing at all. */
  odd: number | "away" | null
  /** Its clock: a pick more than five minutes ahead of it is refused. */
  clock: number
  asked: Array<string>
  send: HomeCall
}

function homeWith(...sets: ReadonlyArray<unknown>): Home {
  const json = (status: number, body: unknown = {}): HomeAnswer => ({
    status,
    body: JSON.stringify(body),
  })
  const idOf = (set: unknown): string =>
    typeof set === "object" && set !== null && "id" in set ? String(set.id) : ""
  const home: Home = {
    sets: [...sets],
    picks: [],
    odd: null,
    clock: NOW,
    asked: [],
    send: (method, path, body): Promise<HomeAnswer> => {
      home.asked.push(`${method} ${path}`)
      const isAhead = (instant: string): boolean =>
        Date.parse(instant) > home.clock + 300_000
      const parts = path.split("/").map(decodeURIComponent)
      const id = parts.at(2)
      const what = parts.at(3)
      const card = parts.at(4)
      const at = parts.at(5)
      if (id === undefined) {
        return Promise.resolve(
          json(200, { sets: home.sets.map((set) => ({ id: idOf(set) })) })
        )
      }
      const set = home.sets.find((each) => idOf(each) === id)
      if (method === "GET" && what === undefined) {
        return Promise.resolve(set ? json(200, { id, set }) : json(404))
      }
      if (method === "GET") {
        const cards = ["q1", "q2"].map((each) => ({
          card: each,
          picks: home.picks
            .filter((p) => p.set === id && p.card === each)
            .sort((a, b) => Date.parse(a.at) - Date.parse(b.at)),
        }))
        return Promise.resolve(json(200, { set: id, cards }))
      }
      if (home.odd === "away") return Promise.reject(new Error("no answer"))
      if (home.odd !== null) return Promise.resolve(json(home.odd))
      if (!set || !card || !at) return Promise.resolve(json(404))
      if (isAhead(at)) return Promise.resolve(json(422))
      const { choice } = ChoiceSchema.parse(
        JSON.parse(typeof body === "string" ? body : "")
      )
      const same = home.picks.find(
        (p) => p.set === id && p.card === card && p.at === at
      )
      if (same) return Promise.resolve(json(same.choice === choice ? 200 : 409))
      home.picks.push({ set: id, card, choice, at })
      return Promise.resolve(json(201))
    },
  }
  return home
}

type Phone = {
  store: QuickfireStore
  quickfire: Quickfire
  refused: Set<string>
  pair: (pairing: Pairing) => void
  clock: (at: number) => void
  run: () => Promise<unknown>
  read: () => Promise<void>
  picked: () => string | null
  /** How many cards' picks are kept as home's, paired or not. */
  kept: () => number
  /** What went on the clipboard. */
  copied: Array<string>
  desk: WithReasons<FakeDesk>
}

type FakeDesk = Parameters<typeof withReasons>[0] & {
  /** The next take kept is refused by the phone, and held. */
  refuse: () => void
  /** The takes held are tried again, and kept as they were said. */
  tryAgain: () => void
}

/** The desk of reasons as `withReasons` reads it: a tap starts one, the next keeps it. */
function deskOf(now: () => number): FakeDesk {
  type FakeTake = { id: string; answers: string; recordedAt: string }
  const takes: Array<FakeTake> = []
  let heldBack: Array<FakeTake> = []
  let isRefusing = false
  let made = 0
  const listeners = new Set<() => void>()
  let answers: string | null = null
  const list = (take: FakeTake): void => {
    takes.push(take)
    for (const listener of listeners) listener()
  }
  return {
    pattern: {
      getSnapshot: () => ({ answers }),
      tap: (line): void => {
        if (answers === null) {
          answers = line
          return
        }
        const recordedAt = new Date(now()).toISOString()
        const take = { id: `t${made}`, answers, recordedAt }
        made += 1
        if (isRefusing) heldBack.push(take)
        else list(take)
        isRefusing = false
        answers = null
      },
    },
    getSnapshot: () => ({ takes }),
    refuse: (): void => {
      isRefusing = true
    },
    tryAgain: (): void => {
      const late = heldBack
      heldBack = []
      for (const take of late) list(take)
    },
    subscribe: (listener): (() => void) => {
      listeners.add(listener)
      return (): void => void listeners.delete(listener)
    },
  }
}

/** What home hears in any reason. */
const WORDS = "It resolves in order."

function phoneOn(home: Home, stands = (): boolean => true): Phone {
  const storage = inMemoryStorage()
  const store = quickfireStore(storage)
  const refused = new Set<string>()
  const watching = new Set<() => void>()
  const copied: Array<string> = []
  let pairing: Pairing = P1
  let now = NOW
  const copy = quickfireCopy({
    key: "copy",
    storage: () => storage,
    inFront: () => true,
    pairing: () => pairing,
    watchPairing: (listener) => {
      watching.add(listener)
      return (): void => void watching.delete(listener)
    },
    sets: (held) => setsAsked(store, held, now),
    ask: async (id) => ({
      kind: "answered",
      answer: await home.send("GET", `/quickfire-sets/${id}/record`),
    }),
  })
  const quickfire = createQuickfire({
    store,
    home: copy,
    hear: () => Promise.resolve(WORDS),
    write: (text) => {
      copied.push(text)
      return Promise.resolve()
    },
    now: () => now,
  })
  return {
    store,
    quickfire,
    refused,
    copied,
    desk: withReasons(
      deskOf(() => now),
      store,
      () => now
    ),
    pair: (next): void => {
      pairing = next
      for (const listener of watching) listener()
    },
    clock: (at): void => {
      now = at
    },
    run: async (): Promise<unknown> => {
      await exchangeSets(store, home.send, now, "p1", () => undefined)
      quickfire.refresh()
      const ended = await sendPicks(
        {
          store,
          home: copy.held,
          now: () => now,
          stands,
          holds: copy.adopt,
          untaken: (pick, status) => {
            if (status !== 404) refused.add(pickId(pick))
          },
        },
        home.send
      )
      quickfire.refresh()
      return ended
    },
    read: async (): Promise<void> => {
      await copy.refresh()
      quickfire.refresh()
    },
    kept: copy.kept,
    picked: () => pickedOf(quickfire.getSnapshot().picks, SET, "q1"),
  }
}

/** A reason said on q1 of `phone`, with `during` as it is being said; its take. */
const sayOn = async (
  phone: Phone,
  during: () => Promise<void> = () => Promise.resolve()
): Promise<string> => {
  const tap = (): void =>
    phone.desk.say(
      `${SET}:q1`,
      null,
      pickOn(phone.quickfire.getSnapshot().picks, `${SET}:q1`)
    )
  tap()
  await during()
  tap()
  phone.quickfire.refresh()
  const take = phone.desk.getSnapshot().takes.at(-1)?.id ?? ""
  phone.quickfire.hear(take)
  await Promise.resolve()
  return take
}

describe("this week's sets", () => {
  it("come from home once each, and no other week's", async () => {
    const past = { ...REACT, id: "2027-w01-react" }
    const home = homeWith(TYPESCRIPT, REACT, past)
    const phone = phoneOn(home)
    await phone.run()
    await phone.run()
    expect(phone.store.sets()).toEqual([TYPESCRIPT, REACT])
    expect(home.asked.filter((ask) => ask.endsWith(SET))).toHaveLength(1)
    expect(home.asked.some((ask) => ask.includes(past.id))).toBe(false)
  })

  it("are refused when one says which choice is right, and asked for no more", async () => {
    const home = homeWith({ ...REACT, id: "2027-w02-rust", right: "A" })
    const phone = phoneOn(home)
    await phone.run()
    await phone.run()
    expect(phone.store.sets()).toEqual([])
    expect(home.asked.filter((ask) => ask.endsWith("rust"))).toHaveLength(1)
  })

  it("answered long ago are asked for again only as they are opened", async () => {
    const later = { ...REACT, id: `${REACT.id}-2` }
    const home = homeWith(REACT, later)
    const phone = phoneOn(home)
    await phone.run()
    phone.quickfire.pick(REACT.id, "q1", "A")
    phone.quickfire.pick(later.id, "q1", "A")
    await phone.run()
    home.asked.length = 0
    await phone.read()
    expect(home.asked).toEqual([`GET /quickfire-sets/${later.id}/record`])
    // The other phone changes its mind on the first round.
    home.picks.push({
      set: REACT.id,
      card: "q1",
      choice: "B",
      at: new Date(NOW + 60_000).toISOString(),
    })
    phone.quickfire.opened(REACT.id)
    await phone.read()
    phone.quickfire.refresh()
    const { picks } = phone.quickfire.getSnapshot()
    expect(pickedOf(picks, REACT.id, "q1")).toBe("B")
    const both = [later.id, REACT.id].map(
      (id) => `GET /quickfire-sets/${id}/record`
    )
    // Every read asks for it while it is on screen, once each, and none after.
    home.asked.length = 0
    await phone.read()
    expect([...home.asked].sort()).toEqual([...both].sort())
    phone.quickfire.opened(null)
    home.asked.length = 0
    await phone.read()
    expect(home.asked).toEqual([both[0]])
    // Opening it is enough to ask.
    home.asked.length = 0
    phone.quickfire.opened(REACT.id)
    await vi.waitFor(() => expect(home.asked).toContain(both[1]))
    phone.quickfire.opened(null)
    await phone.read()
    // One the next read asks for anyway starts none of its own.
    home.asked.length = 0
    phone.quickfire.opened(later.id)
    await new Promise((resolve) => setTimeout(resolve))
    expect(home.asked).toEqual([])
    await phone.read()
    expect(home.asked).toEqual([both[0]])
  })

  it("are the newest forty, so a week of a round a day stays whole, the oldest leaving first", () => {
    const store = quickfireStore(inMemoryStorage())
    for (const [week, monday] of ["04", "11", "18", "25"].entries()) {
      for (const topic of ["react", "rust", "typescript"] as const) {
        const due = new Date(Date.UTC(2027, 0, Number(monday) + 6))
        const set = {
          ...REACT,
          topic,
          opens: `2027-01-${monday}T00:00:00-08:00`,
          due: `${due.toISOString().slice(0, 10)}T23:59:00-08:00`,
          cards: REACT.cards.map((card) => ({ ...card, subject: topic })),
        }
        for (const round of [1, 2, 3, 4, 5, 6, 7]) {
          const id = setIdOf(`2027-w0${week + 1}`, topic, round)
          expect(store.hold({ ...set, id })).toBe(true)
        }
      }
    }
    const ids = store.sets().map(({ id }) => id)
    expect(ids).toHaveLength(40)
    expect(ids.filter((id) => id.startsWith("2027-w04-"))).toHaveLength(21)
    expect(ids.filter((id) => /-w0[12]-/.test(id))).toEqual([])
  })
})

describe("a pick", () => {
  it("leaves this phone once home holds it, and still shows", async () => {
    const home = homeWith(TYPESCRIPT)
    const phone = phoneOn(home)
    await phone.run()
    phone.quickfire.pick(SET, "q1", "B")
    expect(phone.store.picks()).toHaveLength(1)
    await phone.run()
    expect(phone.store.picks()).toEqual([])
    expect(home.picks).toMatchObject([{ card: "q1", choice: "B" }])
    expect(phone.picked()).toBe("B")
  })

  it("leaves when home had it already", async () => {
    const home = homeWith(TYPESCRIPT)
    const phone = phoneOn(home)
    await phone.run()
    phone.quickfire.pick(SET, "q1", "B")
    home.picks.push(...phone.store.picks())
    await phone.run()
    expect(phone.store.picks()).toEqual([])
    expect(home.picks).toHaveLength(1)
  })

  it.each([404, 422, 500, 503, 401, "away"] as const)(
    "stays on this phone when home answers %s, and goes when it can",
    async (odd) => {
      const home = homeWith(TYPESCRIPT)
      const phone = phoneOn(home)
      await phone.run()
      phone.quickfire.pick(SET, "q1", "B")
      home.odd = odd
      await phone.run().catch(() => undefined)
      expect(phone.store.picks()).toHaveLength(1)
      expect(phone.picked()).toBe("B")
      expect(phone.refused.size).toBe(odd === 422 ? 1 : 0)
      home.odd = null
      await phone.run()
      expect(phone.store.picks()).toEqual([])
    }
  )

  /** Picks a letter on q1 as the clock says NOW and `seconds` more. */
  const pickAt = (phone: Phone, seconds: number, choice: string): void => {
    phone.clock(NOW + seconds * 1000)
    phone.quickfire.pick(SET, "q1", choice)
  }
  const letters = (home: Home): ReadonlyArray<string> =>
    [...home.picks]
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
      .map(({ choice }) => choice)

  // The first two are made with the clock so many seconds fast, and the third
  // with it right: past what home takes, within it, or one of each.
  it.each([
    [3600, 3630],
    [120, 150],
    [290, 310],
    [0, 3600],
  ])(
    "made while the clock ran %s and %s seconds fast goes, its order and its reason kept",
    async (first, second) => {
      const home = homeWith(TYPESCRIPT)
      const phone = phoneOn(home)
      await phone.run()
      pickAt(phone, first, "A")
      pickAt(phone, second, "B")
      const take = await sayOn(phone)
      await phone.run()
      const most = Math.max(first, second)
      // Waiting, not lost, while the clock is as fast as it was.
      if (most > 300) expect(phone.store.picks()).not.toEqual([])
      pickAt(phone, 1, "C")
      await phone.run()
      await phone.run()
      expect(phone.store.picks()).toEqual([])
      expect(letters(home)).toEqual(["A", "B", "C"])
      await phone.read()
      expect(phone.picked()).toBe("C")
      const b = home.picks.find(({ choice }) => choice === "B")
      const note = phone.store.said().find((each) => each.take === take)
      expect(b && pickId(b)).toBe(note?.pick)
    }
  )

  it("brought back stays after the one before it, which hasn't gone yet", () => {
    const of = (choice: string, seconds: number): QuickfirePick => {
      const at = new Date(NOW + seconds * 1000).toISOString()
      return { set: SET, card: "q1", choice, at }
    }
    const [a, b] = [of("A", 100), of("B", 400)]
    expect([...broughtBack([a, b], [], b, NOW)]).toEqual([
      [pickId(b), new Date(NOW + 100_001).toISOString()],
    ])
  })

  it("that home has though its answer was lost is sent as it was, and a newer one stands", async () => {
    const home = homeWith(TYPESCRIPT)
    const phone = phoneOn(home)
    await phone.run()
    pickAt(phone, 180, "B")
    home.picks.push(...phone.store.picks())
    pickAt(phone, 0, "C")
    await phone.run()
    await phone.read()
    expect(letters(home)).toEqual(["B", "C"])
    expect(phone.picked()).toBe("C")
  })

  it("made after another phone's stays after it, though this phone is paired again first", async () => {
    const home = homeWith(TYPESCRIPT)
    const phone = phoneOn(home)
    await phone.run()
    const at = new Date(NOW + 180_000).toISOString()
    home.picks.push({ set: SET, card: "q1", choice: "A", at })
    await phone.read()
    phone.quickfire.pick(SET, "q1", "B")
    phone.pair({ kind: "paired", id: "p2" })
    await phone.run()
    await phone.read()
    expect(letters(home)).toEqual(["A", "B"])
    expect(phone.picked()).toBe("B")
  })

  it.each([
    "by their own clocks",
    "both just past home's last, ahead of their clocks",
  ])(
    "made at the very instant of another phone's, %s, goes just after it, and stands",
    async (why) => {
      const home = homeWith(TYPESCRIPT)
      const [one, two] = [phoneOn(home), phoneOn(home)]
      await one.run()
      await two.run()
      if (why !== "by their own clocks") {
        const at = new Date(NOW + 60_000).toISOString()
        home.picks.push({ set: SET, card: "q1", choice: "D", at })
        await one.read()
        await two.read()
      }
      one.quickfire.pick(SET, "q1", "A")
      // Two picks in one millisecond: the second is stamped just past the first.
      two.quickfire.pick(SET, "q1", "B")
      two.quickfire.pick(SET, "q1", "C")
      await one.run()
      await two.run()
      expect(two.store.picks().map(({ choice }) => choice)).toEqual(["B", "C"])
      await two.run()
      expect(two.store.picks()).toEqual([])
      await one.read()
      await two.read()
      expect(one.picked()).toBe("C")
      expect(two.picked()).toBe("C")
      const made = home.picks.map(({ choice }) => choice)
      expect(made.slice(-3)).toEqual(["A", "B", "C"])
    }
  )

  it("keeps the reason being said for it when it is moved past another phone's", async () => {
    const home = homeWith(TYPESCRIPT)
    const phone = phoneOn(home)
    await phone.run()
    phone.quickfire.pick(SET, "q1", "A")
    const at = new Date(NOW).toISOString()
    home.picks.push({ set: SET, card: "q1", choice: "B", at })
    const take = await sayOn(phone, async () => {
      await phone.run()
      await phone.run()
    })
    expect(phone.store.picks()).toEqual([])
    await phone.read()
    expect(phone.picked()).toBe("A")
    phone.quickfire.copy(SET, "q1", take)
    expect(phone.copied.at(-1)).toContain(WORDS)
  })

  it("keeps its reason when picks a millisecond apart are moved twice as it is said", async () => {
    const home = homeWith(TYPESCRIPT)
    const phone = phoneOn(home)
    await phone.run()
    for (const choice of ["A", "B", "A"])
      phone.quickfire.pick(SET, "q1", choice)
    const theirs = (ms: number): void => {
      const at = new Date(NOW + ms).toISOString()
      home.picks.push({ set: SET, card: "q1", choice: "D", at })
    }
    const take = await sayOn(phone, async () => {
      theirs(0)
      await phone.run()
      theirs(1)
      await phone.run()
    })
    const last = phone.store.picks().at(-1)
    expect(last?.at).toBe(new Date(NOW + 4).toISOString())
    const note = phone.store.said().find((each) => each.take === take)
    expect(last && pickId(last)).toBe(note?.pick)
  })

  it("that fails holds back the later one on its card, and they land in order", async () => {
    const home = homeWith(TYPESCRIPT)
    const phone = phoneOn(home)
    await phone.run()
    phone.quickfire.pick(SET, "q1", "A")
    phone.quickfire.pick(SET, "q1", "B")
    phone.quickfire.pick(SET, "q2", "C")
    const at = new Date(NOW).toISOString()
    home.picks.push({ set: SET, card: "q1", choice: "D", at })
    const { send } = home
    let hasFailed = false
    home.send = (method, path, body): Promise<HomeAnswer> => {
      if (method !== "PUT" || hasFailed) return send(method, path, body)
      hasFailed = true
      return Promise.resolve({ status: 500, body: "{}" })
    }
    await phone.run()
    // The other card's goes all the same.
    expect(phone.store.picks().map(({ choice }) => choice)).toEqual(["A", "B"])
    await phone.run()
    await phone.run()
    expect(phone.store.picks()).toEqual([])
    const onQ1 = home.picks.filter(({ card }) => card === "q1")
    expect(onQ1.map(({ choice }) => choice)).toEqual(["D", "A", "B"])
    await phone.read()
    expect(phone.picked()).toBe("B")
  })

  it("stays when the pairing ended under the run (LOA1)", async () => {
    const home = homeWith(TYPESCRIPT)
    const phone = phoneOn(home, () => false)
    await phone.run()
    phone.quickfire.pick(SET, "q1", "B")
    await phone.run()
    expect(phone.store.picks()).toHaveLength(1)
  })

  it("is named by its card and instant, each one part of the address", () => {
    const at = "2027-01-13T10:00:00.000-08:00"
    expect(pickPath({ set: SET, card: "q1", choice: "B", at })).toBe(
      "/quickfire-sets/2027-w02-typescript/picks/q1/2027-01-13T10%3A00%3A00.000-08%3A00"
    )
  })
})

describe("a reason's words", () => {
  it.each([
    ["It checks.", "It checks."],
    ["", null],
    [" \n", null],
  ])("are what home heard, %j, and none for silence", async (text, words) => {
    vi.mocked(askHeard).mockResolvedValueOnce({ kind: "heard", text })
    expect(await hearReason("t1")).toBe(words)
    vi.mocked(askHeard).mockResolvedValueOnce({ kind: "notYet" })
    expect(await hearReason("t1")).toBeNull()
  })
})

describe("two phones on one home", () => {
  it.each(["behind", "level", "ahead"] as const)(
    "show the pick made last, though the second's clock runs %s",
    async (clock) => {
      const home = homeWith(TYPESCRIPT)
      const [one, two] = [phoneOn(home), phoneOn(home)]
      two.clock(NOW + { behind: -60_000, level: 0, ahead: 60_000 }[clock])
      await one.run()
      await two.run()
      one.quickfire.pick(SET, "q1", "A")
      await one.run()
      await two.read()
      expect(two.picked()).toBe("A")
      two.quickfire.pick(SET, "q1", "C")
      expect(two.picked()).toBe("C")
      await two.run()
      await one.read()
      expect(one.picked()).toBe("C")
      expect(home.picks.map(({ choice }) => choice)).toEqual(["A", "C"])
    }
  )

  const saidFor = (phone: Phone, take: string): string | undefined =>
    saidForOf(phone.quickfire.getSnapshot(), take)?.choice
  const isCopied = (phone: Phone, take: string): boolean => {
    phone.quickfire.copy(SET, "q1", take)
    return phone.copied.at(-1)?.includes(WORDS) === true
  }
  const HOUR = 3_600_000

  // The other's B is made before, as, or after this phone's A, by its own
  // clock, and heard of before, while or after the reason is said.
  const orders = [-HOUR, 0, HOUR].flatMap((made) =>
    (["before", "while", "after"] as const).map((heard) => ({ made, heard }))
  )
  it.each(orders)(
    "keep a reason to the pick on the card as it was started: theirs made at $made, heard of $heard it",
    async ({ made, heard }) => {
      const home = homeWith(TYPESCRIPT)
      const phone = phoneOn(home)
      await phone.run()
      phone.quickfire.pick(SET, "q1", "A")
      await phone.run()
      const arrives = async (): Promise<void> => {
        // Never the very instant of A, which home would refuse.
        const at = new Date(NOW + made + 1).toISOString()
        home.picks.push({ set: SET, card: "q1", choice: "B", at })
        await phone.read()
      }
      if (heard === "before") await arrives()
      const shown = phone.picked()
      const take = await sayOn(phone, heard === "while" ? arrives : undefined)
      if (heard === "after") await arrives()
      expect(saidFor(phone, take)).toBe(shown)
      expect(isCopied(phone, take)).toBe(phone.picked() === shown)
      expect(phone.picked()).toBe(made < 0 ? "A" : "B")
    }
  )

  it("say a reason for no other pick once the home it was read from is gone", async () => {
    const home = homeWith(TYPESCRIPT)
    const phone = phoneOn(home)
    await phone.run()
    phone.quickfire.pick(SET, "q1", "A")
    const at = new Date(NOW + HOUR).toISOString()
    home.picks.push({ set: SET, card: "q1", choice: "B", at })
    await phone.read()
    const take = await sayOn(phone)
    phone.pair({ kind: "unpaired" })
    phone.quickfire.refresh()
    expect(phone.picked()).toBe("A")
    expect(saidFor(phone, take)).toBe("B")
    expect(isCopied(phone, take)).toBe(false)
  })

  it.each(["while the next is said", "after the next"] as const)(
    "say a reason the phone refused for none, and the next for its own pick, when it is listed %s",
    async (when) => {
      const phone = phoneOn(homeWith(TYPESCRIPT))
      await phone.run()
      const { desk, quickfire } = phone
      const tap = (): void =>
        desk.say(
          `${SET}:q1`,
          null,
          pickOn(quickfire.getSnapshot().picks, `${SET}:q1`)
        )
      quickfire.pick(SET, "q1", "A")
      desk.refuse()
      tap()
      phone.clock(NOW + 10_000)
      tap()
      phone.clock(NOW + 20_000)
      quickfire.pick(SET, "q1", "B")
      tap()
      phone.clock(NOW + 25_000)
      if (when === "while the next is said") desk.tryAgain()
      phone.clock(NOW + 30_000)
      tap()
      if (when === "after the next") desk.tryAgain()
      quickfire.refresh()
      expect(saidFor(phone, "t0")).toBeUndefined()
      expect(saidFor(phone, "t1")).toBe("B")
    }
  )

  it("say a reason for none when the clock was set back as it was said", async () => {
    const phone = phoneOn(homeWith(TYPESCRIPT))
    await phone.run()
    phone.quickfire.pick(SET, "q1", "A")
    await sayOn(phone)
    phone.quickfire.pick(SET, "q1", "B")
    const take = await sayOn(phone, () => {
      phone.clock(NOW - HOUR)
      return Promise.resolve()
    })
    expect(saidFor(phone, take)).toBeUndefined()
  })

  it("say a reason for none when nothing was noted of it", async () => {
    const phone = phoneOn(homeWith(TYPESCRIPT))
    await phone.run()
    phone.quickfire.pick(SET, "q1", "A")
    phone.quickfire.hear("t9")
    await Promise.resolve()
    expect(saidFor(phone, "t9")).toBeUndefined()
    expect(isCopied(phone, "t9")).toBe(false)
  })

  it("read every set, though one card was picked hundreds of times", async () => {
    const home = homeWith(REACT, TYPESCRIPT)
    const phone = phoneOn(home)
    await phone.run()
    for (let n = 0; n < 600; n += 1) {
      const at = new Date(NOW - 600_000 + n * 1000).toISOString()
      const choice = n % 2 === 0 ? "A" : "B"
      home.picks.push({ set: REACT.id, card: "q1", choice, at })
    }
    const before = new Date(NOW - 900_000).toISOString()
    home.picks.push({ set: SET, card: "q1", choice: "C", at: before })
    await phone.read()
    expect(phone.picked()).toBe("C")
    const { picks } = phone.quickfire.getSnapshot()
    expect(pickedOf(picks, REACT.id, "q1")).toBe("B")
  })

  it("read every set, though the other changed one card between hundreds of reads", async () => {
    const home = homeWith(REACT, TYPESCRIPT)
    const phone = phoneOn(home)
    await phone.run()
    for (let n = 0; n < 600; n += 1) {
      const at = new Date(NOW + n * 1000).toISOString()
      const choice = n % 2 === 0 ? "A" : "B"
      home.picks.push({ set: REACT.id, card: "q1", choice, at })
      await phone.read()
    }
    const before = new Date(NOW - 900_000).toISOString()
    home.picks.push({ set: SET, card: "q1", choice: "C", at: before })
    await phone.read()
    expect(phone.picked()).toBe("C")
    const { picks } = phone.quickfire.getSnapshot()
    expect(pickedOf(picks, REACT.id, "q1")).toBe("B")
  })

  it("read every set, though this phone changed one card hundreds of times", async () => {
    const home = homeWith(REACT, TYPESCRIPT)
    const phone = phoneOn(home)
    await phone.run()
    for (let n = 0; n < 600; n += 1) {
      phone.clock(NOW + n * 1000)
      home.clock = NOW + n * 1000
      phone.quickfire.pick(REACT.id, "q1", n % 2 === 0 ? "A" : "B")
      await phone.run()
    }
    const before = new Date(NOW - 900_000).toISOString()
    home.picks.push({ set: SET, card: "q1", choice: "C", at: before })
    await phone.read()
    expect(home.picks).toHaveLength(601)
    expect(phone.picked()).toBe("C")
    const { picks } = phone.quickfire.getSnapshot()
    expect(pickedOf(picks, REACT.id, "q1")).toBe("B")
  })

  it("show the other's picks on a set that comes while Quickfire is open", async () => {
    const home = homeWith(TYPESCRIPT)
    const [one, two] = [phoneOn(home), phoneOn(home)]
    await one.run()
    one.quickfire.pick(SET, "q1", "A")
    await one.run()
    const stop = two.quickfire.watch()
    expect(two.quickfire.getSnapshot().sets).toEqual([])
    await two.run()
    await vi.waitFor(() => expect(two.picked()).toBe("A"))
    stop()
  })

  it("let go of a copy once the other's pick stands on its card, and of no other card's", async () => {
    const home = homeWith(TYPESCRIPT)
    const phone = phoneOn(home)
    await phone.run()
    const pickThere = (card: string, choice: string, ms: number): void => {
      const at = new Date(NOW + ms).toISOString()
      home.picks.push({ set: SET, card, choice, at })
    }
    phone.quickfire.pick(SET, "q1", "A")
    await phone.run()
    phone.quickfire.copy(SET, "q1")
    const copied = (): string | null => phone.quickfire.getSnapshot().copy.what
    pickThere("q2", "B", 1000)
    await phone.read()
    expect(copied()).toBe(`${SET}:q1`)
    pickThere("q1", "C", 1000)
    await phone.read()
    expect(phone.picked()).toBe("C")
    expect(copied()).toBeNull()
  })

  it("show none of the last home's picks once paired with another", async () => {
    const home = homeWith(TYPESCRIPT)
    const phone = phoneOn(home)
    await phone.run()
    await phone.read()
    phone.quickfire.pick(SET, "q1", "A")
    await phone.run()
    expect(phone.picked()).toBe("A")
    phone.pair({ kind: "unpaired" })
    phone.quickfire.refresh()
    expect(phone.picked()).toBeNull()
    // Nothing is read of it, but it is still known that home holds some.
    expect(phone.kept()).toBe(1)
    phone.pair({ kind: "paired", id: "p2" })
    phone.quickfire.refresh()
    expect(phone.picked()).toBeNull()
  })
})
