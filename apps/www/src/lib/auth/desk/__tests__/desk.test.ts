/**
 * The owner's desk on Settings › Account (RR43): what is shown as home says
 * it, the code gone once typed and paired, one thing asked at a time, and
 * words in the person's terms.
 */
import { describe, expect, it, vi } from "vitest"

import { homeDesk } from "@/lib/auth/desk/home"
import type {
  Desk,
  DeskPorts,
  DeskSaid,
  DeskSeen,
} from "@/lib/auth/desk/runtime"
import { createDesk } from "@/lib/auth/desk/runtime"
import { DESK, DESK_SAID } from "@/lib/auth/desk/words"
import { FileHostResponseError } from "@/lib/file-host-config/client"
import { MACHINERY } from "@/lib/home-link/__tests__/machinery"

const client = vi.hoisted(() => ({ answer: (): unknown => null }))
vi.mock("@/lib/file-host-config/client", async (original) => ({
  ...(await original<object>()),
  requestJSON: (): Promise<unknown> =>
    new Promise((answered) => {
      answered(client.answer())
    }),
}))

const CODE = { code: "K7QF2M9X", expiresAt: 1_800_000_000_000 }
const PAIRED: DeskSeen = { kind: "paired", expiresAt: 1_900_000_000_000 }

const settle = (): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, 0)
  })

/** A desk over a home that answers `desk`, and its ports. */
function over(desk: DeskSeen): {
  runtime: Desk
  ports: { [K in keyof DeskPorts]: ReturnType<typeof vi.fn<DeskPorts[K]>> }
} {
  const ports = {
    read: vi.fn(() => Promise.resolve(desk)),
    startPairing: vi.fn(() => Promise.resolve(CODE)),
    unpair: vi.fn(() => Promise.resolve()),
  }
  return { runtime: createDesk(ports), ports }
}

