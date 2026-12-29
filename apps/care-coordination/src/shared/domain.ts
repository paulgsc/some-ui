import { z } from "zod"

export const DEMO_NOW = "2026-12-28T16:00:00.000Z"
export const HOUR = 60 * 60 * 1000
export const DAY = 24 * HOUR
export const coordinator = "Casey (demo)"
export const outcomes = [
  "Reached",
  "Voicemail",
  "No answer",
  "Wrong number",
  "Refused care",
] as const
export const symptoms = [
  "Swelling",
  "Weight change reported",
  "Shortness of breath reported",
  "Other concern",
] as const
export const fills = [
  "Prescribed",
  "Sent",
  "Filled",
  "Picked up",
  "Rejected",
  "Unclaimed",
] as const
export const kinds = [
  "Follow-up call",
  "Pharmacy check",
  "Appointment check",
] as const
export const barriers = [
  "None recorded",
  "Medication cost",
  "Transportation",
  "Patient readmitted",
  "Other",
] as const
export type Barrier = (typeof barriers)[number]
export const priorities = ["Escalated", "High", "Routine"] as const
export type Outcome = (typeof outcomes)[number]
export type Symptom = (typeof symptoms)[number]
export type Fill = (typeof fills)[number]
export type TaskKind = (typeof kinds)[number]
export type Priority = (typeof priorities)[number]

export type PatientCase = {
  id: string
  name: string
  dischargedAt: string
  receivedAt: string
  diagnosis: string
  ef: number
  dryWeight: number
  physician: string
  owner: string | null
  appointment: "Scheduled" | "Missed" | "Not scheduled"
  archived: boolean
}
export type OutreachTask = {
  id: string
  caseId: string
  kind: TaskKind
  dueAt: string
  status: "Open" | "Completed" | "Snoozed"
  completedAt: string | null
}
export type ContactLog = {
  id: string
  caseId: string
  taskId: string | null
  outcome: Outcome
  barrier: Barrier
  symptoms: Array<Symptom>
  note: string
  at: string
  actor: string
}
export type MedicationStatus = {
  caseId: string
  name: string
  status: Fill
  syncedAt: string
}
export type Escalation = {
  id: string
  caseId: string
  reason: string
  routedAt: string
  acknowledgedAt: string | null
}
export type Workbench = {
  revision: number
  cases: Array<PatientCase>
  tasks: Array<OutreachTask>
  contacts: Array<ContactLog>
  medication: Array<MedicationStatus>
  escalations: Array<Escalation>
}

const id = z.string().min(1).max(80)
const text = z.string().trim().min(1).max(250)
const date = z.iso.datetime()
export const command = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("case.create"),
    caseId: id,
    name: text,
    dischargedAt: date,
  }),
  z.object({
    kind: z.literal("case.assign"),
    caseId: id,
    owner: z.enum([coordinator, "Morgan (demo)"]).nullable(),
  }),
  z.object({ kind: z.literal("case.archive"), caseId: id }),
  z.object({
    kind: z.literal("task.create"),
    caseId: id,
    taskId: id,
    taskKind: z.enum(kinds),
    dueAt: date,
  }),
  z.object({
    kind: z.literal("task.snooze"),
    caseId: id,
    taskId: id,
    dueAt: date,
  }),
  z.object({ kind: z.literal("task.complete"), caseId: id, taskId: id }),
  z.object({
    kind: z.literal("contact.record"),
    caseId: id,
    taskId: id.nullable(),
    outcome: z.enum(outcomes),
    barrier: z.enum(barriers).optional(),
    symptoms: z.array(z.enum(symptoms)).max(4),
    note: z.string().trim().max(500),
    completeTask: z.boolean(),
  }),
  z.object({
    kind: z.literal("medication.update"),
    caseId: id,
    status: z.enum(fills),
  }),
  z.object({ kind: z.literal("escalation.route"), caseId: id, reason: text }),
  z.object({
    kind: z.literal("escalation.acknowledge"),
    caseId: id,
    escalationId: id,
  }),
])
export type Command = z.infer<typeof command>
export const envelope = z.object({
  expectedRevision: z.number().int().nonnegative(),
  commandId: z.uuid(),
  command,
})
export type Envelope = z.infer<typeof envelope>

export type Event = {
  revision: number
  commandId: string
  actor: string
  at: string
  recordedAt: string
  command: Command
}

