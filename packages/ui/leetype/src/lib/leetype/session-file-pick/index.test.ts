import type {
  HomeFileRead,
  HomeSessionFile,
  HomeSessionFiles,
} from "@leetype/lib/leetype/home-files"
import type {
  HeldSessionFile,
  KeepOutcome,
  PickedSessionFile,
  SessionFileStore,
} from "@leetype/lib/leetype/session-file-pick"
import {
  intakeSessionFile,
  SessionFilePickRuntime,
} from "@leetype/lib/leetype/session-file-pick"
import { AB_FIXTURES } from "@leetype/lib/leetype/session-file/__tests__/fixtures"
import { SessionFileSchema } from "@leetype/types/session-file"
import { PICKED_FILE_MAX_BYTES } from "@some-ui/intent-kit"
import { describe, expect, it, vi } from "vitest"

const VALID = JSON.stringify(AB_FIXTURES[1]?.raw)
const FILE = SessionFileSchema.parse(AB_FIXTURES[1]?.raw)
const AT = new Date("2026-10-18T21:00:00.000Z")

/** Lets every pending promise settle. */
const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

function picked(name: string, text: string): PickedSessionFile {
  return { name, size: text.length, text: () => Promise.resolve(text) }
}

/** A store over a map, which answers `keep` as the device store does. */
function memoryStore(): SessionFileStore & {
  bodies: Map<string, string>
} {
  const bodies = new Map<string, string>()
  const held = new Map<string, HeldSessionFile>()
  return {
    bodies,
    list: () => Promise.resolve([...held.values()]),
    keep: (file, at): Promise<KeepOutcome> => {
      const stored = bodies.get(file.name)
      if (stored !== undefined) {
        return Promise.resolve(
          stored === file.body ? "already-held" : "name-taken"
        )
      }
      bodies.set(file.name, file.body)
      held.set(file.name, {
        name: file.name,
        title: file.title,
        oneLine: file.oneLine,
        pickedAt: at.toISOString(),
      })
      return Promise.resolve("kept")
    },
    read: (name) => Promise.resolve(bodies.get(name) ?? null),
  }
}

describe("intakeSessionFile", () => {
  it("takes a session file's name without .json and lints it", () => {
    const intake = intakeSessionFile("t1-01-power-cut.json", VALID)
    expect(intake).toMatchObject({ ok: true, name: "t1-01-power-cut" })
  })

  it("refuses what isn't JSON", () => {
    expect(intakeSessionFile("notes.json", "not json")).toEqual({
      ok: false,
      reason: "notes isn't a session file: it isn't JSON.",
    })
  })

  it("refuses a file the schema rejects, with the schema's message", () => {
    const { start: _start, ...rest } = FILE
    const intake = intakeSessionFile("t1.json", JSON.stringify(rest))
    expect(intake.ok).toBe(false)
    expect(!intake.ok && intake.reason).toMatch(
      /^t1 isn't a session file\. start: /
    )
  })
})

