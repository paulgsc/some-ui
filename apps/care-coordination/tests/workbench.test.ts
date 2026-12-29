import { randomUUID } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { handleApi } from "@/server/api"
import { localStore } from "@/server/sqlite"
import type { EventStore } from "@/server/store"
import { project, seed, DEMO_NOW, DAY } from "@/shared/domain"
import type { Command, Envelope, Workbench } from "@/shared/domain"
import { queue } from "@/shared/queue"
import { describe, it, expect } from "vitest"

const id = "C-1042"
function request(input: Envelope): Request {
  return new Request("http://demo/api/commands", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  })
}
const command = (c: Command, revision = 0): Envelope => ({
  expectedRevision: revision,
  commandId: randomUUID(),
  command: c,
})
async function post(
  store: EventStore,
  c: Command,
  revision = 0
): Promise<Response> {
  return handleApi(request(command(c, revision)), store)
}

describe("Case C event-backed workbench", () => {
  it("sorts acknowledged and unacknowledged cases, with due information", () => {
    const rows = queue(seed())
    expect(rows[0]?.priority).toBe("Escalated")
    expect(rows.some((r) => r.patient.id === id && r.stale && r.overdue)).toBe(
      true
    )
    expect(rows.find((r) => r.patient.id === "C-1037")?.lateIngestion).toBe(
      true
    )
  })
  it("records a reached call and task completion atomically; immutable receipts survive restart", async () => {
    const dir = mkdtempSync(join(tmpdir(), "care-"))
    const file = join(dir, "test.sqlite")
    try {
      const first = localStore(file)
      const input = command({
        kind: "contact.record",
        caseId: id,
        taskId: `T-${id}`,
        outcome: "Reached",
        symptoms: [],
        note: "Fixture",
        completeTask: true,
      })
      expect((await handleApi(request(input), first.store)).status).toBe(201)
      expect((await handleApi(request(input), first.store)).status).toBe(200)
      expect(() =>
        first.db.exec("UPDATE care_events SET actor='rewritten'")
      ).toThrow()
      expect(() => first.db.exec("DELETE FROM care_events")).toThrow()
      first.close()
      const second = localStore(file)
      const events = await second.store.read()
      expect(events).toHaveLength(1)
      const state = project(events)
      expect(
        state.contacts.filter((l) => l.id === input.commandId)
      ).toHaveLength(1)
      expect(state.tasks.find((t) => t.id === `T-${id}`)?.status).toBe(
        "Completed"
      )
      expect(events[0]?.recordedAt).toBeTruthy()
      second.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
  it("rejects invalid state transitions and invalid input without writing", async () => {
    const { store, close } = localStore(":memory:")
    try {
      expect(
        (
          await post(store, {
            kind: "contact.record",
            caseId: id,
            taskId: `T-${id}`,
            outcome: "Voicemail",
            symptoms: [],
            note: "",
            completeTask: true,
          })
        ).status
      ).toBe(422)
      expect(
        (await post(store, { kind: "case.archive", caseId: id })).status
      ).toBe(422)
      expect(
        (
          await post(store, {
            kind: "task.complete",
            caseId: id,
            taskId: "T-C-1051",
          })
        ).status
      ).toBe(422)
      expect(
        (
          await handleApi(
            new Request("http://demo/api/commands", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: "{}",
            }),
            store
          )
        ).status
      ).toBe(400)
      expect(await store.read()).toHaveLength(0)
    } finally {
      close()
    }
  })
  it("rejects competing revisions and recovers the same command receipt", async () => {
    const { store, close } = localStore(":memory:")
    try {
      const a = command({ kind: "case.assign", caseId: id, owner: null })
      const b = command({
        kind: "medication.update",
        caseId: id,
        status: "Picked up",
      })
      const responses = await Promise.all([
        handleApi(request(a), store),
        handleApi(request(b), store),
      ])
      expect(responses.map((r) => r.status).toSorted()).toEqual([201, 409])
      const winner = responses[0].status === 201 ? a : b
      expect((await handleApi(request(winner), store)).status).toBe(200)
      expect(
        (
          await handleApi(
            request({
              ...winner,
              command: { kind: "case.archive", caseId: id },
            }),
            store
          )
        ).status
      ).toBe(409)
      expect(await store.read()).toHaveLength(1)
    } finally {
      close()
    }
  })
  it("supports case creation, task scheduling, snooze, escalation and acknowledgment", async () => {
    const { store, close } = localStore(":memory:")
    try {
      const caseId = "C-DEMO-NEW"
      const actions: Array<Command> = [
        {
          kind: "case.create",
          caseId,
          name: "Sample new case",
          dischargedAt: DEMO_NOW,
        },
        {
          kind: "task.create",
          caseId,
          taskId: "T-NEW",
          taskKind: "Follow-up call",
          dueAt: DEMO_NOW,
        },
        {
          kind: "task.snooze",
          caseId,
          taskId: "T-NEW",
          dueAt: new Date(Date.parse(DEMO_NOW) + DAY).toISOString(),
        },
        { kind: "medication.update", caseId, status: "Picked up" },
        { kind: "escalation.route", caseId, reason: "Simulated concern" },
      ]
      for (const [revision, action] of actions.entries())
        expect((await post(store, action, revision)).status).toBe(201)
      const s: Workbench = project(await store.read())
      const escalation = s.escalations.find((e) => e.caseId === caseId)
      expect(escalation).toBeDefined()
      if (!escalation) throw new Error("Missing escalation")
      expect(queue(s).find((r) => r.patient.id === caseId)?.priority).toBe(
        "Escalated"
      )
      expect(
        (
          await post(
            store,
            {
              kind: "escalation.acknowledge",
              caseId,
              escalationId: escalation.id,
            },
            5
          )
        ).status
      ).toBe(201)
      expect(
        (
          await post(
            store,
            { kind: "task.complete", caseId, taskId: "T-NEW" },
            6
          )
        ).status
      ).toBe(201)
      expect(
        (await post(store, { kind: "case.archive", caseId }, 7)).status
      ).toBe(201)
      const final = project(await store.read())
      expect(final.cases.find((p) => p.id === caseId)?.archived).toBe(true)
      expect(queue(final).some((r) => r.patient.id === caseId)).toBe(false)
      expect(
        final.escalations.find((e) => e.id === escalation.id)?.acknowledgedAt
      ).toBeTruthy()
    } finally {
      close()
    }
  })
})