describe("the desk's pairing", () => {
  it("shows a code until it was typed and home has a desk paired", async () => {
    const { runtime, ports } = over({ kind: "unpaired" })
    runtime.open()
    await settle()
    runtime.getCode()
    // A second press asks for no second code.
    runtime.getCode()
    await settle()
    expect(ports.startPairing).toHaveBeenCalledTimes(1)
    expect(runtime.getSnapshot()).toMatchObject({ code: CODE, doing: "idle" })

    runtime.typedIt()
    expect(runtime.getSnapshot().doing).toBe("checking")
    await settle()
    expect(runtime.getSnapshot()).toMatchObject({ code: CODE, said: "notYet" })

    // Home away: only that is said, and the code stays, also once it is back.
    ports.read.mockResolvedValueOnce({ kind: "unread" })
    runtime.typedIt()
    await settle()
    expect(runtime.getSnapshot()).toMatchObject({
      desk: { kind: "unread" },
      code: CODE,
      said: null,
    })
    ports.read.mockResolvedValue(PAIRED)
    runtime.check()
    await settle()
    expect(runtime.getSnapshot()).toMatchObject({ desk: PAIRED, code: CODE })

    runtime.typedIt()
    await settle()
    expect(runtime.getSnapshot()).toEqual({
      desk: PAIRED,
      code: null,
      doing: "idle",
      said: null,
    })
  })

  it("never says a desk paired before took the code", async () => {
    const { runtime } = over(PAIRED)
    runtime.open()
    await settle()
    runtime.getCode()
    await settle()
    runtime.typedIt()
    await settle()
    expect(runtime.getSnapshot()).toMatchObject({
      desk: PAIRED,
      code: CODE,
      said: "askTheDesk",
    })
  })

  it("nor a second code, when the first may have been typed", async () => {
    const { runtime, ports } = over({ kind: "unpaired" })
    runtime.open()
    await settle()
    runtime.getCode()
    await settle()
    ports.read.mockResolvedValue(PAIRED)
    runtime.getCode()
    await settle()
    runtime.typedIt()
    await settle()
    expect(runtime.getSnapshot()).toMatchObject({
      code: CODE,
      said: "askTheDesk",
    })
  })

  it("unpairs only once asked twice", async () => {
    const { runtime, ports } = over(PAIRED)
    runtime.open()
    await settle()
    runtime.confirm()
    runtime.unpairPressed()
    runtime.keep()
    runtime.confirm()
    expect(ports.unpair).not.toHaveBeenCalled()
    runtime.unpairPressed()
    runtime.confirm()
    await settle()
    expect(runtime.getSnapshot()).toMatchObject({
      desk: { kind: "unpaired" },
      doing: "idle",
      said: "unpaired",
    })
  })

  it.each<[string, DeskSeen, DeskSaid | null]>([
    ["still paired", PAIRED, "notUnpaired"],
    // The answer was lost, the unpairing wasn't.
    ["unpaired after all", { kind: "unpaired" }, "unpaired"],
    ["not saying", { kind: "unread" }, null],
  ])("an unpairing that failed reads home again: %s", async (_, desk, said) => {
    const { runtime, ports } = over(PAIRED)
    runtime.open()
    await settle()
    ports.unpair.mockRejectedValueOnce(new Error("no answer"))
    ports.read.mockResolvedValue(desk)
    runtime.unpairPressed()
    runtime.confirm()
    await settle()
    expect(runtime.getSnapshot()).toEqual({
      desk,
      code: null,
      doing: "idle",
      said,
    })
  })

  it("asks home one thing at a time", async () => {
    const { runtime, ports } = over(PAIRED)
    runtime.open()
    await settle()
    runtime.check()
    runtime.unpairPressed()
    runtime.getCode()
    runtime.typedIt()
    expect(ports.read).toHaveBeenCalledTimes(2)
    expect(ports.startPairing).not.toHaveBeenCalled()
    await settle()
    expect(runtime.getSnapshot()).toMatchObject({ desk: PAIRED, doing: "idle" })
  })

  it("says when home gives no code, and can be asked again", async () => {
    const { runtime, ports } = over({ kind: "unpaired" })
    ports.startPairing.mockRejectedValueOnce(new Error("home is away"))
    runtime.getCode()
    await settle()
    expect(runtime.getSnapshot()).toMatchObject({ code: null, said: "noCode" })
    runtime.getCode()
    await settle()
    expect(runtime.getSnapshot()).toMatchObject({ code: CODE, said: null })
  })
})

describe("what home says of the desk", () => {
  const answers =
    (body: unknown): (() => unknown) =>
    () =>
      body
  const refused = (status: number) => (): never => {
    throw new FileHostResponseError(status, "/auth/desk", null)
  }

  it.each<[string, () => unknown, DeskSeen]>([
    ["paired", answers({ expiresAt: 5 }), { kind: "paired", expiresAt: 5 }],
    ["not paired", answers({ expiresAt: null }), { kind: "unpaired" }],
    ["nothing it can read", answers({}), { kind: "unread" }],
    ["a fault", refused(500), { kind: "unread" }],
    ["a home from before desks", refused(404), { kind: "none-here" }],
  ])("%s", async (_, answer, seen) => {
    client.answer = answer
    const none = (): Promise<never> => Promise.reject(new Error("not called"))
    expect(await homeDesk(none).read()).toEqual(seen)
  })

  it("takes a desk already gone as unpaired, and no other refusal", async () => {
    const none = (): Promise<never> => Promise.reject(new Error("not called"))
    client.answer = refused(404)
    await expect(homeDesk(none).unpair()).resolves.toBeUndefined()
    client.answer = refused(500)
    await expect(homeDesk(none).unpair()).rejects.toThrow()
  })
})

it("says nothing of its machinery", () => {
  const lines = [
    ...Object.values(DESK).filter((line) => typeof line === "string"),
    ...Object.values(DESK_SAID),
    DESK.paired(PAIRED.expiresAt),
  ]
  for (const line of lines) {
    expect(line).not.toMatch(MACHINERY)
    expect(line).not.toMatch(/\b(session|token|expires?)\b/i)
  }
})
