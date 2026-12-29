/**
 * SOL1: an older study session leaves the phone only once home, asked now,
 * holds that very record, and then reads as it did (`lib/study-sessions/leave`).
 */
import { beforeEach, describe, expect, it } from "vitest"

import { atHomeAs } from "@/lib/study-sessions/at-home"
import { KEPT_HERE } from "@/lib/study-sessions/leave"
import {
  noteLetGo,
  oneRemoval,
  SESSIONS_LET_GO_KEY,
} from "@/lib/study-sessions/let-go"
import { RECEIPT_KEY } from "@/lib/tenant/copy-receipt"

import type { Home } from "./leaving-phone"
import { finished, openHome, TestPhone } from "./leaving-phone"

const many = (n: number): Array<ReturnType<typeof finished>> =>
  Array.from({ length: n }, (_, i) => finished(`s${String(i)}`, i * 20))
const names = (phone: TestPhone): ReadonlyArray<string> =>
  phone.own.map(({ name }) => name)

let home: Home
let phone: TestPhone
/** Two past the newest `KEPT_HERE`, all of them sent. */
beforeEach(async () => {
  home = await openHome()
  phone = new TestPhone(home)
  phone.own = many(KEPT_HERE + 2)
  await phone.send()
})

describe("SOL1: older sessions leave once home holds them", () => {
  it("lets the oldest go, and shows all as before, each as it last moved here", async () => {
    const before = phone.view().sessions
    await phone.read()
    expect(phone.own).toHaveLength(KEPT_HERE)
    expect(names(phone)).not.toContain("s0")
    const { sessions, left, fromHome } = phone.view()
    const said = (all: typeof sessions): unknown =>
      Object.fromEntries(
        all.map(({ id, name, updatedAt, status }) => [
          id,
          { name, updatedAt, status },
        ])
      )
    expect(said(sessions)).toEqual(said(before))
    expect(sessions.map(({ name }) => name).slice(-2)).toEqual(["s1", "s0"])
    expect(left.size).toBe(2)
    expect(fromHome.size).toBe(2)
    expect(await home.list()).toHaveLength(KEPT_HERE + 2)
    // A read more moves nothing.
    await phone.read()
    expect(said(phone.view().sessions)).toEqual(said(before))
  })

  it("keeps one home hasn't had for a day, or was sent a change of since", async () => {
    // Home wrote these at 18:00 on the 27th.
    phone.now = Date.parse("2026-12-28T17:59:59Z")
    await phone.read()
    expect(phone.own).toHaveLength(KEPT_HERE + 2)
    // One of the two is changed and sent again as the day is up.
    const DAY = 24 * 60 * 60 * 1000
    home.clock.now += DAY
    phone.now += 1000
    phone.own[0] = {
      ...phone.own[0],
      name: "s0 again",
      updatedAt: "2026-12-28T18:00:00.000Z",
    }
    await phone.send()
    await phone.read()
    expect(phone.own).toHaveLength(KEPT_HERE + 1)
    expect(names(phone)).toContain("s0 again")
    phone.now += DAY
    await phone.read()
    expect(phone.own).toHaveLength(KEPT_HERE)
  })

  it("lets none go under a pairing the phone no longer has as its turn comes (LOA1)", async () => {
    let end: () => void = () => undefined
    const first = oneRemoval(
      () =>
        new Promise<void>((done) => {
          end = done
        })
    )
    const read = phone.read()
    await new Promise((done) => {
      setTimeout(done, 20)
    })
    expect(phone.own).toHaveLength(KEPT_HERE + 2)
    phone.pairing = { kind: "unpaired" }
    end()
    await Promise.all([first, read])
    expect(phone.own).toHaveLength(KEPT_HERE + 2)
  })

  it("lets the oldest hundred go on one read, and the rest on the next", async () => {
    phone.own = many(KEPT_HERE + 130)
    await phone.send()
    const all = phone.sees()
    await phone.read()
    expect(phone.own).toHaveLength(KEPT_HERE + 30)
    expect(names(phone)).not.toContain("s0")
    expect(names(phone)).toContain("s100")
    expect(phone.sees()).toEqual(all)
    await phone.read()
    expect(phone.own).toHaveLength(KEPT_HERE)
    expect(phone.sees()).toEqual(all)
  })

  it("lets none go on a list asked for long before, the phone asleep since", async () => {
    phone.onHeard = (): void => {
      phone.now += 10 * 60 * 1000
    }
    await phone.read()
    expect(phone.own).toHaveLength(KEPT_HERE + 2)
    phone.onHeard = (): void => undefined
    phone.onAnswer = (): void => {
      phone.now += 10 * 60 * 1000
    }
    await phone.read()
    expect(phone.own).toHaveLength(KEPT_HERE + 2)
    phone.onAnswer = (): void => undefined
    await phone.read()
    expect(phone.own).toHaveLength(KEPT_HERE)
  })

  it("keeps one home doesn't hold as it is: not sent, changed since, changed or deleted there", async () => {
    phone.own.unshift(finished("unsent", -40))
    await phone.read()
    expect(names(phone)).toContain("unsent")
    expect(names(phone)).toHaveLength(KEPT_HERE + 1)

    const again = new TestPhone(home, "p-2")
    again.own = many(KEPT_HERE + 4)
    await again.send()
    again.own[0] = { ...again.own[0], updatedAt: "2026-12-27T00:00:00.000Z" }
    await home.patch(again.own[1].id, { name: "renamed on the web" })
    await home.remove(again.own[2].id)
    await again.read()
    expect(names(again)).toEqual(expect.arrayContaining(["s0", "s1", "s2"]))
    expect(names(again)).not.toContain("s3")
  })

  it("keeps one changed, or sent, while home's older list was on its way", async () => {
    const late = finished("late", -40)
    phone.onAnswer = async (): Promise<void> => {
      phone.own[0] = { ...phone.own[0], updatedAt: "2026-12-27T00:00:00.000Z" }
      phone.own.push(late)
      phone.onAnswer = (): void => undefined
      await phone.send()
    }
    await phone.read()
    expect(names(phone)).toEqual(expect.arrayContaining(["s0", "late"]))
    expect(names(phone)).not.toContain("s1")
    await phone.read()
    expect(names(phone)).not.toContain("late")
  })

  it("lets nothing go on another pairing's answer, nor away from home", async () => {
    phone.onAnswer = (): void => {
      phone.pairing = { kind: "paired", id: "p-9" }
    }
    await phone.read()
    expect(phone.own).toHaveLength(KEPT_HERE + 2)
    phone.onAnswer = (): void => undefined
    phone.onHeard = (): void => {
      phone.pairing = { kind: "unpaired" }
    }
    phone.pairing = { kind: "paired", id: "p-1" }
    await phone.read()
    phone.onHeard = (): void => undefined
    phone.pairing = { kind: "paired", id: "p-1" }
    phone.isAway = true
    await phone.read()
    expect(phone.own).toHaveLength(KEPT_HERE + 2)
  })

  it("keeps the unfinished, and one open on screen until it is closed", async () => {
    phone.own.push({ ...finished("paused", -60), status: "paused" })
    phone.open.add(phone.own[0].id)
    await phone.read()
    expect(names(phone)).toEqual(expect.arrayContaining(["paused", "s0"]))
    expect(names(phone)).not.toContain("s1")
    phone.open.clear()
    await phone.read()
    expect(names(phone)).not.toContain("s0")
  })

  it("keeps the rows of a full phone, whose copy can't be stored", async () => {
    await phone.read()
    phone.own.push(...many(KEPT_HERE + 4).slice(-2))
    await phone.send()
    phone.room = 0
    await phone.read()
    expect(phone.own).toHaveLength(KEPT_HERE + 2)
    phone.room = Infinity
    await phone.read()
    expect(phone.own).toHaveLength(KEPT_HERE)
    expect(phone.sees()).toHaveLength(KEPT_HERE + 4)
  })

  it("loses and hides none with the app closed at any write, and finishes at the next read", async () => {
    const all = phone.sees()
    for (let n = 0; n < 12; n += 1) {
      const each = new TestPhone(home)
      each.own = many(KEPT_HERE + 2)
      await each.send()
      each.writes = n
      await each.read()
      each.start()
      expect(each.sees(), `closed at write ${String(n)}`).toEqual(all)
      await each.read()
      expect(each.own, `closed at write ${String(n)}`).toHaveLength(KEPT_HERE)
      expect(each.sees()).toEqual(all)
    }
  })

  it("stays while home has two of it that differ, whichever it lists last", async () => {
    const row = phone.own[0]
    for (const isOldFirst of [true, false]) {
      const each = new TestPhone(home, `p-two-${String(isOldFirst)}`)
      each.own = many(KEPT_HERE + 1)
      await each.send()
      // Home's of before an edit, under an id the phone no longer knows.
      const old = { ...row, id: "before", totalDurationMs: 1 }
      const list = home.list
      const both = async (): Promise<ReadonlyArray<unknown>> => {
        const now = await list()
        return isOldFirst ? [old, ...now] : [...now, old]
      }
      const { send } = home
      each.home = {
        ...home,
        send: async (...call): Promise<{ status: number; body: string }> => {
          const answer = await send(...call)
          return call[0] === "GET" && call[1] === "/sessions"
            ? { ...answer, body: JSON.stringify(await both()) }
            : answer
        },
      }
      await each.read()
      expect(names(each), String(isOldFirst)).toContain("s0")
      const shown = each.view().sessions.filter(({ name }) => name === "s0")
      expect(shown).toMatchObject([{ totalDurationMs: row.totalDurationMs }])
      // Once home has it alone, it goes.
      each.home = home
      await each.read()
      expect(names(each)).not.toContain("s0")
    }
  })

  it("goes by this phone's id where home has it under another", async () => {
    const other = await openHome()
    const each = new TestPhone(other)
    each.own = many(KEPT_HERE + 1)
    // Home's own id for the oldest, as a copy from before C2875 has it.
    const { id } = each.own[0]
    const created = await other.send(
      "POST",
      "/sessions",
      JSON.stringify({ ...each.own[0], id: undefined })
    )
    const homeId: unknown = JSON.parse(created.body).id
    each.storage.setItem(
      RECEIPT_KEY,
      JSON.stringify({ [id]: [{ remoteId: homeId, complete: false }] })
    )
    await each.send()
    await each.read()
    expect(names(each)).not.toContain("s0")
    expect([...each.view().left]).toEqual([id])
    const shown = each.view().sessions.find((s) => s.id === id)
    expect(shown && atHomeAs(shown)?.homeId).toBe(homeId)
  })
})