export const hoursAgo = (hours: number): string =>
  new Date(Date.parse(DEMO_NOW) - hours * HOUR).toISOString()
export function seed(): Workbench {
  const rows: Array<{
    id: string
    name: string
    day: number
    owner: string | null
    status: Fill
    due: number
    appointment: PatientCase["appointment"]
    lag: number
  }> = [
    {
      id: "C-1042",
      name: "Sample patient 1042",
      day: 6,
      owner: coordinator,
      status: "Unclaimed",
      due: 12,
      appointment: "Not scheduled",
      lag: 1,
    },
    {
      id: "C-1037",
      name: "Sample patient 1037",
      day: 5,
      owner: null,
      status: "Rejected",
      due: 28,
      appointment: "Missed",
      lag: 4,
    },
    {
      id: "C-1051",
      name: "Sample patient 1051",
      day: 7,
      owner: coordinator,
      status: "Sent",
      due: 2,
      appointment: "Scheduled",
      lag: 1,
    },
    {
      id: "C-1060",
      name: "Sample patient 1060",
      day: 3,
      owner: "Morgan (demo)",
      status: "Picked up",
      due: -8,
      appointment: "Scheduled",
      lag: 0.8,
    },
    {
      id: "C-1028",
      name: "Sample patient 1028",
      day: 13,
      owner: coordinator,
      status: "Filled",
      due: -28,
      appointment: "Missed",
      lag: 1.2,
    },
    {
      id: "C-1009",
      name: "Sample patient 1009",
      day: 26,
      owner: coordinator,
      status: "Picked up",
      due: -48,
      appointment: "Scheduled",
      lag: 1,
    },
    {
      id: "C-1048",
      name: "Sample patient 1048",
      day: 2,
      owner: null,
      status: "Prescribed",
      due: -12,
      appointment: "Not scheduled",
      lag: 3,
    },
    {
      id: "C-1030",
      name: "Sample patient 1030",
      day: 19,
      owner: "Morgan (demo)",
      status: "Picked up",
      due: -24,
      appointment: "Scheduled",
      lag: 0.7,
    },
  ]
  return {
    revision: 0,
    cases: rows.map((r, i) => ({
      id: r.id,
      name: r.name,
      dischargedAt: hoursAgo(r.day * 24),
      receivedAt: hoursAgo(r.day * 24 - r.lag),
      diagnosis: "Heart failure (synthetic)",
      ef: 30 + i * 3,
      dryWeight: 145 + i * 5,
      physician: i % 2 === 0 ? "Dr. Demo A" : "Dr. Demo B",
      owner: r.owner,
      appointment: r.appointment,
      archived: false,
    })),
    tasks: rows.map((r, i) => ({
      id: `T-${r.id}`,
      caseId: r.id,
      kind: i % 3 === 0 ? "Pharmacy check" : "Follow-up call",
      dueAt: hoursAgo(r.due),
      status: "Open",
      completedAt: null,
    })),
    contacts: [
      {
        id: "L-01",
        caseId: "C-1042",
        taskId: null,
        outcome: "Voicemail",
        barrier: "None recorded",
        symptoms: [],
        note: "Left callback information (fictional).",
        at: hoursAgo(30),
        actor: coordinator,
      },
      {
        id: "L-02",
        caseId: "C-1037",
        taskId: null,
        outcome: "No answer",
        barrier: "Transportation",
        symptoms: [],
        note: "No contact (fictional).",
        at: hoursAgo(25),
        actor: coordinator,
      },
      {
        id: "L-03",
        caseId: "C-1009",
        taskId: null,
        outcome: "Reached",
        barrier: "None recorded",
        symptoms: [],
        note: "Follow-up appointment confirmed (fictional).",
        at: hoursAgo(47),
        actor: coordinator,
      },
    ],
    medication: rows.map((r, i) => ({
      caseId: r.id,
      name: "Diuretic (synthetic)",
      status: r.status,
      syncedAt: hoursAgo(i === 0 ? 9 : i + 1),
    })),
    escalations: [
      {
        id: "E-01",
        caseId: "C-1051",
        reason: "Reported concern; clinician review requested (fictional).",
        routedAt: hoursAgo(0.12),
        acknowledgedAt: null,
      },
    ],
  }
}