describe("SessionFilePickRuntime", () => {
  it("keeps a valid file in the store and lists it", async () => {
    const store = memoryStore()
    const runtime = new SessionFilePickRuntime(store, () => AT)
    runtime.start()
    await settle()
    expect(runtime.getSnapshot().held).toEqual({ kind: "ready", files: [] })

    runtime.pick(picked("t1-01-power-cut.json", VALID))
    expect(runtime.getSnapshot().pick).toEqual({ kind: "reading" })
    await settle()

    const title = FILE.title
    expect(runtime.getSnapshot().pick).toMatchObject({
      kind: "kept",
      name: "t1-01-power-cut",
      title,
      already: false,
    })
    expect(store.bodies.get("t1-01-power-cut")).toBe(VALID)
    expect(runtime.getSnapshot().held).toMatchObject({
      kind: "ready",
      files: [
        {
          name: "t1-01-power-cut",
          title,
          pickedAt: AT.toISOString(),
        },
      ],
    })
  })

  it("lets a read go on Not now, keeping nothing, and leaves a keep alone (WT1, #3972 row 17)", async () => {
    const store = memoryStore()
    const runtime = new SessionFilePickRuntime(store, () => AT)
    runtime.start()
    let finish: (text: string) => void = () => undefined
    runtime.pick({
      name: "t1-01-power-cut.json",
      size: VALID.length,
      text: () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    })
    expect(runtime.getSnapshot().pick).toEqual({ kind: "reading" })
    runtime.letGoPick()
    expect(runtime.getSnapshot().pick).toEqual({ kind: "idle" })
    finish(VALID)
    await settle()
    expect(runtime.getSnapshot().pick).toEqual({ kind: "idle" })
    expect(store.bodies.size).toBe(0)

    // Once the read is in, the keep is under way and Not now is not offered.
    runtime.pick(picked("t1-01-power-cut.json", VALID))
    await settle()
    runtime.letGoPick()
    expect(runtime.getSnapshot().pick).toMatchObject({ kind: "kept" })
    expect(store.bodies.get("t1-01-power-cut")).toBe(VALID)
  })

  it("changes nothing for the same file again, and refuses other bytes under its name", async () => {
    const store = memoryStore()
    const runtime = new SessionFilePickRuntime(store, () => AT)
    runtime.pick(picked("t1.json", VALID))
    await settle()
    runtime.pick(picked("t1.json", VALID))
    await settle()
    expect(runtime.getSnapshot().pick).toMatchObject({
      kind: "kept",
      already: true,
    })

    const other = JSON.stringify({ ...JSON.parse(VALID), title: "Changed" })
    runtime.pick(picked("t1.json", other))
    await settle()
    expect(runtime.getSnapshot().pick).toEqual({
      kind: "refused",
      reason:
        "This phone already holds a different file named t1. A fix goes up under a new name, such as t1-r2.",
    })

    runtime.pick(picked("t1-r2.json", VALID))
    await settle()
    runtime.pick(picked("t1-r2.json", other))
    await settle()
    expect(runtime.getSnapshot().pick).toMatchObject({
      reason: expect.stringContaining("such as t1-r3."),
    })
  })

  it("refuses a file too large to read", () => {
    const runtime = new SessionFilePickRuntime(memoryStore())
    runtime.pick({
      name: "big.json",
      size: PICKED_FILE_MAX_BYTES + 1,
      text: () => Promise.resolve(VALID),
    })
    expect(runtime.getSnapshot().pick).toEqual({
      kind: "refused",
      reason: "That file is too large to open.",
    })
  })

  it("says so when the store fails, and when the phone is full", async () => {
    const store = memoryStore()
    const runtime = new SessionFilePickRuntime(
      {
        ...store,
        keep: (): Promise<KeepOutcome> => Promise.reject(new Error("disk")),
      },
      () => AT
    )
    runtime.pick(picked("t1.json", VALID))
    await settle()
    expect(runtime.getSnapshot().pick).toEqual({
      kind: "refused",
      reason: "Couldn't keep t1 on this phone. Try again.",
    })

    const full = new SessionFilePickRuntime(
      { ...store, keep: (): Promise<KeepOutcome> => Promise.resolve("full") },
      () => AT
    )
    full.pick(picked("t1.json", VALID))
    await settle()
    // Its key is the page that shows what fills the phone (KEY1).
    expect(full.getSnapshot().pick).toEqual({
      kind: "full",
      refusal: {
        said: "This phone is full: free some space, then try again.",
        wayOut: { kind: "open", page: "phoneStorage" },
      },
    })
  })

  it("shows a late keep of an earlier pick nowhere, yet lists what it kept", async () => {
    const store = memoryStore()
    let release: (outcome: KeepOutcome) => void = () => undefined
    const slow: SessionFileStore = {
      ...store,
      keep: (file, at) =>
        new Promise((resolve) => {
          release = (outcome): void => {
            void store.keep(file, at).then(() => resolve(outcome))
          }
        }),
    }
    const runtime = new SessionFilePickRuntime(slow, () => AT)
    runtime.pick(picked("first.json", VALID))
    await settle()
    expect(runtime.getSnapshot().pick).toEqual({
      kind: "keeping",
      name: "first",
    })
    runtime.pick(picked("second.json", "not json"))
    await settle()
    release("kept")
    await settle()
    expect(runtime.getSnapshot().pick).toEqual({
      kind: "refused",
      reason: "second isn't a session file: it isn't JSON.",
    })
    expect(runtime.getSnapshot().held).toMatchObject({
      kind: "ready",
      files: [{ name: "first" }],
    })

    runtime.pick(picked("third.json", VALID))
    await settle()
    const held = runtime.getSnapshot().held
    runtime.cancel()
    release("kept")
    await settle()
    expect(runtime.getSnapshot()).toEqual({
      held,
      pick: { kind: "keeping", name: "third" },
      home: { kind: "unasked" },
      keeping: { getting: [], report: null },
    })
  })

  it("lists a keep after a remount's start, cancel and start", async () => {
    const runtime = new SessionFilePickRuntime(memoryStore(), () => AT)
    runtime.start()
    runtime.cancel()
    runtime.start()
    runtime.pick(picked("t1.json", VALID))
    await settle()
    expect(runtime.getSnapshot().held).toMatchObject({
      kind: "ready",
      files: [{ name: "t1" }],
    })
  })
})

