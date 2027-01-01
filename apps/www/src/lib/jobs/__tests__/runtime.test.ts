import { inMemoryStorage } from "@some-ui/core-utils"
import type { HomeCall, HomeExchanged, KeyedStorage } from "@some-ui/core-utils"
import type { Digest } from "@some-ui/job-desk"
import { DecisionsSchema } from "@some-ui/job-desk"
import { describe, expect, it, vi } from "vitest"

import { UNREAD_RECORDS } from "@/test-support/unread-record"
import { isFile } from "@/lib/jobs/files"
import { FORM_USE_KEY } from "@/lib/jobs/form-use"
import { exchangeJobs, JOBS_BRINGS } from "@/lib/jobs/home"
import type { JobEvent, PickRef, VoiceNote } from "@/lib/jobs/model"
import { DIGESTS_KEPT, EMPTY, UNTOUCHED_MAX } from "@/lib/jobs/model"
import { NO_NOTICE } from "@/lib/jobs/notice"
import type { NoticeAsked, NoticePort } from "@/lib/jobs/runtime"
import { createJobsRuntime } from "@/lib/jobs/runtime"
import { homeOutbox } from "@/lib/jobs/sent"
import {
  EventSchema,
  openStored,
  STORAGE_KEY,
  writeStored,
} from "@/lib/jobs/stored"
import {
  draftVoice,
  formTakes,
  pickOwner,
  SCOUT_OWNER,
} from "@/lib/jobs/voice-forms"

import { digest, ports, run } from "./fixture"

const blob = (text: string): Blob =>
  new Blob([text], { type: "application/json" })

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