export function violation(s: Workbench, c: Command): string | null {
  const patient = s.cases.find((p) => p.id === c.caseId)
  if (c.kind === "case.create") {
    if (patient) return "Case ID already exists."
    return Date.parse(c.dischargedAt) > Date.parse(DEMO_NOW)
      ? "Discharge cannot be after the demo clock."
      : null
  }
  if (!patient || patient.archived) return "Select an active case."
  if (
    c.kind === "case.archive" &&
    (s.tasks.some((t) => t.caseId === c.caseId && t.status !== "Completed") ||
      s.escalations.some(
        (e) => e.caseId === c.caseId && e.acknowledgedAt === null
      ))
  )
    return "Complete open tasks and acknowledge escalations before archiving."
  if (c.kind === "task.create")
    return s.tasks.some((t) => t.id === c.taskId)
      ? "Task ID already exists."
      : null
  if (
    c.kind === "task.snooze" ||
    c.kind === "task.complete" ||
    (c.kind === "contact.record" && c.taskId !== null)
  ) {
    const task = s.tasks.find((t) => t.caseId === c.caseId && t.id === c.taskId)
    if (!task || task.status === "Completed") return "Task is no longer open."
  }
  if (c.kind === "task.snooze" && Date.parse(c.dueAt) <= Date.parse(DEMO_NOW))
    return "Choose a future due time."
  if (
    c.kind === "contact.record" &&
    c.completeTask &&
    (c.taskId === null || c.outcome !== "Reached")
  )
    return "Only a reached contact can complete its linked task."
  if (
    c.kind === "escalation.acknowledge" &&
    !s.escalations.some(
      (e) =>
        e.id === c.escalationId &&
        e.caseId === c.caseId &&
        e.acknowledgedAt === null
    )
  )
    return "Escalation has already been acknowledged or does not exist."
  return null
}

export function applyEvent(s: Workbench, event: Event): Workbench {
  const { command: c, at, actor, commandId } = event
  const n = structuredClone(s)
  n.revision = event.revision
  const p = n.cases.find((row) => row.id === c.caseId)
  const complete = (taskId: string): void => {
    const task = n.tasks.find((t) => t.id === taskId)
    if (task) {
      task.status = "Completed"
      task.completedAt = at
    }
  }
  switch (c.kind) {
    case "case.create": {
      n.cases.push({
        id: c.caseId,
        name: c.name,
        dischargedAt: c.dischargedAt,
        receivedAt: at,
        diagnosis: "Heart failure (synthetic)",
        ef: 0,
        dryWeight: 0,
        physician: "Unassigned",
        owner: null,
        appointment: "Not scheduled",
        archived: false,
      })
      n.medication.push({
        caseId: c.caseId,
        name: "Diuretic (synthetic)",
        status: "Prescribed",
        syncedAt: at,
      })
      break
    }
    case "case.assign": {
      if (p) p.owner = c.owner
      break
    }
    case "case.archive": {
      if (p) p.archived = true
      break
    }
    case "task.create": {
      n.tasks.push({
        id: c.taskId,
        caseId: c.caseId,
        kind: c.taskKind,
        dueAt: c.dueAt,
        status: "Open",
        completedAt: null,
      })
      break
    }
    case "task.snooze": {
      const t = n.tasks.find((row) => row.id === c.taskId)
      if (t) {
        t.status = "Snoozed"
        t.dueAt = c.dueAt
      }
      break
    }
    case "task.complete": {
      complete(c.taskId)
      break
    }
    case "contact.record": {
      n.contacts.push({
        id: commandId,
        caseId: c.caseId,
        taskId: c.taskId,
        outcome: c.outcome,
        barrier: c.barrier ?? "None recorded",
        symptoms: c.symptoms,
        note: c.note,
        at,
        actor,
      })
      if (c.completeTask && c.taskId !== null) complete(c.taskId)
      break
    }
    case "medication.update": {
      const m = n.medication.find((row) => row.caseId === c.caseId)
      if (m) {
        m.status = c.status
        m.syncedAt = at
      }
      break
    }
    case "escalation.route": {
      n.escalations.push({
        id: commandId,
        caseId: c.caseId,
        reason: c.reason,
        routedAt: at,
        acknowledgedAt: null,
      })
      break
    }
    case "escalation.acknowledge": {
      const e = n.escalations.find((row) => row.id === c.escalationId)
      if (e) e.acknowledgedAt = at
      break
    }
    default: {
      throw new Error("Unhandled command kind")
    }
  }
  return n
}

export function project(events: ReadonlyArray<Event>): Workbench {
  return events.reduce(applyEvent, seed())
}