/** A paired home over a map of files, whose reads a test can hold or refuse. */
function homeWith(
  answers: Readonly<Record<string, HomeFileRead | Promise<HomeFileRead>>>
): HomeSessionFiles & { asked: Array<string>; files: Array<HomeSessionFile> } {
  const asked: Array<string> = []
  const files = Object.keys(answers).map((name) => ({
    name,
    title: `Title of ${name}`,
    oneLine: "One line.",
    keptAt: "2026-12-01T00:00:00.000Z",
  }))
  return {
    key: "pairing-1",
    asked,
    files,
    list: (): ReturnType<HomeSessionFiles["list"]> => {
      asked.push("list")
      return Promise.resolve({ kind: "read", value: files })
    },
    read: (name): Promise<HomeFileRead> => {
      asked.push(name)
      return Promise.resolve(answers[name] ?? { kind: "gone" })
    },
  }
}

const READ: HomeFileRead = { kind: "read", value: VALID }

describe("home's files", () => {
  const runtimeOver = (
    home: HomeSessionFiles,
    store: SessionFileStore = memoryStore()
  ): SessionFilePickRuntime =>
    new SessionFilePickRuntime(store, () => AT, undefined, home)

  it("asks home nothing until a tap, then once while an ask is on its way", async () => {
    const home = homeWith({ "t1-01.json": READ })
    const runtime = runtimeOver(home)
    runtime.start()
    await settle()
    expect(home.asked).toEqual([])
    runtime.look()
    runtime.look()
    await settle()
    expect(home.asked).toEqual(["list"])
    expect(runtime.getSnapshot().home).toEqual({
      kind: "listed",
      files: home.files,
    })
  })

  it("keeps what was listed when a later ask brings none, or is let go", async () => {
    const home = homeWith({ "t1-01.json": READ })
    const list = vi
      .fn<HomeSessionFiles["list"]>()
      .mockResolvedValueOnce({ kind: "read", value: home.files })
      .mockResolvedValueOnce({ kind: "away" })
      .mockResolvedValueOnce({ kind: "read", value: [] })
    const runtime = runtimeOver({ ...home, list })
    runtime.look()
    await settle()
    runtime.look()
    await settle()
    expect(runtime.getSnapshot().home).toEqual({
      kind: "unlisted",
      why: "away",
      files: home.files,
    })
    runtime.look()
    runtime.letGoLook()
    await settle()
    expect(runtime.getSnapshot().home).toEqual({
      kind: "listed",
      files: home.files,
    })
  })

  const named = (
    home: { readonly files: ReadonlyArray<HomeSessionFile> },
    name: string
  ): HomeSessionFile => {
    const file = home.files.find((one) => one.name === name)
    if (file === undefined) throw new Error(`no ${name}`)
    return file
  }
  /** A read a test lets come when it says. */
  const held = (): {
    read: Promise<HomeFileRead>
    come: (read: HomeFileRead) => void
  } => {
    let come: (read: HomeFileRead) => void = () => undefined
    const read = new Promise<HomeFileRead>((resolve) => {
      come = resolve
    })
    return { read, come: (as) => come(as) }
  }

  it("keeps one under its name, playable, and says so", async () => {
    const store = memoryStore()
    const home = homeWith({ "t1-01.json": READ })
    const runtime = runtimeOver(home, store)
    const file = named(home, "t1-01.json")
    runtime.keepFromHome(file)
    expect(runtime.getSnapshot().keeping).toEqual({
      getting: [file],
      report: null,
    })
    await settle()
    expect(runtime.getSnapshot().keeping).toMatchObject({
      getting: [],
      report: {
        kept: [`Kept ${FILE.title} on this phone. It plays offline.`],
        left: [],
      },
    })
    expect(store.bodies.get("t1-01")).toBe(VALID)
    expect(runtime.getSnapshot().held).toMatchObject({
      files: [{ name: "t1-01" }],
    })
  })

  it("keeps every one tapped while others come, a tap twice being one, beside a pick from storage", async () => {
    const store = memoryStore()
    const first = held()
    const home = homeWith({
      "t1-01.json": first.read,
      "t1-02.json": READ,
      "t1-03.json": { kind: "gone" },
    })
    const runtime = runtimeOver(home, store)
    for (const name of ["t1-01", "t1-02", "t1-02", "t1-03"]) {
      runtime.keepFromHome(named(home, `${name}.json`))
    }
    runtime.pick(picked("t9-01.json", VALID))
    await settle()
    expect(runtime.getSnapshot().pick).toMatchObject({ kind: "kept" })
    first.come(READ)
    await settle()
    expect(new Set(store.bodies.keys())).toEqual(
      new Set(["t1-01", "t1-02", "t9-01"])
    )
    expect(home.asked).toEqual(["t1-01.json", "t1-02.json", "t1-03.json"])
  })

  it("keeps nothing of what was let go while it came, and takes the same file again", async () => {
    const store = memoryStore()
    const first = held()
    const home = homeWith({ "t1-01.json": first.read, "t1-02.json": READ })
    const runtime = runtimeOver(home, store)
    runtime.keepFromHome(named(home, "t1-01.json"))
    runtime.keepFromHome(named(home, "t1-02.json"))
    await settle()
    runtime.letGoKeeping()
    expect(runtime.getSnapshot().keeping.getting).toEqual([])
    // Tapped again while its first read is still out: that read isn't its.
    runtime.keepFromHome(named(home, "t1-01.json"))
    first.come(READ)
    await settle()
    expect(home.asked).toEqual(["t1-01.json", "t1-01.json"])
    expect([...store.bodies.keys()]).toEqual(["t1-01"])
    expect(runtime.getSnapshot().keeping.report?.kept).toHaveLength(1)
  })

  it("says once what came before the rest was let go, the late read adding nothing", async () => {
    const late = held()
    const home = homeWith({ "t1-01.json": READ, "t1-02.json": late.read })
    const runtime = runtimeOver(home)
    runtime.keepFromHome(named(home, "t1-01.json"))
    runtime.keepFromHome(named(home, "t1-02.json"))
    await settle()
    runtime.letGoKeeping()
    const said = runtime.getSnapshot().keeping.report
    expect(said?.kept).toHaveLength(1)
    late.come(READ)
    await settle()
    expect(runtime.getSnapshot().keeping.report).toBe(said)
  })

  it("counts a file tapped just before among those picked together", async () => {
    const store = memoryStore()
    const first = held()
    const home = homeWith({ "t1-01.json": first.read, "t1-02.json": READ })
    const runtime = runtimeOver(home, store)
    runtime.look()
    await settle()
    runtime.keepFromHome(named(home, "t1-01.json"))
    const many = runtime.keepManyFromHome(
      ["t1-01.json", "t1-02.json"],
      () => true
    )
    first.come(READ)
    await expect(many).resolves.toBe(2)
    expect([...store.bodies.keys()]).toEqual(["t1-01", "t1-02"])
    // The list says how many; the report adds no line of its own.
    expect(runtime.getSnapshot().keeping.report).toMatchObject({
      kept: [],
      left: [],
    })
  })

  it("still keeps what was asked for once the person has left the card", async () => {
    const store = memoryStore()
    const first = held()
    const home = homeWith({ "t1-01.json": first.read, "t1-02.json": READ })
    const runtime = runtimeOver(home, store)
    runtime.look()
    await settle()
    const many = runtime.keepManyFromHome(
      ["t1-01.json", "t1-02.json"],
      () => true
    )
    await settle()
    runtime.cancel()
    first.come(READ)
    await expect(many).resolves.toBe(2)
    expect([...store.bodies.keys()]).toEqual(["t1-01", "t1-02"])
  })

  it("ends many after the file in hand once stopped, and says nothing of those not asked for", async () => {
    const store = memoryStore()
    const first = held()
    const home = homeWith({
      "t1-01.json": first.read,
      "t1-02.json": READ,
      "t1-03.json": READ,
    })
    const runtime = runtimeOver(home, store)
    runtime.look()
    await settle()
    let goes = true
    const many = runtime.keepManyFromHome(
      ["t1-01.json", "t1-02.json", "t1-03.json"],
      () => goes
    )
    await settle()
    goes = false
    first.come(READ)
    await expect(many).resolves.toBe(1)
    expect([...store.bodies.keys()]).toEqual(["t1-01"])
    expect(home.asked).toEqual(["list", "t1-01.json"])
    expect(runtime.getSnapshot().keeping).toMatchObject({
      getting: [],
      report: { kept: [], left: [] },
    })
    // One tapped afterwards still comes.
    runtime.keepFromHome(named(home, "t1-02.json"))
    await settle()
    expect([...store.bodies.keys()]).toEqual(["t1-01", "t1-02"])
  })

  it.each(["before", "during", "after the stop of"] as const)(
    "still gets a file tapped on its own %s many, once they are stopped",
    async (when) => {
      const store = memoryStore()
      const first = held()
      const home = homeWith({
        "t1-01.json": first.read,
        "t1-02.json": READ,
        "t1-03.json": READ,
      })
      const runtime = runtimeOver(home, store)
      runtime.look()
      await settle()
      let goes = true
      const own = when === "before" ? "t1-01.json" : "t1-03.json"
      if (when === "before") runtime.keepFromHome(named(home, own))
      await settle()
      const many = runtime.keepManyFromHome(
        ["t1-01.json", "t1-02.json", "t1-03.json"],
        () => goes
      )
      await settle()
      if (when === "during") runtime.keepFromHome(named(home, own))
      goes = false
      if (when === "after the stop of") runtime.keepFromHome(named(home, own))
      first.come(READ)
      await expect(many).resolves.toBe(when === "before" ? 0 : 1)
      await settle()
      expect([...store.bodies.keys()]).toEqual(
        when === "before" ? ["t1-01"] : ["t1-01", "t1-03"]
      )
      expect(runtime.getSnapshot().keeping).toMatchObject({
        getting: [],
        report: {
          kept: [`Kept ${FILE.title} on this phone. It plays offline.`],
          left: [],
        },
      })
    }
  )

  it("knows the session it holds, laid out otherwise, from another under its name", async () => {
    const store = memoryStore()
    const home = homeWith({
      "t1-01.json": READ,
      "t1-02.json": {
        kind: "read",
        value: JSON.stringify({ ...FILE, title: "Another" }),
      },
    })
    const runtime = runtimeOver(home, store)
    for (const name of ["t1-01", "t1-02"]) {
      await store.keep(
        {
          name,
          title: FILE.title,
          oneLine: FILE.oneLine,
          body: JSON.stringify(JSON.parse(VALID), null, 2),
        },
        AT
      )
    }
    runtime.keepFromHome(named(home, "t1-01.json"))
    await settle()
    expect(runtime.getSnapshot().keeping.report?.kept).toEqual([
      `${FILE.title} is already on this phone.`,
    ])
    runtime.keepFromHome(named(home, "t1-02.json"))
    await settle()
    expect(runtime.getSnapshot().keeping.report?.left).toEqual([
      expect.stringMatching(
        /^This phone already holds a different file named t1-02\./
      ),
    ])
  })

  it("keeps many in turn, passing over one home lost, and one tapped beside them after", async () => {
    const store = memoryStore()
    const home = homeWith({
      "t1-01.json": READ,
      "t1-02.json": { kind: "gone" },
      "t1-03.json": READ,
      "t1-04.json": READ,
    })
    const runtime = runtimeOver(home, store)
    runtime.look()
    await settle()
    const many = runtime.keepManyFromHome(
      ["t1-01.json", "t1-02.json", "t1-03.json"],
      () => true
    )
    runtime.keepFromHome(named(home, "t1-04.json"))
    await expect(many).resolves.toBe(2)
    await settle()
    expect([...store.bodies.keys()]).toEqual(["t1-01", "t1-03", "t1-04"])
    expect(runtime.getSnapshot().keeping.report).toMatchObject({
      kept: [`Kept ${FILE.title} on this phone. It plays offline.`],
      left: ["Title of t1-02.json wasn't kept: home no longer has it."],
    })
  })

  it("stops many at what the next would meet too: no answer, or a full phone", async () => {
    const names = ["t1-01.json", "t1-02.json", "t1-03.json"]
    const away = homeWith({
      "t1-01.json": { kind: "away" },
      "t1-02.json": READ,
      "t1-03.json": READ,
    })
    const runtime = runtimeOver(away)
    runtime.look()
    await settle()
    await expect(runtime.keepManyFromHome(names, () => true)).resolves.toBe(0)
    expect(away.asked).toEqual(["list", "t1-01.json"])
    expect(runtime.getSnapshot().keeping.report?.left).toEqual([
      expect.stringMatching(/^Title of t1-01.json wasn't kept: home didn't/),
      "2 more weren't kept.",
    ])

    const home = homeWith({
      "t1-01.json": READ,
      "t1-02.json": READ,
      "t1-03.json": READ,
    })
    const full = runtimeOver(home, {
      ...memoryStore(),
      keep: () => Promise.resolve("full"),
    })
    full.look()
    await settle()
    await expect(full.keepManyFromHome(names, () => true)).resolves.toBe(0)
    expect(home.asked).toEqual(["list", "t1-01.json"])
    expect(full.getSnapshot().keeping.report).toMatchObject({
      left: [
        "Title of t1-01.json wasn't kept: this phone is full.",
        "2 more weren't kept.",
      ],
      full: { wayOut: { page: "phoneStorage" } },
    })
  })
})