describe("createJobsRuntime", () => {
  it("opens a picked digest, and a later pick wins over one still being read", async () => {
    const runtime = createJobsRuntime(ports())
    let release: (text: string) => void = () => undefined
    const slow = Object.assign(new Blob([]), {
      text: (): Promise<string> => new Promise<string>((r) => (release = r)),
    })
    runtime.open(slow)
    runtime.open(blob(JSON.stringify(digest("2026-10-18"))))
    await settle()
    release(JSON.stringify(digest("2026-10-01")))
    await settle()
    expect(runtime.getSnapshot().state.current).toBe("2026-10-18")
    expect(runtime.getSnapshot().state.digests).toHaveLength(1)
  })

  it("says so when a full phone can't keep that I put an email left in my inbox aside (C3227)", () => {
    const base = ports()
    let full = false
    const runtime = createJobsRuntime({
      ...base,
      storage: {
        ...base.storage,
        getItem: (key) => base.storage.getItem(key),
        setItem: (key, value): void => {
          if (full) throw new Error("full")
          base.storage.setItem(key, value)
        },
      },
    })
    runtime.keeping.fetched([], [], true)
    full = true
    expect(runtime.putAskLeftAside()).toBe(false)
    expect(runtime.getSnapshot().problem).not.toBeNull()
    full = false
    expect(runtime.putAskLeftAside()).toBe(true)
  })

  it("says why a file isn't a digest", async () => {
    const runtime = createJobsRuntime(ports())
    runtime.open(blob("{}"))
    await settle()
    expect(runtime.getSnapshot().importing).toMatchObject({ kind: "rejected" })
  })

  it("keeps the record between launches, and starts again past an unreadable one", async () => {
    const p = ports()
    const runtime = createJobsRuntime(p)
    runtime.open(blob(JSON.stringify(digest("2026-10-18"))))
    await settle()
    expect(createJobsRuntime(p).getSnapshot().state.current).toBe("2026-10-18")

    // A record kept before the phone noted when home last answered opens
    // with none.
    const noted = p.storage.getItem(STORAGE_KEY) ?? ""
    expect(noted).toContain(',"lookedAt":null')
    expect(noted).toContain(',"refusedBy":null')
    p.storage.setItem(STORAGE_KEY, noted.replace(',"lookedAt":null', ""))
    expect(createJobsRuntime(p).getSnapshot().state.home.lookedAt).toBeNull()

    // One kept before a refusal named home's version (#4311) opens whole too.
    p.storage.setItem(STORAGE_KEY, noted.replace(',"refusedBy":null', ""))
    const old = createJobsRuntime(p).getSnapshot().state
    expect(old.home.refusedBy).toBeNull()
    expect(old.current).toBe("2026-10-18")
    p.storage.setItem(STORAGE_KEY, noted)

    // A record kept before the phone read the runs' records has none, and a
    // stored run this build can't read is left out, the record kept.
    const before = p.storage.getItem(STORAGE_KEY) ?? ""
    expect(before).toContain(',"runs":null')
    const good = run("2026-10-18T14:52:07Z")
    const odd = { routine: "jobs", outcome: "fine" }
    p.storage.setItem(
      STORAGE_KEY,
      before.replace(',"runs":null', `,"runs":${JSON.stringify([good, odd])}`)
    )
    expect(createJobsRuntime(p).getSnapshot().state).toMatchObject({
      current: "2026-10-18",
      home: { runs: [good] },
    })
    p.storage.setItem(STORAGE_KEY, before.replace(',"runs":null', ""))
    expect(createJobsRuntime(p).getSnapshot().state.home.runs).toBeNull()

    // A record the first Jobs build kept has no `home`: it opens, not kept there.
    const kept: unknown = JSON.parse(p.storage.getItem(STORAGE_KEY) ?? "{}")
    const firstBuild = Object.fromEntries(
      Object.entries(kept ?? {}).filter(([key]) => key !== "home")
    )
    p.storage.setItem(STORAGE_KEY, JSON.stringify(firstBuild))
    expect(createJobsRuntime(p).getSnapshot().state).toMatchObject({
      current: "2026-10-18",
      home: { held: [], refused: [], refusedFiles: [] },
    })

    p.storage.setItem(STORAGE_KEY, "{torn")
    const fresh = createJobsRuntime(p)
    expect(fresh.getSnapshot().state.digests).toEqual([])
    expect(fresh.getSnapshot().readOnly).toBe(false)
  })

  it.each([0, -2, -26, 48])(
    "files a day's untouched picks once, the clock moved %s hours since the digest was opened (JFO1)",
    async (hours) => {
      let now = new Date("2026-10-20T17:00:00Z")
      const p = ports({
        now: () => now,
        dayOf: (at) => at.toISOString().slice(0, 10),
      })
      let runtime = createJobsRuntime(p)
      runtime.open(blob(JSON.stringify(digest("2026-10-17"))))
      await settle()
      now = new Date(now.getTime() + hours * 3_600_000)
      let filed = 0
      for (let run = 0; run < 6; run += 1) {
        // The app closed between, half way.
        if (run === 3) runtime = createJobsRuntime(p)
        const file = runtime.keeping.outgoing("decisions")
        if (!isFile(file)) continue
        expect(runtime.keeping.filed("decisions", file)).toBe(true)
        filed += 1
      }
      expect(filed).toBe(1)
      // Right again, it has nothing more to say.
      now = new Date("2026-10-20T18:00:00Z")
      expect(runtime.keeping.outgoing("decisions")).toBeNull()
    }
  )

  it.each([2, 5 * 86_400])(
    "files the untouched picks of a day opened after a file was, the clock put back %s seconds between (JFO1)",
    (seconds) => {
      let now = new Date("2026-10-20T17:00:03Z")
      const runtime = createJobsRuntime(
        ports({
          now: () => now,
          dayOf: (at) => at.toISOString().slice(0, 10),
        })
      )
      const said: Array<ReadonlyArray<string>> = []
      const file = (): void => {
        const made = runtime.keeping.outgoing("decisions")
        if (!isFile(made)) return
        expect(runtime.keeping.filed("decisions", made)).toBe(true)
        said.push(made.untouched)
      }
      runtime.keeping.fetched([digest("2026-10-14")], undefined)
      now = new Date(now.getTime() + 1_000)
      file()
      now = new Date(now.getTime() - seconds * 1_000)
      runtime.keeping.fetched([digest("2026-10-13")], undefined)
      for (let day = 0; day < 8; day += 1) {
        file()
        now = new Date(now.getTime() + 86_400_000)
      }
      expect(said).toEqual([["2026-10-14"], ["2026-10-13"]])
    }
  )

  describe("a day's untouched picks a morning run missed (JFO1, #4395)", () => {
    /** A runtime on a clock the test sets, and its exchange's filing. */
    const phone = (
      at: string
    ): {
      runtime: () => ReturnType<typeof createJobsRuntime>
      reopen: () => void
      set: (at: string) => void
      file: () => { name: string; untouched: ReadonlyArray<string> } | null
    } => {
      let now = new Date(at)
      const p = ports({
        now: () => now,
        dayOf: (when) => when.toISOString().slice(0, 10),
      })
      let runtime = createJobsRuntime(p)
      return {
        runtime: () => runtime,
        reopen: (): void => {
          runtime = createJobsRuntime(p)
        },
        set: (next): void => {
          now = new Date(next)
        },
        file: (): { name: string; untouched: ReadonlyArray<string> } | null => {
          const made = runtime.keeping.outgoing("decisions")
          if (!isFile(made)) return null
          expect(runtime.keeping.filed("decisions", made)).toBe(true)
          return { name: made.name, untouched: made.untouched }
        },
      }
    }
    const reading = (day: string, read: ReadonlyArray<string>): Digest => ({
      ...digest(day),
      read: [...read],
    })

    it("are said again once by the file after it, though it carried no step, and once more if that is missed too", () => {
      const on = phone("2026-10-16T17:00:00Z")
      on.runtime().keeping.fetched([digest("2026-10-15")])
      const first = on.file()
      expect(first?.untouched).toEqual(["2026-10-15"])
      expect(on.file()).toBeNull()

      on.set("2026-10-22T17:00:00Z")
      on.runtime().keeping.fetched([reading("2026-10-22", [])])
      on.reopen()
      const second = on.file()
      expect(second?.untouched).toEqual(["2026-10-15"])
      expect(second?.name).not.toBe(first?.name)
      expect(on.file()).toBeNull()

      on.set("2026-10-23T17:00:00Z")
      on.runtime().keeping.fetched([reading("2026-10-23", [])])
      expect(on.file()?.untouched).toEqual(["2026-10-15", "2026-10-22"])
      expect(on.file()).toBeNull()
    })

    it("are not said again once a run named the file, or the one that said them again", () => {
      const on = phone("2026-10-16T17:00:00Z")
      on.runtime().keeping.fetched([digest("2026-10-15")])
      const first = on.file()
      on.set("2026-10-22T17:00:00Z")
      on.runtime().keeping.fetched([reading("2026-10-22", [first?.name ?? ""])])
      expect(on.file()).toBeNull()

      const other = phone("2026-10-16T17:00:00Z")
      other.runtime().keeping.fetched([digest("2026-10-15")])
      other.file()
      other.set("2026-10-22T17:00:00Z")
      other.runtime().keeping.fetched([reading("2026-10-22", [])])
      const again = other.file()
      other.set("2026-10-23T17:00:00Z")
      other
        .runtime()
        .keeping.fetched([reading("2026-10-23", [again?.name ?? ""])])
      expect(other.file()?.untouched).toEqual(["2026-10-22"])
    })

    it.each([
      ["none", false],
      ["one", true],
    ])(
      "are not said again once a run named the file while the clock was ahead, now put right, a step in it: %s",
      (_, stepped) => {
        const on = phone("2026-10-20T17:00:00Z")
        on.runtime().keeping.fetched([digest("2026-10-19")])
        const [{ picks }] = on.runtime().getSnapshot().state.digests
        if (stepped)
          on.runtime().record({
            type: "archived",
            day: "2026-10-19",
            pickId: picks[0].id,
            fingerprint: picks[0].fingerprint,
          })
        const first = on.file()
        expect(first?.untouched).toEqual(["2026-10-19"])
        on.set("2026-10-22T18:00:00Z")
        on.runtime().keeping.fetched([
          reading("2026-10-21", [first?.name ?? ""]),
        ])
        on.set("2026-10-22T16:00:00Z")
        on.runtime().keeping.fetched([reading("2026-10-22", [])])
        expect(on.file()?.untouched ?? []).not.toContain("2026-10-19")
      }
    )

    it("are said again once for a run that missed them, though with the clock ahead, now put right", () => {
      const on = phone("2026-10-20T17:00:00Z")
      on.runtime().keeping.fetched([digest("2026-10-19")])
      const [{ picks }] = on.runtime().getSnapshot().state.digests
      on.runtime().record({
        type: "archived",
        day: "2026-10-19",
        pickId: picks[0].id,
        fingerprint: picks[0].fingerprint,
      })
      on.file()
      on.set("2026-10-21T16:00:00Z")
      on.runtime().keeping.fetched([reading("2026-10-21", [])])
      on.set("2026-10-21T20:00:00Z")
      expect(on.file()?.untouched).toEqual(["2026-10-19"])
      on.set("2026-10-21T17:30:00Z")
      expect(on.file()).toBeNull()
    })

    it("are not said again once the phone may have let go of the run that read them", () => {
      const on = phone("2026-10-16T17:00:00Z")
      on.runtime().keeping.fetched([digest("2026-10-15")])
      const [{ picks }] = on.runtime().getSnapshot().state.digests
      // A step keeps the digest here past the newest `DIGESTS_KEPT`.
      on.runtime().record({
        type: "archived",
        day: "2026-10-15",
        pickId: picks[0].id,
        fingerprint: picks[0].fingerprint,
      })
      expect(on.file()?.untouched).toEqual(["2026-10-15"])
      on.set("2026-12-20T17:00:00Z")
      on.runtime().keeping.fetched(
        Array.from({ length: DIGESTS_KEPT + 1 }, (_, i) =>
          reading(
            new Date(Date.UTC(2026, 9, 20 + i)).toISOString().slice(0, 10),
            []
          )
        )
      )
      const { digests } = on.runtime().getSnapshot().state
      expect(digests.map(({ day }) => day)).toContain("2026-10-15")
      const { untouched = [] } = on.file() ?? {}
      expect(untouched).toContain("2026-11-19")
      expect(untouched).not.toContain("2026-10-15")
    })

    it("leave out a pick decided since", () => {
      const on = phone("2026-10-16T17:00:00Z")
      on.runtime().keeping.fetched([digest("2026-10-15")])
      on.file()
      on.set("2026-10-22T17:00:00Z")
      on.runtime().keeping.fetched([reading("2026-10-22", [])])
      const [pick] = on.runtime().getSnapshot().state.digests[0].picks
      on.runtime().record({
        type: "archived",
        day: "2026-10-15",
        pickId: pick.id,
        fingerprint: pick.fingerprint,
      })
      const made = on.runtime().keeping.outgoing("decisions")
      if (!isFile(made)) throw new Error("expected a file")
      const said = DecisionsSchema.parse(JSON.parse(made.json)).picks
      expect(
        said.filter(({ pickId }) => pickId === pick.id).map((p) => p.decision)
      ).toEqual(["archived"])
      expect(said.some(({ decision }) => decision === "untouched")).toBe(true)
    })

    it.each([false, true])(
      "are said once where a file was made with the clock back past a run already here, and the clock put right (app started again: %s)",
      (restarted) => {
        const on = phone("2026-10-20T17:00:00Z")
        on.runtime().keeping.fetched([
          digest("2026-10-17"),
          digest("2026-10-20"),
        ])
        const [, { picks }] = on.runtime().getSnapshot().state.digests
        on.runtime().record({
          type: "archived",
          day: "2026-10-20",
          pickId: picks[0].id,
          fingerprint: picks[0].fingerprint,
        })
        on.set("2026-10-19T15:00:00Z")
        const first = on.file()
        expect(first?.untouched).toEqual(["2026-10-17"])
        if (restarted) on.reopen()
        on.set("2026-10-20T18:00:00Z")
        // The run of 10-20 came before the file: it passed nothing by.
        expect(on.file()).toBeNull()
        // One after it that didn't name it did.
        on.set("2026-10-21T17:00:00Z")
        on.runtime().keeping.fetched([reading("2026-10-21", [])])
        expect(on.file()?.untouched).toContain("2026-10-17")
        expect(on.file()).toBeNull()
      }
    )
  })

  describe("a day's untouched picks, with two phones on one home (JFO1, #4395)", () => {
    type On = {
      set: (at: string) => void
      sync: () => void
      file: () => ReadonlyArray<string> | null
      fetched: (digests: ReadonlyArray<Digest>) => void
      archive: (day: string, pick: number) => void
      names: () => ReadonlyArray<string>
    }
    /** Phones whose exchanges share one home's record. */
    const home = (
      takes = true
    ): { phone: (name: string) => On; held: Array<JobEvent> } => {
      const held: Array<JobEvent> = []
      const phone = (name: string): On => {
        let now = new Date("2026-10-19T15:00:00Z")
        let n = 0
        let first = true
        const runtime = createJobsRuntime(
          ports({
            now: () => now,
            dayOf: (when) => when.toISOString().slice(0, 10),
            newId: () => `${name}${(n += 1)}`,
          })
        )
        const push = (): void => {
          const going = homeOutbox(runtime.keeping.state())
          held.push(...going)
          runtime.keeping.answered(
            going.map(({ id }) => id),
            []
          )
        }
        const names: Array<string> = []
        return {
          set: (at): void => {
            now = new Date(at)
          },
          sync: (): void => {
            push()
            runtime.keeping.merged([...held], first, 0)
            first = false
          },
          file: (): ReadonlyArray<string> | null => {
            const made = runtime.keeping.outgoing("decisions")
            if (!isFile(made)) return null
            // As home answers a name another phone's file has.
            if (held.some((e) => e.type === "shared" && e.file === made.name)) {
              runtime.keeping.fileTaken(made.name)
              return null
            }
            expect(runtime.keeping.filed("decisions", made, takes)).toBe(true)
            names.push(made.name)
            push()
            return made.untouched
          },
          fetched: (digests): void => runtime.keeping.fetched(digests),
          archive: (day, pick): void => {
            const found = runtime
              .getSnapshot()
              .state.digests.find((d) => d.day === day)?.picks[pick]
            if (found === undefined) throw new Error("no such pick")
            runtime.record({
              type: "archived",
              day,
              pickId: found.id,
              fingerprint: found.fingerprint,
            })
          },
          names: () => names,
        }
      }
      return { phone, held }
    }
    const reading = (day: string, read: ReadonlyArray<string>): Digest => ({
      ...digest(day),
      read: [...read],
    })

    it("are said by one of them where the other's file, made after they came, said others", () => {
      const { phone } = home()
      const [a, b] = [phone("a"), phone("b")]
      for (const on of [a, b]) {
        on.sync()
        on.fetched([digest("2026-10-18")])
      }
      a.set("2026-10-19T16:00:00Z")
      a.archive("2026-10-18", 0)
      a.archive("2026-10-18", 1)
      a.sync()
      const said = [a.file()]
      a.fetched([digest("2026-10-19")])
      b.set("2026-10-20T15:00:00Z")
      b.sync()
      b.archive("2026-10-18", 1)
      b.sync()
      said.push(b.file())
      b.fetched([digest("2026-10-19")])
      a.set("2026-10-20T15:05:00Z")
      a.sync()
      said.push(a.file())
      for (const at of ["16", "17", "18"]) {
        for (const on of [b, a]) {
          on.set(`2026-10-20T${at}:00:00Z`)
          on.sync()
          said.push(on.file())
        }
      }
      expect(
        said.flatMap((days) => days ?? []).filter((day) => day === "2026-10-19")
      ).toEqual(["2026-10-19"])
    })

    it("a run missed are said again by one phone, whose file the other then finds", () => {
      const { phone } = home()
      const [a, b] = [phone("a"), phone("b")]
      for (const on of [a, b]) {
        on.sync()
        on.fetched([digest("2026-10-18")])
      }
      // Each files before it reads the other's: both say it.
      expect(a.file()).toEqual(["2026-10-18"])
      const taken = b.file()
      expect(taken ?? b.file()).toEqual(["2026-10-18"])
      for (const on of [a, b]) {
        on.set("2026-10-20T17:00:00Z")
        on.sync()
        on.fetched([reading("2026-10-20", [])])
      }
      expect(a.file()).toEqual(["2026-10-18"])
      b.sync()
      expect(b.file()).toBeNull()
      a.sync()
      expect(a.file()).toBeNull()
    })

    it("a run missed are said again by the phone that said them, not the other", () => {
      const { phone } = home()
      const [a, b] = [phone("a"), phone("b")]
      for (const on of [a, b]) {
        on.sync()
        on.fetched([digest("2026-10-18")])
      }
      expect(a.file()).toEqual(["2026-10-18"])
      for (const on of [b, a]) {
        on.set("2026-10-20T17:00:00Z")
        on.sync()
        on.fetched([reading("2026-10-20", [])])
      }
      expect(b.file()).toBeNull()
      expect(a.file()).toEqual(["2026-10-18"])
    })

    it("aren't said again for a file a run missed where the other phone's may still be read", () => {
      const { phone } = home()
      const [a, b] = [phone("a"), phone("b")]
      for (const on of [a, b]) {
        on.sync()
        on.fetched([digest("2026-10-18")])
      }
      expect(a.file()).toEqual(["2026-10-18"])
      b.set("2026-10-20T16:30:00Z")
      expect(b.file()).toEqual(["2026-10-18"])
      a.set("2026-10-20T17:00:00Z")
      a.sync()
      a.fetched([reading("2026-10-20", [])])
      expect(a.file()).toBeNull()
      a.set("2026-10-21T17:00:00Z")
      a.fetched([reading("2026-10-21", b.names())])
      expect(a.file()).not.toContain("2026-10-18")
    })

    it("a run missed are said again though home was read between the other phone's share and its arrival", () => {
      const { phone, held } = home()
      const [a, b] = [phone("a"), phone("b")]
      for (const on of [a, b]) {
        on.sync()
        on.fetched([digest("2026-10-18")])
      }
      expect(a.file()).toEqual(["2026-10-18"])
      // Its arrival isn't sent yet: b can't tell it went.
      const arrived = held.pop()
      expect(arrived?.type).toBe("arrived")
      b.sync()
      expect(b.file() ?? b.file()).toEqual(["2026-10-18"])
      if (arrived !== undefined) held.push(arrived)
      b.set("2026-10-20T17:00:00Z")
      b.sync()
      b.fetched([reading("2026-10-20", [])])
      expect(b.file()).toEqual(["2026-10-18"])
    })

    it("go with the share only where home takes them, none among them, and only a decisions file's", () => {
      const shares = (takes: boolean): ReadonlyArray<JobEvent> => {
        const { phone, held } = home(takes)
        const on = phone("a")
        on.sync()
        on.fetched([digest("2026-10-18"), digest("2026-10-17")])
        on.file()
        on.archive("2026-10-18", 0)
        on.file()
        return held.filter(({ type }) => type === "shared")
      }
      expect(shares(true)).toMatchObject([
        { untouched: ["2026-10-17", "2026-10-18"] },
        { untouched: [] },
      ])
      for (const share of shares(false))
        expect(share).not.toHaveProperty("untouched")
      const runtime = createJobsRuntime(ports())
      runtime.addScout(
        {
          url: "https://example.com/1",
          title: "A job",
          why: "",
          postingText: null,
          track: "adjacent",
          family: "qa",
        },
        []
      )
      const file = runtime.keeping.outgoing("scouts")
      if (!isFile(file)) throw new Error("expected a file")
      runtime.keeping.filed("scouts", file, true)
      expect(
        runtime.keeping.state().log.find(({ type }) => type === "shared")
      ).not.toHaveProperty("untouched")
    })

    it("are left out of a share of more days than home keeps", () => {
      const share = (days: number): JobEvent | undefined => {
        const runtime = createJobsRuntime(ports({ dayOf: () => "2026-10-19" }))
        runtime.keeping.fetched([digest("2026-10-18")])
        const file = runtime.keeping.outgoing("decisions")
        if (!isFile(file)) throw new Error("expected a file")
        const untouched = Array.from({ length: days }, (_, i) =>
          new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10)
        )
        runtime.keeping.filed("decisions", { ...file, untouched }, true)
        return runtime.keeping.state().log.find(({ type }) => type === "shared")
      }
      expect(share(UNTOUCHED_MAX)).toHaveProperty("untouched")
      expect(share(UNTOUCHED_MAX + 1)).not.toHaveProperty("untouched")
    })

    it.each([
      ["takes them", true],
      ["doesn't", false],
    ])(
      "go with the share as home, waited for before the file goes, %s",
      async (_, takes) => {
        const order: Array<string> = []
        const runtime = createJobsRuntime(
          ports({
            dayOf: () => "2026-10-19",
            homeTakesUntouched: async (): Promise<boolean> => {
              order.push("waits")
              await settle()
              // Decided while the file waits: it says so.
              const { picks } = runtime.getSnapshot().state.digests[0]
              runtime.record({
                type: "archived",
                day: "2026-10-18",
                pickId: picks[0].id,
                fingerprint: picks[0].fingerprint,
              })
              order.push("said")
              return takes
            },
          })
        )
        runtime.keeping.fetched([digest("2026-10-18")])
        let filed = ""
        const send: HomeCall = (method, path, sent) => {
          if (method === "PUT") order.push(path.split("-")[0])
          if (path.startsWith("/jobs/files/")) filed = String(sent)
          const body =
            path === "/jobs" ? { events: [] } : { digests: [], runs: [] }
          return Promise.resolve({ status: 200, body: JSON.stringify(body) })
        }
        await exchangeJobs(runtime.keeping, send).catch(() => undefined)
        expect(order.slice(0, 3)).toEqual([
          "waits",
          "said",
          "/jobs/files/decisions",
        ])
        expect(
          DecisionsSchema.parse(JSON.parse(filed)).picks.map((p) => p.decision)
        ).toContain("archived")
        const share = runtime.keeping
          .state()
          .log.find(({ type }) => type === "shared")
        expect(share).toBeDefined()
        expect(Object.hasOwn(share ?? {}, "untouched")).toBe(takes)
      }
    )

    it("are kept with a share read back from home, so a restored phone knows what it said", () => {
      const share = {
        id: "s1",
        at: "2026-10-19T15:00:00.000Z",
        type: "shared",
        kind: "decisions",
        day: "2026-10-19",
        file: "decisions-2026-10-19.json",
        through: 0,
        voice: [],
        untouched: ["2026-10-17"],
      }
      expect(EventSchema.parse(share)).toEqual(share)
      const { phone, held } = home()
      held.push(EventSchema.parse(share), {
        id: "s2",
        at: "2026-10-19T15:00:00.000Z",
        type: "arrived",
        shareId: "s1",
      })
      const on = phone("a")
      on.sync()
      on.fetched([digest("2026-10-17"), digest("2026-10-18")])
      expect(on.file()).toEqual(["2026-10-18"])
    })
  })

  it("refuses every change when the storage can't be read", () => {
    const blocked: KeyedStorage = {
      getItem: () => {
        throw new Error("blocked")
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    }
    const runtime = createJobsRuntime(ports({ storage: blocked }))
    expect(runtime.getSnapshot().readOnly).toBe(true)
    expect(
      runtime.addOutcome("northwind avionics|software engineer|remote", "reply")
    ).toBe(false)
    expect(runtime.getSnapshot().problem).not.toBeNull()
    expect(runtime.getSnapshot().state.log).toEqual([])
  })

  it("says nothing of a reading, kept or not, and leaves what the next change I make says", () => {
    const memory = inMemoryStorage()
    let full = false
    const storage: KeyedStorage = {
      ...memory,
      setItem: (key, value) => {
        if (full) throw new Error("full")
        memory.setItem(key, value)
      },
    }
    const runtime = createJobsRuntime(ports({ storage }))
    runtime.keeping.fetched([digest("2026-10-18")])
    const pick = runtime.getSnapshot().state.digests[0].picks[0]
    const ref = {
      day: "2026-10-18",
      pickId: pick.id,
      fingerprint: pick.fingerprint,
    }
    full = true
    expect(runtime.read(ref)).toBe(false)
    expect(runtime.getSnapshot().problem).toBeNull()
    // Home answering with nothing new, unkept, says nothing either.
    runtime.keeping.fetched([])
    expect(runtime.getSnapshot().problem).toBeNull()
    expect(runtime.record({ type: "taken", ...ref })).toBe(false)
    expect(runtime.getSnapshot().problem).not.toBeNull()
    full = false
    expect(runtime.read(ref)).toBe(true)
    expect(runtime.getSnapshot().problem).not.toBeNull()
    expect(runtime.read(ref)).toBe(false)
  })

  it.each(UNREAD_RECORDS)(
    "SWP1: removes no note's audio at a start whose record %s",
    async (_, spoil) => {
      const p = ports()
      const note = { mimeType: "audio/webm", durationMs: 3_000, owner: "o" }
      writeStored(p.storage, { ...EMPTY, voice: [{ ...note, id: "v1" }] })
      await p.audio.put("v1", new Blob(["opus"]))
      await p.audio.put("v2", new Blob(["opus"]))
      spoil(p.storage, "some-ui:jobs", "some-ui:jobs:unreadable:")
      createJobsRuntime(p).sweep()
      await settle()
      expect(await p.audio.ids()).toEqual(["v1", "v2"])
      // Nor at the next, over the record begun since.
      const begun = createJobsRuntime(p)
      begun.open(blob(JSON.stringify(digest("2026-10-18"))))
      await settle()
      expect(openStored(p.storage).kind).toBe("kept")
      createJobsRuntime(p).sweep()
      await settle()
      expect(await p.audio.ids()).toEqual(["v1", "v2"])
    }
  )

  it("lets a voice note's audio go on home's word alone, never on its file's filing (LG1)", async () => {
    const p = ports()
    const note = { mimeType: "audio/webm", durationMs: 3_000, owner: "o" }
    writeStored(p.storage, {
      ...EMPTY,
      voice: [
        { ...note, id: "v1" },
        { ...note, id: "v2" },
      ],
    })
    await p.audio.put("v1", new Blob(["opus"]))
    await p.audio.put("v2", new Blob(["opus"]))
    const runtime = createJobsRuntime(p)
    runtime.open(blob(JSON.stringify(digest("2026-10-18"))))
    await settle()
    const pick = runtime.getSnapshot().state.digests[0].picks[1]
    expect(
      runtime.record({
        type: "passed",
        day: "2026-10-18",
        pickId: pick.id,
        fingerprint: pick.fingerprint,
        reasons: ["pay"],
        note: "",
        voice: ["v1"],
      })
    ).toBe(true)
    const file = runtime.keeping.outgoing("decisions")
    if (!isFile(file)) throw new Error("expected a file")
    expect(runtime.keeping.filed("decisions", file)).toBe(true)
    // The file names the note; its audio stays until home holds the note.
    await settle()
    expect(await p.audio.ids()).toEqual(["v1", "v2"])
    // Home's word lets it go, and only the note home holds.
    runtime.letGo(new Set(["v1", "never-heard"]))
    await settle()
    expect(await p.audio.ids()).toEqual(["v2"])
    expect(runtime.getSnapshot().state.voice.map((n) => n.id)).toEqual(["v2"])
    // The sweep leaves a note still listed.
    runtime.sweep()
    await settle()
    expect(await p.audio.ids()).toEqual(["v2"])
    // HEARD4: a note home deleted for good leaves, audio and entry; the
    // event that named it stays in the log.
    const logged = runtime.getSnapshot().state.log.length
    expect(runtime.letGo(new Set(["v2"]))).toBe(true)
    await settle()
    expect(await p.audio.ids()).toEqual([])
    expect(runtime.getSnapshot().state.voice).toEqual([])
    expect(runtime.getSnapshot().state.log).toHaveLength(logged)
  })

  it("KS1: keeps a note its record has no room for as any other, and finds it at the next start", async () => {
    vi.useFakeTimers()
    try {
      const memory = inMemoryStorage()
      let full = false
      const p = ports({
        now: () => new Date(Date.now()),
        storage: {
          ...memory,
          setItem: (key, value) => {
            if (full) throw new DOMException("full", "QuotaExceededError")
            memory.setItem(key, value)
          },
        },
      })
      const ids = ({
        getSnapshot,
      }: ReturnType<typeof createJobsRuntime>): ReadonlyArray<
        ReadonlyArray<string | undefined>
      > => getSnapshot().state.voice.map(({ id, standing }) => [id, standing])
      const runtime = createJobsRuntime(p)
      const talk = async (supersedes: string | null): Promise<void> => {
        runtime.voice.tap("o", supersedes)
        await vi.advanceTimersByTimeAsync(3_000)
        runtime.voice.tap("o")
        await vi.advanceTimersByTimeAsync(0)
      }
      await talk(null)
      full = true
      await talk("id1")
      expect(runtime.voice.getSnapshot().ended?.ending).toBe("kept")
      expect(runtime.getSnapshot().problem).toBeNull()
      const both = [
        ["id1", "earlier"],
        ["id2", undefined],
      ]
      expect(ids(runtime)).toEqual(both)
      // The app closed before anything more was kept.
      full = false
      const next = createJobsRuntime(p)
      expect(ids(next)).toEqual([["id1", undefined]])
      next.sweep()
      await vi.advanceTimersByTimeAsync(0)
      expect(ids(next)).toEqual(both)
      expect(ids(createJobsRuntime(p))).toEqual(both)
      // Let go, it doesn't come back, though its removal fails for a while.
      const { remove } = p.audio
      vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
      p.audio.remove = (): Promise<never> => Promise.reject(new Error("idb"))
      expect(next.letGo(new Set(["id2"]))).toBe(true)
      await vi.advanceTimersByTimeAsync(0)
      const still = createJobsRuntime(p)
      still.sweep()
      await vi.advanceTimersByTimeAsync(0)
      expect(ids(still)).toEqual([["id1", "earlier"]])
      p.audio.remove = remove
      const last = createJobsRuntime(p)
      last.sweep()
      await vi.advanceTimersByTimeAsync(0)
      expect(ids(last)).toEqual([["id1", "earlier"]])
      expect(await p.audio.ids()).toEqual(["id1"])
      expect(await p.audio.unlisted()).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ["a", "b", "c"],
    ["c", "b", "a"],
    ["b", "c", "a"],
  ])(
    "KS1: finds a note said twice again as it was, whatever order the shelf gives them (%s, %s, %s)",
    async (...order) => {
      const p = ports()
      const said = ["a", "b", "c"]
      for (const id of order) {
        const n = said.indexOf(id)
        const item = {
          id,
          mimeType: "audio/webm",
          durationMs: 3_000,
          owner: "o",
          // The phone's clock may have stood still, or gone back.
          at: `2026-12-23T12:00:0${String(2 - n)}.000Z`,
        }
        const entry = { item, supersedes: said[n - 1] ?? null }
        await p.audio.put(id, new Blob([id]), entry)
      }
      const runtime = createJobsRuntime(p)
      runtime.sweep()
      await vi.waitFor(() => {
        const { voice } = runtime.getSnapshot().state
        expect(voice.map(({ id, standing }) => [id, standing])).toEqual([
          ["a", "earlier"],
          ["b", "earlier"],
          ["c", undefined],
        ])
      })
    }
  )

  it("KS1: finds the notes of a record moved aside for something this build couldn't read then, each filed or not as it was (#4416)", async () => {
    const p = ports()
    const item = (id: string): object => ({
      id,
      mimeType: "audio/webm",
      durationMs: 3_000,
      owner: `of ${id}`,
      at: "2026-12-23T12:00:00.000Z",
    })
    // What filed it is in the log moved aside with it, and on home.
    const filed = {
      ...item("b"),
      standing: "earlier",
      filed: { ref: "scout", at: "2026-12-23T12:01:00.000Z" },
    }
    for (const id of ["a", "b", "c", "d"]) await p.audio.put(id, new Blob([id]))
    p.storage.setItem(
      "some-ui:jobs:unreadable:1",
      JSON.stringify({
        v: 1,
        log: "of a later build",
        voice: [item("a"), filed, { id: "c" }, { id: "d" }],
      })
    )
    const { setItem } = p.storage
    const voice = async (): Promise<ReturnType<typeof createJobsRuntime>> => {
      const runtime = createJobsRuntime(p)
      runtime.sweep()
      await vi.waitFor(() => {
        const { state } = runtime.getSnapshot()
        expect(state.voice).toHaveLength(2)
        expect(state.voice).toEqual(expect.arrayContaining([item("a"), filed]))
      })
      return runtime
    }
    // Over a start on a full phone too, where only the shelf says it.
    p.storage.setItem = (): void => {
      throw new DOMException("full", "QuotaExceededError")
    }
    await voice()
    p.storage.setItem = setItem
    await voice()
    const runtime = await voice()
    // Home deleted three for good, one this build can't read among them; the
    // other it can't read, which home didn't name, stays.
    expect(await runtime.letGoDeleted(new Set(["a", "b", "c"]))).toBe(true)
    await vi.waitFor(async () => expect(await p.audio.ids()).toEqual(["d"]))
  })

  it("lets no sound go on home's delete while the record can't be read, and says so", async () => {
    const p = ports()
    p.storage.setItem("some-ui:jobs", "{")
    const { setItem } = p.storage
    // Nor moved aside: the record is only read.
    p.storage.setItem = (): void => {
      throw new DOMException("full", "QuotaExceededError")
    }
    await p.audio.put("a", new Blob(["a"]))
    const runtime = createJobsRuntime(p)
    p.storage.setItem = setItem
    expect(runtime.getSnapshot().readOnly).toBe(true)
    expect(await runtime.letGoDeleted(new Set(["a"]))).toBe(false)
    expect(await p.audio.ids()).toEqual(["a"])
  })

  /** A phone whose record takes `room` more characters than it has. */
  const filling = (): {
    readonly p: ReturnType<typeof ports>
    readonly room: (more: number) => void
    readonly record: () => string
    readonly kill: (saved: string) => void
    readonly say: (
      id: string,
      item: object,
      over: string | null
    ) => Promise<void>
    /** The app opened anew, its start done. */
    readonly open: () => Promise<ReturnType<typeof createJobsRuntime>>
  } => {
    const memory = inMemoryStorage()
    let most = Number.POSITIVE_INFINITY
    const record = (): string => memory.getItem(STORAGE_KEY) ?? ""
    const p = ports({
      storage: {
        ...memory,
        setItem: (key, value) => {
          if (key === STORAGE_KEY && value.length > most)
            throw new DOMException("full", "QuotaExceededError")
          memory.setItem(key, value)
        },
      },
    })
    return {
      p,
      record,
      room: (more): void => {
        most = record().length + more
      },
      kill: (saved): void => memory.setItem(STORAGE_KEY, saved),
      say: (id, item, supersedes): Promise<void> =>
        p.audio.put(id, new Blob([id]), { item, supersedes }),
      open: async (): Promise<ReturnType<typeof createJobsRuntime>> => {
        const runtime = createJobsRuntime(p)
        runtime.sweep()
        await settle()
        return runtime
      },
    }
  }
  const note = (id: string, owner = "o", second = 2): VoiceNote => ({
    id,
    mimeType: "audio/webm",
    durationMs: 3_000,
    owner,
    at: `2026-12-23T12:00:0${String(second)}.000Z`,
  })
  const standings = (
    runtime: ReturnType<typeof createJobsRuntime>
  ): ReadonlyArray<ReadonlyArray<string | undefined>> =>
    runtime
      .getSnapshot()
      .state.voice.map(({ id, standing }) => [id, standing])
      .sort(([a = ""], [b = ""]) => a.localeCompare(b))

  it("KS1: notes redone twice with no room for them stay out of the draft, however much room a small change finds", async () => {
    const all = [
      ["a", "earlier"],
      ["b", "earlier"],
      ["c", undefined],
    ]
    let some = 0
    for (let more = 0; more < 420; more += 15) {
      const on = filling()
      await on.say("a", note("a", "o", 1), null)
      await on.open()
      // Its entry is cleared: the record was saved with it.
      await on.open()
      expect(await on.p.audio.unlisted()).toEqual([])
      on.room(0)
      await on.say("b", note("b", "o", 2), "a")
      await on.say("c", note("c", "long".repeat(200), 3), "b")
      const runtime = await on.open()
      expect(standings(runtime)).toEqual(all)
      on.room(more)
      if (runtime.addOutcome("f", "viewed")) some += 1
      for (const _start of [1, 2])
        expect(standings(await on.open()), String(more)).toEqual(all)
      // Home holds the last, and its going leaves the one before it earlier.
      on.room(100)
      expect((await on.open()).letGo(new Set(["c"]))).toBe(true)
      await settle()
      for (const _start of [1, 2])
        expect(standings(await on.open())).toEqual(all.slice(0, 2))
    }
    expect(some).toBeGreaterThan(5)
  })

  it.each([false, true])(
    "KS1: what a form filed with its event stays so where the event was stored, and only there (killed before it was saved: %s)",
    async (killed) => {
      const on = filling()
      await on.say("a", note("a", SCOUT_OWNER, 1), null)
      await on.open()
      await on.open()
      on.room(0)
      // Longer than any room there is here, so its entry alone has it.
      const long = { mimeType: `audio/webm;${"x".repeat(2_000)}` }
      await on.say("b", { ...note("b", SCOUT_OWNER, 2), ...long }, "a")
      on.room(1_000)
      const runtime = await on.open()
      runtime.voice.letGo("b", "phone")
      const saved = on.record()
      const isScouted = runtime.addScout(
        {
          url: "https://jobs.example/1",
          title: "t",
          why: "w",
          postingText: null,
          track: "software",
          family: null,
        },
        []
      )
      expect(isScouted).toBe(true)
      await settle()
      if (killed) on.kill(saved)
      const { state } = (await on.open()).getSnapshot()
      expect(state.log).toHaveLength(killed ? 0 : 1)
      expect(
        state.voice.map(({ id, standing, filed }) => [
          id,
          standing !== undefined,
          filed !== undefined,
        ])
      ).toEqual([
        ["a", true, !killed],
        ["b", true, !killed],
      ])
    }
  )

  describe("a form given up on (#2443)", () => {
    const OWNER = pickOwner("2026-10-18", "acme-swe", "debrief")
    const REFS = ["2026-10-18:acme-swe"]
    /** A phone with a note said on the 18th, now the 21st, and home's record. */
    const phone = async (
      record: ReadonlyArray<object>
    ): Promise<{
      p: ReturnType<typeof ports>
      open: () => Promise<ReturnType<typeof createJobsRuntime>>
      exchange: (on: ReturnType<typeof createJobsRuntime>) => Promise<unknown>
      /** Lets `days` go by. */
      wait: (days: number) => void
      /** Puts the app away, as it is before Android ends it. */
      putAway: () => void
    }> => {
      let now = new Date("2026-10-18T17:00:00Z")
      const wait = (days: number): void => {
        now = new Date(now.getTime() + days * 24 * 60 * 60 * 1000)
      }
      const away = new Set<() => void>()
      const p = ports({
        now: () => now,
        onVisibility: (listener) => {
          away.add(listener)
          return (): void => void away.delete(listener)
        },
      })
      const putAway = (): void => {
        for (const listener of away) listener()
        away.clear()
      }
      await p.audio.put("a", new Blob(["a"]), {
        item: { ...note("a", OWNER), at: now.toISOString() },
        supersedes: null,
      })
      const open = async (): Promise<ReturnType<typeof createJobsRuntime>> => {
        const runtime = createJobsRuntime(p)
        runtime.sweep()
        await settle()
        return runtime
      }
      await open()
      wait(3)
      const send: HomeCall = (method, path) =>
        Promise.resolve(
          method === "GET" && path === "/jobs"
            ? { status: 200, body: JSON.stringify({ events: record }) }
            : { status: 503, body: "" }
        )
      return {
        p,
        open,
        // The lane's run, then home's whole record read beside it.
        exchange: async (on): Promise<HomeExchanged> => {
          await exchangeJobs(on.keeping, send)
          return JOBS_BRINGS[2](on.keeping, send)
        },
        wait,
        putAway,
      }
    }
    const filed = (runtime: ReturnType<typeof createJobsRuntime>): unknown =>
      runtime.getSnapshot().state.voice.map((each) => each.filed?.ref)
    const filedAt = (
      runtime: ReturnType<typeof createJobsRuntime>
    ): Array<string | undefined> =>
      runtime.getSnapshot().state.voice.map((each) => each.filed?.at)
    const SAID = "2026-10-18T17:00:00.000Z"
    const TYPED = {
      form: "debrief",
      minutes: null,
      friction: null,
      chips: [],
      what: "I",
    } as const
    const taken = {
      id: "t1",
      at: "2026-10-18T18:00:00.000Z",
      type: "taken",
      day: "2026-10-18",
      pickId: "acme-swe",
      fingerprint: "a|b|c",
    }

    it("keeps the notes of a form open or used in the last days, and files those of any other once, in every order of using it or another, waiting, closing the app and an exchange", async () => {
      const STEPS = [
        "type",
        "type in another",
        "open or leave",
        "reload",
        "2 days",
        "exchange",
      ]
      const LONG = 4
      for (let n = 0; n < STEPS.length ** LONG; n += 1) {
        const order = Array.from(
          { length: LONG },
          (_, at) => STEPS[Math.floor(n / STEPS.length ** at) % STEPS.length]
        )
        const { open, exchange, wait, putAway } = await phone([])
        let runtime = await open()
        let leave: (() => void) | null = null
        let since = Number.POSITIVE_INFINITY
        let isFiled = false
        // Each ends with an exchange, whatever came before it.
        for (const step of [...order, "exchange"]) {
          switch (step) {
            case "type": {
              runtime.draft(OWNER, TYPED)
              since = 0
              break
            }
            case "type in another": {
              runtime.draft(pickOwner("2026-10-18", "other", "fit"), {
                form: "fit",
                note: "I",
              })
              break
            }
            case "open or leave": {
              if (leave === null) leave = runtime.formOpen(OWNER)
              else {
                leave()
                leave = null
              }
              since = 0
              break
            }
            case "reload": {
              // Killed: the form isn't left, it is gone.
              putAway()
              runtime = await open()
              leave = null
              break
            }
            case "2 days": {
              wait(2)
              // On the screen it is in use all the while.
              if (leave === null) since += 2
              break
            }
            case "exchange": {
              await exchange(runtime)
              isFiled ||= leave === null && since >= 3
              const said = order.join(", ")
              expect(filed(runtime), said).toEqual(isFiled ? REFS : [undefined])
              expect(filedAt(runtime), said).toEqual([
                isFiled ? SAID : undefined,
              ])
              break
            }
            default: {
              throw new Error(`no such step: ${String(step)}`)
            }
          }
        }
      }
    })

    it("has its notes filed again, just as they were, when it was killed before that was saved, whether or not its record has them", async () => {
      for (const isLacking of [false, true]) {
        const { p, open, exchange, wait } = await phone([])
        const runtime = await open()
        const saved = p.storage.getItem(STORAGE_KEY) ?? ""
        await exchange(runtime)
        expect(filedAt(runtime)).toEqual([SAID])
        await settle()
        if (isLacking) {
          p.storage.removeItem(STORAGE_KEY)
          const [item] = runtime.getSnapshot().state.voice
          await p.audio.put("a", new Blob(["a"]), { item, supersedes: null })
        } else p.storage.setItem(STORAGE_KEY, saved)
        wait(1)
        const next = await open()
        await exchange(next)
        expect(filed(next)).toEqual(REFS)
        expect(filedAt(next)).toEqual([SAID])
      }
    })

    it("isn't one whose pick home's record says was taken, on a phone whose own was reset or lacks it", async () => {
      const { p, open, exchange } = await phone([taken])
      p.storage.setItem(STORAGE_KEY, "{torn")
      const runtime = await open()
      expect(filed(runtime)).toEqual([undefined])
      await exchange(runtime)
      expect(runtime.getSnapshot().state.log).toHaveLength(1)
      expect(filed(runtime)).toEqual([undefined])
      expect(formTakes(runtime.getSnapshot().state, OWNER)).toHaveLength(1)
    })

    it("isn't known while home holds an event this build can't read", async () => {
      const { open, exchange } = await phone([
        { ...taken, type: "from-a-later-build" },
      ])
      const later = await open()
      await exchange(later)
      expect(filed(later)).toEqual([undefined])
    })

    it("isn't one typed in by a build that didn't say when, or whose time the phone couldn't keep, once the app opens again", async () => {
      const { p, open, exchange, wait } = await phone([])
      const before = await open()
      before.draft(OWNER, TYPED)
      p.storage.removeItem(FORM_USE_KEY)
      wait(9)
      const runtime = await open()
      await exchange(runtime)
      expect(filed(runtime)).toEqual([undefined])
      wait(3)
      await exchange(runtime)
      expect(filed(runtime)).toEqual(REFS)
    })

    it("goes home though its draft was never cleared and another form is used every day, the app closing each night", async () => {
      const { open, exchange, wait, putAway } = await phone([])
      let runtime = await open()
      runtime.draft(OWNER, TYPED)
      const went: Array<unknown> = []
      for (let day = 1; day <= 5; day += 1) {
        wait(1)
        putAway()
        runtime = await open()
        // Away from home as the other form is used, the app closed since.
        runtime.draft(pickOwner("2026-10-18", "other", "fit"), {
          form: "fit",
          note: String(day),
        })
        putAway()
        runtime = await open()
        await exchange(runtime)
        went.push(...filedAt(runtime))
      }
      expect(went).toEqual([undefined, undefined, SAID, SAID, SAID])
    })

    it("is dated by its last day in any open copy, whichever writes last", async () => {
      const { open, exchange, wait } = await phone([])
      const [one, other] = [await open(), await open()]
      one.draft(OWNER, TYPED)
      wait(2)
      other.formOpen(OWNER)()
      one.draft(pickOwner("2026-10-18", "other", "fit"), {
        form: "fit",
        note: "I",
      })
      wait(1)
      await exchange(one)
      expect(filed(one)).toEqual([undefined])
      const next = await open()
      await exchange(next)
      expect(filed(next)).toEqual([undefined])
    })

    it("keeps one filed, when its record was lost before it was saved, out of a form recorded before the next exchange", async () => {
      const { p, open } = await phone([])
      p.storage.removeItem(STORAGE_KEY)
      await p.audio.put("a", new Blob(["a"]), {
        item: {
          ...note("a", OWNER),
          at: SAID,
          filed: { ref: REFS[0], at: SAID },
        },
        supersedes: null,
      })
      const runtime = await open()
      expect(filed(runtime)).toEqual(REFS)
      expect(formTakes(runtime.getSnapshot().state, OWNER)).toEqual([])
    })

    it("isn't one on the screen as its notes were last played or let go, though Android ended the app with no word", async () => {
      for (const act of ["play", "let go"]) {
        const { open, exchange, wait } = await phone([])
        const runtime = await open()
        runtime.formOpen(OWNER)
        wait(4)
        if (act === "play") runtime.voice.play("a")
        else runtime.voice.letGo("a", "phone")
        await settle()
        const next = await open()
        await exchange(next)
        expect(filed(next), act).toEqual([undefined])
      }
    })

    it("isn't one another open copy of the app was used in", async () => {
      const { open, exchange } = await phone([])
      const [one, other] = [await open(), await open()]
      one.draft(OWNER, TYPED)
      await exchange(other)
      expect(filed(other)).toEqual([undefined])
    })

    it("isn't one a take is under way in, nor known before the shelf is read", async () => {
      const { p, open, exchange } = await phone([])
      const recording = await open()
      recording.voice.tap(OWNER)
      await exchange(recording)
      expect(filed(recording)).toEqual([undefined])
      recording.voice.leave()

      await settle()
      const early = createJobsRuntime(p)
      await exchange(early)
      expect(filed(early)).toEqual([undefined])
      early.sweep()
      await settle()
      await exchange(early)
      expect(filed(early)).toEqual(REFS)
    })
  })

  it("KS1: a note its record has no room for keeps nothing else from being stored", async () => {
    const { p, say, room } = filling()
    await say("x", note("x", "o", 1), null)
    await say("d", note("d"), null)
    const first = createJobsRuntime(p)
    first.sweep()
    await settle()
    // Room for no more than it has: a long note, said over d.
    room(0)
    await say("y", note("y", "long".repeat(200)), "d")
    const runtime = createJobsRuntime(p)
    runtime.sweep()
    await settle()
    expect(standings(runtime)).toEqual([
      ["d", "earlier"],
      ["x", undefined],
      ["y", undefined],
    ])
    expect(runtime.letGo(new Set(["x"]))).toBe(true)
    await settle()
    expect((await p.audio.ids()).sort()).toEqual(["d", "y"])
    // And a small change, where there is room for it and not the note.
    room(170)
    expect(runtime.addOutcome("f", "viewed")).toBe(true)
    // Neither is lost by it, now or once there is room.
    const next = createJobsRuntime(p)
    next.sweep()
    await settle()
    const both = [
      ["d", "earlier"],
      ["y", undefined],
    ]
    expect(standings(next)).toEqual(both)
    expect(next.getSnapshot().state.log).toHaveLength(1)
    room(Number.POSITIVE_INFINITY)
    expect(next.addOutcome("f", "viewed")).toBe(true)
    expect(standings(createJobsRuntime(p))).toEqual(both)
  })

  it.each([false, true])(
    "KS1: a note set aside stays so though the app was killed before its record was saved (with it as said: %s)",
    async (had) => {
      vi.useFakeTimers()
      try {
        const memory = inMemoryStorage()
        const p = ports({ storage: memory })
        const on = createJobsRuntime(p)
        on.addOutcome("f", "viewed")
        const before = memory.getItem(STORAGE_KEY) ?? ""
        on.voice.tap("o")
        await vi.advanceTimersByTimeAsync(3_000)
        on.voice.tap("o")
        await vi.advanceTimersByTimeAsync(0)
        const saved = had ? (memory.getItem(STORAGE_KEY) ?? "") : before
        for (const { id } of on.getSnapshot().state.voice)
          on.voice.letGo(id, "phone")
        const { voice } = on.getSnapshot().state
        expect(voice.map(({ standing }) => standing)).toEqual(["set-aside"])
        await vi.advanceTimersByTimeAsync(0)
        for (const _kill of [1, 2]) {
          memory.setItem(STORAGE_KEY, saved)
          const next = createJobsRuntime(p)
          next.sweep()
          await vi.advanceTimersByTimeAsync(0)
          // With when it was, which home is told it by.
          expect(next.getSnapshot().state.voice).toEqual(voice)
        }
        createJobsRuntime(p).sweep()
        await vi.advanceTimersByTimeAsync(0)
        expect(await p.audio.unlisted()).toEqual([])
      } finally {
        vi.useRealTimers()
      }
    }
  )

  it("KS1: lets go of a note home deleted for good that only the shelf has, once that is read", async () => {
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const p = ports()
    const item = {
      id: "a",
      mimeType: "audio/webm",
      durationMs: 3_000,
      owner: "o",
      at: "2026-12-23T12:00:00.000Z",
    }
    await p.audio.put("a", new Blob(["a"]), { item, supersedes: null })
    const { ids } = p.audio
    let isShut = true
    p.audio.ids = (): Promise<Array<string>> =>
      isShut ? Promise.reject(new Error("idb")) : ids()
    const runtime = createJobsRuntime(p)
    expect(await runtime.letGoDeleted(new Set(["a"]))).toBe(false)
    isShut = false
    expect(await runtime.letGoDeleted(new Set(["a"]))).toBe(true)
    await vi.waitFor(async () => expect(await ids()).toEqual([]))
    expect(await p.audio.unlisted()).toEqual([])
    expect(runtime.getSnapshot().state.voice).toEqual([])
  })

  it("keeps a form's voice note under its owner, and Redo and Let go keep every note out of the draft (D2, D3)", async () => {
    vi.useFakeTimers()
    try {
      const p = ports({ now: () => new Date(Date.now()) })
      const runtime = createJobsRuntime(p)
      const { voice } = runtime
      const talk = async (supersedes: string | null = null): Promise<void> => {
        voice.tap("o", supersedes)
        await vi.advanceTimersByTimeAsync(3_000)
        voice.tap("o")
        await vi.advanceTimersByTimeAsync(0)
      }
      await talk()
      await talk()
      const [first, second] = runtime
        .getSnapshot()
        .state.voice.map(({ id }) => id)
      await talk(first)
      voice.letGo(String(second), "phone")
      const { state } = runtime.getSnapshot()
      expect(state.voice.map((n) => [n.owner, n.standing])).toEqual([
        ["o", "earlier"],
        ["o", "set-aside"],
        ["o", undefined],
      ])
      expect(draftVoice(state, "o")).toHaveLength(1)
      expect(formTakes(state, "o")).toHaveLength(3)
      expect(await p.audio.ids()).toHaveLength(3)
    } finally {
      vi.useRealTimers()
    }
  })

  it("sets a note aside only once its mark is owed, owing before it writes, and takes the mark back when the record won't keep the standing (LA13)", async () => {
    vi.useFakeTimers()
    try {
      let keeps = false
      let full = false
      const log: Array<string> = []
      const backing = inMemoryStorage()
      const p = ports({
        now: () => new Date(Date.now()),
        storage: {
          ...backing,
          setItem: (key: string, value: string): void => {
            if (value.includes("set-aside")) log.push("write")
            if (full) throw new DOMException("full", "QuotaExceededError")
            backing.setItem(key, value)
          },
        },
        marks: {
          owe: (id, at, from): boolean => {
            log.push(`owe ${id} ${at} ${from}`)
            return keeps
          },
          unowe: (id): void => {
            log.push(`unowe ${id}`)
          },
        },
      })
      const runtime = createJobsRuntime(p)
      const { voice } = runtime
      voice.tap("o", null)
      await vi.advanceTimersByTimeAsync(3_000)
      voice.tap("o")
      await vi.advanceTimersByTimeAsync(0)
      const id = String(runtime.getSnapshot().state.voice[0]?.id)
      const at = new Date(Date.now()).toISOString()

      // A mark storage won't keep: nothing is set aside, nothing written.
      voice.letGo(id, "phone")
      expect(runtime.getSnapshot().state.voice[0]?.standing).toBeUndefined()
      expect(log).toEqual([`owe ${id} ${at} jobs`])

      // A record that won't keep the standing: the mark is taken back.
      keeps = true
      full = true
      log.length = 0
      voice.letGo(id, "phone")
      expect(runtime.getSnapshot().state.voice[0]?.standing).toBeUndefined()
      expect(log).toEqual([`owe ${id} ${at} jobs`, "write", `unowe ${id}`])

      full = false
      log.length = 0
      voice.letGo(id, "phone")
      const note = runtime.getSnapshot().state.voice.at(0)
      expect(note?.standing).toBe("set-aside")
      expect(note?.setAsideAt).toBe(at)
      expect(log).toEqual([`owe ${id} ${at} jobs`, "write"])
    } finally {
      vi.useRealTimers()
    }
  })

  it("files what a run missed again, with the audio still on the phone (LG1)", async () => {
    let now = new Date("2026-10-18T19:00:00Z")
    const p = ports({ now: () => now })
    const note = { mimeType: "audio/webm", durationMs: 3_000, owner: "o" }
    writeStored(p.storage, { ...EMPTY, voice: [{ ...note, id: "v1" }] })
    await p.audio.put("v1", new Blob(["opus"]))
    const runtime = createJobsRuntime(p)
    runtime.open(blob(JSON.stringify(digest("2026-10-18"))))
    await settle()
    const [sw, ad] = runtime.getSnapshot().state.digests[0].picks
    runtime.record({
      type: "taken",
      day: "2026-10-18",
      pickId: sw.id,
      fingerprint: sw.fingerprint,
    })
    const first = runtime.keeping.outgoing("decisions")
    if (!isFile(first)) throw new Error("expected a file")
    expect(runtime.keeping.filed("decisions", first)).toBe(true)
    runtime.record({
      type: "passed",
      day: "2026-10-18",
      pickId: ad.id,
      fingerprint: ad.fingerprint,
      reasons: ["pay"],
      note: "",
      voice: ["v1"],
    })
    const second = runtime.keeping.outgoing("decisions")
    if (!isFile(second)) throw new Error("expected a file")
    expect(runtime.keeping.filed("decisions", second)).toBe(true)
    expect(runtime.keeping.outgoing("decisions")).toBeNull()

    // The next morning's run went by without reading what home filed, so
    // the next exchange files it all again, the note's audio still here.
    now = new Date("2026-10-19T17:00:00Z")
    runtime.keeping.fetched([digest("2026-10-19")], undefined)
    const again = runtime.keeping.outgoing("decisions")
    if (!isFile(again)) throw new Error("expected a file")
    expect(
      JSON.parse(again.json).picks.map((pk: { pickId: string }) => pk.pickId)
    ).toEqual(expect.arrayContaining([sw.id, ad.id]))
    expect(await p.audio.ids()).toEqual(["v1"])
  })

  it("records a file home took as shared and arrived, and offers it no more", async () => {
    const runtime = createJobsRuntime(ports())
    runtime.open(blob(JSON.stringify(digest("2026-10-18"))))
    await settle()
    const pick = runtime.getSnapshot().state.digests[0].picks[1]
    runtime.record({
      type: "passed",
      day: "2026-10-18",
      pickId: pick.id,
      fingerprint: pick.fingerprint,
      reasons: ["pay"],
      note: "",
      voice: [],
    })
    const file = runtime.keeping.outgoing("decisions")
    if (!isFile(file)) throw new Error("expected a file")

    expect(runtime.keeping.filed("decisions", file)).toBe(true)
    const [shared, arrived] = runtime.getSnapshot().state.log.slice(-2)
    expect(shared).toMatchObject({
      type: "shared",
      kind: "decisions",
      file: file.name,
      voice: [],
    })
    expect(arrived).toMatchObject({ type: "arrived", shareId: shared.id })
    expect(runtime.keeping.outgoing("decisions")).toBeNull()
  })

  it("gives a scout an id of its own, and dates an outcome today", () => {
    const runtime = createJobsRuntime(ports({ dayOf: () => "2026-10-19" }))
    expect(
      runtime.addScout(
        {
          url: "https://www.indeed.com/viewjob?jk=0123456789abcdef",
          title: "SDET · Second Dinner",
          why: "Game testing",
          postingText: null,
          track: "adjacent",
          family: "qa",
        },
        []
      )
    ).toBe(true)
    expect(
      runtime.addOutcome("tidewater analytics|data analyst|remote", "reply")
    ).toBe(true)
    const [scout, outcome] = runtime.getSnapshot().state.log
    expect(scout).toMatchObject({ type: "scout", scout: { id: "sc-id1" } })
    expect(outcome).toMatchObject({ type: "outcome", on: "2026-10-19" })
  })

  it("leaves a form's draft and a take in hand as they are while a read of home takes picks in (PULL2)", async () => {
    vi.useFakeTimers()
    try {
      const runtime = createJobsRuntime(
        ports({ now: () => new Date(Date.now()) })
      )
      runtime.draft("o", { form: "fit", note: "Half typed" })
      runtime.voice.tap("o", null)
      await vi.advanceTimersByTimeAsync(1_000)
      const take = runtime.voice.getSnapshot()
      const { drafts } = runtime.getSnapshot()

      const today = digest("2026-10-18")
      const send: HomeCall = (_method, path) =>
        Promise.resolve({
          status: 200,
          body: JSON.stringify(
            path.startsWith("/jobs/digests")
              ? { digests: [{ day: today.day, digest: today }] }
              : { events: [], runs: [] }
          ),
        })
      await JOBS_BRINGS[0](runtime.keeping, send)

      expect(runtime.getSnapshot().state.current).toBe(today.day)
      expect(runtime.getSnapshot().drafts).toEqual(drafts)
      expect(runtime.voice.getSnapshot()).toEqual(take)
      await vi.advanceTimersByTimeAsync(2_000)
      runtime.voice.tap("o")
      await vi.advanceTimersByTimeAsync(0)
      expect(runtime.getSnapshot().state.voice).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it("keeps each form's draft between launches, apart from the record, until what settles it is kept (JB1)", async () => {
    const p = ports()
    const runtime = createJobsRuntime(p)
    const day = digest("2026-10-18")
    runtime.open(blob(JSON.stringify(day)))
    await settle()
    const [first, second] = day.picks
    const refOf = (pick: typeof first): PickRef => ({
      day: day.day,
      pickId: pick.id,
      fingerprint: pick.fingerprint,
    })
    const record = runtime.getSnapshot().state
    const owner = (pick: typeof first, form: string): string =>
      `${day.day}/${pick.id}/${form}`
    const debrief = {
      form: "debrief",
      minutes: "20",
      friction: 2,
      chips: [],
      what: "Workday",
      result: "submitted",
    } as const
    runtime.draft(owner(first, "pass"), {
      form: "pass",
      reasons: ["pay"],
      note: "Too low",
    })
    runtime.draft(owner(second, "fit"), { form: "fit", note: "I ran it" })
    runtime.draft(owner(second, "debrief"), debrief)
    expect(createJobsRuntime(p).getSnapshot().state).toEqual(record)

    const relaunched = createJobsRuntime(p)
    expect(Object.keys(relaunched.getSnapshot().drafts)).toHaveLength(3)
    relaunched.record({
      type: "passed",
      ...refOf(first),
      reasons: ["pay"],
      note: "Too low",
      voice: [],
    })
    relaunched.record({ type: "taken", ...refOf(second) })
    relaunched.record({ type: "resume-ready", ...refOf(second) })
    relaunched.record({ type: "apply-opened", ...refOf(second) })
    relaunched.record({
      type: "fit-note",
      ...refOf(second),
      note: "I ran it",
      voice: [],
    })
    expect(Object.keys(relaunched.getSnapshot().drafts)).toEqual([
      owner(second, "debrief"),
    ])
    relaunched.record({
      type: "debrief",
      ...refOf(second),
      minutes: 20,
      friction: 2,
      chips: [],
      what: "Workday",
      voice: [],
      result: "submitted",
    })
    expect(createJobsRuntime(p).getSnapshot().drafts).toEqual({})
  })

  it("keeps the drafts it can read, copies the value aside first, and never writes over one it couldn't copy", () => {
    const kept = JSON.stringify({
      "2026-10-18/a/fit": { form: "fit", note: "I ran it" },
      x: { form: "gone" },
    })
    const p = ports()
    p.storage.setItem("some-ui:jobs:drafts", kept)
    const runtime = createJobsRuntime(p)
    expect(runtime.getSnapshot().drafts).toEqual({
      "2026-10-18/a/fit": { form: "fit", note: "I ran it" },
    })
    expect(p.storage.getItem("some-ui:jobs:drafts:unreadable:1")).toBe(kept)

    // A full phone: the copy aside fails, so the value stays as it was.
    const full = ports()
    full.storage.setItem("some-ui:jobs:drafts", kept)
    const setItem = full.storage.setItem.bind(full.storage)
    full.storage.setItem = (key, value): void => {
      if (key.includes(":unreadable:")) throw new Error("full")
      setItem(key, value)
    }
    const cramped = createJobsRuntime(full)
    cramped.draft("2026-10-18/b/fit", { form: "fit", note: "hi" })
    expect(full.storage.getItem("some-ui:jobs:drafts")).toBe(kept)
    expect(cramped.getSnapshot().problem).toMatch(/lasts only while Jobs/)
    expect(cramped.getSnapshot().drafts).toHaveProperty("2026-10-18/b/fit")
  })
})

describe("the arrival notice", () => {
  const asking = (
    ...answers: Array<NoticeAsked>
  ): { port: NoticePort; asked: () => number } => {
    let asked = 0
    return {
      port: {
        register: (): Promise<NoticeAsked> => {
          const answer = answers.at(Math.min(asked, answers.length - 1))
          asked += 1
          return Promise.resolve(answer ?? { kind: "failed" })
        },
      },
      asked: () => asked,
    }
  }

  it("is not offered where this build has no push service", () => {
    expect(createJobsRuntime(ports()).getSnapshot().notice.offered).toBe(false)
  })

  it("turned on, keeps the push service's token and owes it to home", async () => {
    const { port } = asking({ kind: "token", token: "t1" })
    const runtime = createJobsRuntime(ports({ notice: port }))
    expect(runtime.getSnapshot().notice.offered).toBe(true)
    runtime.wantNotice("run", true)
    expect(runtime.getSnapshot().notice.asking).toBe("run")
    await settle()
    expect(runtime.getSnapshot().state.home.notice).toEqual({
      token: "t1",
      kinds: {
        run: { wanted: true, filed: null, unoffered: false },
        reply: { wanted: false, filed: null, unoffered: false },
      },
    })
    expect(runtime.getSnapshot().notice).toEqual({
      offered: true,
      asking: null,
      why: null,
    })
  })

  it("turns the reply's notice on and off on its own, under the one token", async () => {
    const { port } = asking({ kind: "token", token: "t1" })
    const runtime = createJobsRuntime(ports({ notice: port }))
    runtime.wantNotice("run", true)
    await settle()
    runtime.wantNotice("reply", true)
    expect(runtime.getSnapshot().notice.asking).toBe("reply")
    await settle()
    expect(runtime.getSnapshot().state.home.notice.kinds.reply.wanted).toBe(
      true
    )
    runtime.wantNotice("reply", false)
    expect(runtime.getSnapshot().state.home.notice).toEqual({
      token: "t1",
      kinds: {
        run: { wanted: true, filed: null, unoffered: false },
        reply: { wanted: false, filed: null, unoffered: false },
      },
    })
  })

  it("is withdrawn in a build that can't be told, and says no when notifications are off", async () => {
    const gone = createJobsRuntime(
      ports({ notice: asking({ kind: "unavailable" }).port })
    )
    gone.wantNotice("reply", true)
    await settle()
    expect(gone.getSnapshot().notice.offered).toBe(false)
    expect(gone.getSnapshot().state.home.notice.kinds.reply.wanted).toBe(false)

    // Android's one permission serves both: a no turns off each kind home
    // holds no token for, not only the one asked for.
    const refused = createJobsRuntime(
      ports({ notice: asking({ kind: "not-allowed" }).port })
    )
    refused.wantNotice("run", true)
    refused.wantNotice("reply", true)
    await settle()
    expect(refused.getSnapshot().notice.why).toEqual({
      kinds: ["run", "reply"],
      reason: "not-allowed",
    })
    expect(refused.getSnapshot().state.home.notice.kinds.reply.wanted).toBe(
      false
    )
    expect(refused.getSnapshot().state.home.notice.kinds.run.wanted).toBe(false)
  })

  it("turned on both before the push service answers, and it fails, turns both off and says so under each", async () => {
    const failing = createJobsRuntime(
      ports({ notice: asking({ kind: "failed" }).port })
    )
    failing.wantNotice("run", true)
    failing.wantNotice("reply", true)
    await settle()
    expect(failing.getSnapshot().notice.why).toEqual({
      kinds: ["run", "reply"],
      reason: "failed",
    })
    expect(failing.getSnapshot().state.home.notice).toEqual(NO_NOTICE)

    // A kind home already holds a token for stays on.
    const p = ports()
    const held = createJobsRuntime({
      ...p,
      notice: asking({ kind: "token", token: "t1" }).port,
    })
    held.wantNotice("run", true)
    await settle()
    held.keeping.noticed({ type: "notice-filed", kind: "run", token: "t1" })
    const later = createJobsRuntime({
      ...p,
      notice: asking({ kind: "failed" }).port,
    })
    await settle()
    later.wantNotice("reply", true)
    await settle()
    expect(later.getSnapshot().notice.why).toEqual({
      kinds: ["reply"],
      reason: "failed",
    })
    expect(later.getSnapshot().state.home.notice.kinds.run).toEqual({
      wanted: true,
      filed: "t1",
      unoffered: false,
    })
  })

  it("keeps a kind on whose token the phone holds, home not yet told, when a later ask fails", async () => {
    let answer: NoticeAsked = { kind: "token", token: "t1" }
    const runtime = createJobsRuntime(
      ports({ notice: { register: () => Promise.resolve(answer) } })
    )
    runtime.wantNotice("run", true)
    await settle()
    answer = { kind: "failed" }
    runtime.wantNotice("reply", true)
    await settle()
    expect(runtime.getSnapshot().notice.why).toEqual({
      kinds: ["reply"],
      reason: "failed",
    })
    expect(runtime.getSnapshot().state.home.notice).toEqual({
      token: "t1",
      kinds: {
        run: { wanted: true, filed: null, unoffered: false },
        reply: { wanted: false, filed: null, unoffered: false },
      },
    })
  })

  it("turned on, off and on again, says a failure of the last ask under its switch", async () => {
    const answers: Array<(asked: NoticeAsked) => void> = []
    const runtime = createJobsRuntime(
      ports({
        notice: {
          register: () =>
            new Promise<NoticeAsked>((resolve) => {
              answers.push(resolve)
            }),
        },
      })
    )
    runtime.wantNotice("reply", true)
    runtime.wantNotice("reply", false)
    runtime.wantNotice("reply", true)
    expect(answers).toHaveLength(2)
    // The first ask was let go: its answer is not kept.
    answers[0]?.({ kind: "token", token: "early" })
    answers[1]?.({ kind: "failed" })
    await settle()
    expect(runtime.getSnapshot().notice).toEqual({
      offered: true,
      asking: null,
      why: { kinds: ["reply"], reason: "failed" },
    })
    expect(runtime.getSnapshot().state.home.notice).toEqual(NO_NOTICE)
  })

  it("lets an ask go when its switch is turned off, even on a record that can't be kept (WT1)", async () => {
    const blocked: KeyedStorage = {
      getItem: () => {
        throw new Error("blocked")
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    }
    const answers: Array<(asked: NoticeAsked) => void> = []
    const runtime = createJobsRuntime(
      ports({
        storage: blocked,
        notice: {
          register: () =>
            new Promise<NoticeAsked>((resolve) => {
              answers.push(resolve)
            }),
        },
      })
    )
    runtime.wantNotice("reply", true)
    expect(runtime.getSnapshot().notice.asking).toBe("reply")
    runtime.wantNotice("reply", false)
    expect(runtime.getSnapshot().notice.asking).toBeNull()
    // Its late answer is neither kept nor said.
    answers[0]?.({ kind: "failed" })
    await settle()
    expect(runtime.getSnapshot().notice.asking).toBeNull()
    expect(runtime.getSnapshot().notice.why).toBeNull()
  })

  it("lets an ask go when its switch is turned off and the record can't keep the off, asking nothing again (Codex on #4061)", async () => {
    let writable = true
    const p = ports()
    const storage: KeyedStorage = {
      getItem: (key) => p.storage.getItem(key),
      setItem: (key, value) => {
        if (!writable) throw new Error("full")
        p.storage.setItem(key, value)
      },
      removeItem: (key) => p.storage.removeItem(key),
    }
    const answers: Array<(asked: NoticeAsked) => void> = []
    const runtime = createJobsRuntime({
      ...p,
      storage,
      notice: {
        register: () =>
          new Promise<NoticeAsked>((resolve) => {
            answers.push(resolve)
          }),
      },
    })
    runtime.wantNotice("reply", true)
    expect(runtime.getSnapshot().state.home.notice.kinds.reply.wanted).toBe(
      true
    )
    writable = false
    runtime.wantNotice("reply", false)
    expect(runtime.getSnapshot().notice.asking).toBeNull()
    // No second ask for the kind just let go.
    expect(answers).toHaveLength(1)
    answers[0]?.({ kind: "token", token: "late" })
    await settle()
    expect(runtime.getSnapshot().state.home.notice.token).toBeNull()
  })

  it("asks again on start while it is on, for a token that changed", async () => {
    const p = ports()
    const first = asking({ kind: "token", token: "t1" })
    const runtime = createJobsRuntime({ ...p, notice: first.port })
    runtime.wantNotice("reply", true)
    await settle()
    const next = asking({ kind: "token", token: "t2" })
    const restarted = createJobsRuntime({ ...p, notice: next.port })
    await settle()
    expect(next.asked()).toBe(1)
    expect(restarted.getSnapshot().state.home.notice.token).toBe("t2")
  })

  it("opens a record kept before the kinds of notice with its run's notice as it was", () => {
    const p = ports()
    writeStored(p.storage, EMPTY)
    const kept = p.storage.getItem(STORAGE_KEY) ?? ""
    const kinds = `"notice":${JSON.stringify(NO_NOTICE)}`
    expect(kept).toContain(kinds)
    p.storage.setItem(
      STORAGE_KEY,
      kept.replace(kinds, '"notice":{"wanted":true,"token":"t1","filed":"t1"}')
    )
    expect(createJobsRuntime(p).getSnapshot().state.home.notice).toEqual({
      token: "t1",
      kinds: {
        run: { wanted: true, filed: "t1", unoffered: false },
        reply: { wanted: false, filed: null, unoffered: false },
      },
    })
  })

  it("turned off, keeps no late token as asked for", async () => {
    let answer: (asked: NoticeAsked) => void = () => undefined
    const runtime = createJobsRuntime(
      ports({
        notice: {
          register: () =>
            new Promise<NoticeAsked>((resolve) => {
              answer = resolve
            }),
        },
      })
    )
    runtime.wantNotice("run", true)
    runtime.wantNotice("run", false)
    answer({ kind: "token", token: "late" })
    await settle()
    expect(runtime.getSnapshot().state.home.notice).toEqual(NO_NOTICE)
  })

  it("turned off while its ask waits, asks for a kind still on in that kind's name", async () => {
    const answers: Array<(asked: NoticeAsked) => void> = []
    const runtime = createJobsRuntime(
      ports({
        notice: {
          register: () =>
            new Promise<NoticeAsked>((resolve) => {
              answers.push(resolve)
            }),
        },
      })
    )
    runtime.wantNotice("run", true)
    runtime.wantNotice("reply", true)
    runtime.wantNotice("reply", false)
    expect(runtime.getSnapshot().notice.asking).toBe("run")
    answers[2]?.({ kind: "not-allowed" })
    await settle()
    expect(runtime.getSnapshot().notice.why).toEqual({
      kinds: ["run"],
      reason: "not-allowed",
    })
    expect(runtime.getSnapshot().state.home.notice.kinds.run.wanted).toBe(false)
  })

  it("turned off while its ask waits, lets the ask go and takes the token asked for a kind still on", async () => {
    const answers: Array<(asked: NoticeAsked) => void> = []
    const runtime = createJobsRuntime(
      ports({
        notice: {
          register: () =>
            new Promise<NoticeAsked>((resolve) => {
              answers.push(resolve)
            }),
        },
      })
    )
    runtime.wantNotice("run", true)
    runtime.wantNotice("reply", true)
    runtime.wantNotice("reply", false)
    expect(answers).toHaveLength(3)
    // The reply's ask fails late: nothing is said under its switch.
    answers[1]?.({ kind: "failed" })
    answers[2]?.({ kind: "token", token: "t1" })
    await settle()
    expect(runtime.getSnapshot().notice.why).toBeNull()
    expect(runtime.getSnapshot().state.home.notice).toEqual({
      token: "t1",
      kinds: {
        run: { wanted: true, filed: null, unoffered: false },
        reply: { wanted: false, filed: null, unoffered: false },
      },
    })
  })
})