describe("what is remembered of those that left", () => {
  it("gives one let go no room in the copy of home's, though only the database says so", async () => {
    await phone.read()
    const kept = phone.view().sessions.length
    expect(phone.letGo("s0")).toBe(true)
    phone.storage.removeItem(SESSIONS_LET_GO_KEY)
    await phone.read()
    expect(phone.held()).not.toContain("s0")
    expect(phone.held()).toContain("s1")
    expect(phone.view().sessions).toHaveLength(kept - 1)
  })

  it("waits for a let go by hand under way, and forgets none of its note", async () => {
    const [mine] = phone.own
    let end: () => void = () => undefined
    const byHand = oneRemoval(async () => {
      noteLetGo(phone.storage, [mine])
      await new Promise<void>((done) => {
        end = done
      })
      // Its row goes last, with the leaving of the older ones waiting.
      expect(names(phone)).toContain(mine.name)
      phone.own = phone.own.filter((s) => s !== mine)
    })
    const read = phone.read()
    await new Promise((done) => {
      setTimeout(done, 20)
    })
    end()
    await Promise.all([byHand, read])
    expect(phone.sees()).not.toContain(mine.name)
    expect(phone.own).toHaveLength(KEPT_HERE)
  })

  it("shows one noted as let go, but still here, that left after", async () => {
    // A note left behind by an app closed as the row was to go.
    noteLetGo(phone.storage, [phone.own[0]])
    await phone.read()
    expect(names(phone)).not.toContain("s0")
    await phone.read()
    expect(phone.sees()).toContain("s0")
    expect(phone.view().missing.size).toBe(0)
  })

  it("shows them though the page's storage is put back as it was before, on the first start and any (KS1)", async () => {
    // Saved with nothing of this build's: neither its records nor its copy.
    phone.save()
    await phone.read()
    expect(phone.own).toHaveLength(KEPT_HERE)
    phone.kill()
    expect(phone.view().missing.size).toBeGreaterThan(0)
    await phone.read()
    expect(phone.view()).toMatchObject({ missing: new Map() })
    expect(phone.sees()).toHaveLength(KEPT_HERE + 2)
    expect(phone.view().left.size).toBe(2)
  })

  it("can let one go by hand once it left, and it stays gone", async () => {
    await phone.read()
    expect(phone.letGo("s0")).toBe(true)
    expect(phone.sees()).not.toContain("s0")
    await phone.read()
    expect(phone.sees()).not.toContain("s0")
    expect(phone.view().missing.size).toBe(0)
  })

  it("knows each home's, through another's in between, and says some are missing until it is back", async () => {
    await phone.read()
    phone.pairing = { kind: "unpaired" }
    expect(phone.view().missing.size).toBeGreaterThan(0)
    phone.pairing = { kind: "paired", id: "p-other" }
    phone.home = await openHome()
    // Some leave for that home too, and its lanes write over what the first held.
    phone.own.push(
      ...[30, 31, 32].map((n) => finished(`other${String(n)}`, n * 20))
    )
    await phone.send()
    await phone.read()
    expect(phone.own).toHaveLength(KEPT_HERE)
    expect(phone.view().missing.size).toBeGreaterThan(0)
    phone.home = home
    phone.pairing = { kind: "paired", id: "p-again" }
    await phone.send()
    await phone.read()
    const { left } = phone.view()
    for (const name of ["s0", "s1"])
      expect(left.has(finished(name, 0).id), name).toBe(true)
  })

  it("says none is missing for one deleted on home", async () => {
    await phone.read()
    await home.remove(finished("s0", 0).id)
    await phone.read()
    expect(phone.sees()).not.toContain("s0")
    expect(phone.view().missing.size).toBe(0)
  })

  it("lets the oldest go though its copy of home's has no room for them, and says so", async () => {
    const big = new TestPhone(await openHome(), "p-big")
    big.own = many(KEPT_HERE + 3).map((session, i) => ({
      ...session,
      id: `${session.id}big`,
      name: i < 3 ? "x".repeat(250_000) + String(i) : session.name,
    }))
    await big.send()
    await big.read()
    expect(big.own).toHaveLength(KEPT_HERE)
    expect(big.view().past).toBe(true)
    expect(big.view().missing.size).toBeGreaterThan(0)
  })
})
