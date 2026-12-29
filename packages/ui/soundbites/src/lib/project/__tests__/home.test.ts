/** @vitest-environment node */
import {
  heldByHome,
  letGoDeletedTakes,
  letGoHeldTakes,
  letGoOnDrive,
  notesForHome,
  waitingIds,
} from "@soundbites/lib/project/home"
import { memoryProjectStore } from "@soundbites/lib/project/memory-store"
import type { Project } from "@soundbites/lib/project/model"
import { describe, expect, it } from "vitest"

import { AT, run, started, take } from "./fixture"

/** Project p1 with takes t1 (shot a) and t2 (shot b), both on the phone. */
function twoTakes(): Project {
  return run(
    started(),
    { type: "takeStarted", shot: "a" },
    take("t1", "a"),
    { type: "takeStarted", shot: "b" },
    take("t2", "b")
  ).project
}

describe("Studio's takes on their way home", () => {
  it("tells home each take still on the phone, by project, shot and take", () => {
    expect(notesForHome([twoTakes()])).toEqual([
      {
        id: "t1",
        ref: "p1:a:t1",
        at: AT,
        contentType: "audio/webm",
        project: "p1",
      },
      {
        id: "t2",
        ref: "p1:b:t2",
        at: AT,
        contentType: "audio/webm",
        project: "p1",
      },
    ])
  })

  it("marks a take home holds as kept there and lets its audio go where allowed, and only that take", () => {
    const all = (): boolean => true
    const after = heldByHome(twoTakes(), new Set(["t1", "elsewhere"]), all)
    expect(after?.takes).toEqual([
      expect.objectContaining({ id: "t1", keptBy: ["home"], onPhone: false }),
      expect.objectContaining({ id: "t2", keptBy: [], onPhone: true }),
    ])
    expect(after && notesForHome([after]).map((note) => note.id)).toEqual([
      "t2",
    ])
    // One a home held is offered while it is here: the home paired with now
    // may not be that one (HP1, #4300). The lane skips what this one holds.
    const kept = heldByHome(twoTakes(), new Set(["t1"]), () => false)
    expect(kept && notesForHome([kept]).map((note) => note.id)).toEqual([
      "t1",
      "t2",
    ])
    expect(heldByHome(twoTakes(), new Set(["elsewhere"]), all)).toBeNull()
  })

  it("lets the audio go from the store in the write that marks it, once the owner chose home", async () => {
    const memory = memoryProjectStore([twoTakes()])
    // Paired with another home before the write: nothing changes.
    expect(
      await letGoHeldTakes(memory.store, new Set(["t2"]), "home", () => false)
    ).toBe(0)
    expect(await letGoHeldTakes(memory.store, new Set(["t2"]), "home")).toBe(1)
    expect([...memory.audio.keys()]).toEqual(["p1:t1"])
    expect(await letGoHeldTakes(memory.store, new Set(["t2"]), "home")).toBe(0)
  })

  it.each([null, "home", "drive"] as const)(
    "lets go of a take home deleted for good (MD3) whatever the choice (%s), its record kept in its shot and marked deleted (MD4)",
    async (choice) => {
      const memory = memoryProjectStore([twoTakes()])
      // A take home holds and waits on the choice, then home deletes it.
      await letGoHeldTakes(memory.store, new Set(["t1"]), choice)
      const heard = "2026-11-03T09:00:00.000Z"
      expect(
        await letGoDeletedTakes(memory.store, new Set(["t1"]), heard)
      ).toBe(true)
      expect([...memory.audio.keys()]).toEqual(["p1:t2"])
      const [project] = await memory.store.list()
      expect(project?.takes).toEqual([
        expect.objectContaining({
          id: "t1",
          keptBy: ["home"],
          onPhone: false,
          deletedAt: heard,
        }),
        expect.objectContaining({ id: "t2", keptBy: [], onPhone: true }),
      ])
      expect(project?.takes[1]?.deletedAt).toBeUndefined()
      // Heard again, the first time stands.
      expect(await letGoDeletedTakes(memory.store, new Set(["t1"]))).toBe(true)
      const [again] = await memory.store.list()
      expect(again).toEqual(project)
      expect(await letGoDeletedTakes(memory.store, new Set())).toBe(true)
    }
  )

  const NAMES = '"takes":[{"id":"t1"}]'
  it.each([
    [
      "a project it can't read has its sound",
      [`{"id":"p1",${NAMES}}`],
      "p1",
      false,
    ],
    ["the project naming it can't be told", [`{${NAMES}}`], null, false],
    ["the rows it can't read can't be told", null, null, false],
    [
      "a project it can't read only names it",
      [`{"id":"p1",${NAMES}}`],
      null,
      true,
    ],
  ])(
    "DHG1: says whether one home deleted for good is still here, where %s (#4422)",
    async (_why, setAside, here, gone) => {
      const { store } = memoryProjectStore([])
      const unread = {
        ...store,
        audio: (project: string, take: string): Promise<Blob | null> =>
          Promise.resolve(
            project === here && take === "t1" ? new Blob(["said"]) : null
          ),
        listWhole: (): ReturnType<typeof store.listWhole> =>
          Promise.resolve(setAside === null ? null : { value: [], setAside }),
      }
      expect(await letGoDeletedTakes(unread, new Set(["t1"]))).toBe(gone)
      // Of another, a project that doesn't name it says nothing.
      expect(await letGoDeletedTakes(unread, new Set(["t9"]))).toBe(
        setAside !== null
      )
    }
  )

  /**
   * LG1 (HF11): a take leaves only once home holds it and the owner's
   * choice allows it, over every choice (none yet, home, Drive). Under
   * Drive, home holding it never lets it go: the owner's tap does
   * (`studio/__tests__/studio.test.ts`), or home's word that Drive has it
   * (the `letGoOnDrive` cases below).
   */
  it.each([
    [null, false],
    ["home", false],
    ["drive", true],
  ] as const)(
    "LG1: with the choice %s, the take home holds stays: %s",
    async (choice, stays) => {
      const memory = memoryProjectStore([twoTakes()])
      await letGoHeldTakes(memory.store, new Set(["t1"]), choice)
      const [project] = await memory.store.list()
      // Home holding it is kept either way, so it is not sent again.
      expect(project?.takes[0]).toMatchObject({
        id: "t1",
        keptBy: ["home"],
        onPhone: stays,
      })
      expect(memory.audio.has("p1:t1")).toBe(stays)
      // A take home does not hold stays, whatever the choice.
      expect(project?.takes[1]).toMatchObject({ id: "t2", onPhone: true })
      expect(memory.audio.has("p1:t2")).toBe(true)
    }
  )

  /**
   * LG1 (HF11): home's word that Drive has a take lets it go only once home
   * holds it, and only after the owner has chosen; it is recorded as kept by
   * Drive in the same write. Home is asked only under "until Drive has it
   * too" (`voice-send.test.ts`), so that and none yet are the choices here.
   */
  it.each([
    [null, true],
    ["drive", false],
  ] as const)(
    "LG1: on home's word that Drive has it, with the choice %s, the take stays: %s",
    async (choice, stays) => {
      const held = run(
        started(),
        { type: "takeStarted", shot: "a" },
        take("t1", "a"),
        { type: "takeStarted", shot: "b" },
        take("t2", "b"),
        { type: "keptBy", take: "t1", keeper: "home" }
      ).project
      expect(waitingIds([held])).toEqual(["t1"])
      const memory = memoryProjectStore([held])
      // Paired with another home as it is written, which holds neither.
      expect(
        await memory.store.list().then(async (before) => {
          await letGoOnDrive(
            memory.store,
            new Set(["t1", "t2"]),
            choice,
            () => false
          )
          const after = await memory.store.list()
          return before[0]?.takes.filter(
            (take, n) => take.onPhone && after[0]?.takes[n]?.onPhone !== true
          )
        })
      ).toEqual([])
      // t2 is on Drive too, but home does not hold it: it stays, whatever.
      await letGoOnDrive(
        memory.store,
        new Set(["t1", "t2"]),
        choice,
        () => true
      )
      const [project] = await memory.store.list()
      expect(project?.takes[0]).toMatchObject({
        id: "t1",
        keptBy: stays ? ["home"] : ["home", "drive"],
        onPhone: stays,
      })
      expect(memory.audio.has("p1:t1")).toBe(stays)
      expect(memory.audio.has("p1:t2")).toBe(true)
    }
  )
})
