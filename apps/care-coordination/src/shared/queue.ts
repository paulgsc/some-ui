import { DAY, DEMO_NOW, HOUR } from "@/shared/domain"
import type {
  PatientCase,
  Priority,
  Workbench,
  MedicationStatus,
  OutreachTask,
} from "@/shared/domain"

export type QueueRow = {
  patient: PatientCase
  day: number
  med: MedicationStatus | undefined
  tasks: Array<OutreachTask>
  deadline: string | undefined
  overdue: boolean
  missingMed: boolean
  stale: boolean
  lateIngestion: boolean
  escalated: boolean
  reason: string
  priority: Priority
}
export function rowInfo(s: Workbench, p: PatientCase): QueueRow {
  const now = Date.parse(DEMO_NOW)
  const day = Math.max(0, Math.floor((now - Date.parse(p.dischargedAt)) / DAY))
  const med = s.medication.find((m) => m.caseId === p.id)
  const tasks = s.tasks
    .filter((t) => t.caseId === p.id && t.status !== "Completed")
    .toSorted((a, b) => a.dueAt.localeCompare(b.dueAt))
  const deadline = tasks[0]?.dueAt
  const overdue = deadline !== undefined && Date.parse(deadline) < now
  const missingMed = med === undefined || med.status !== "Picked up"
  const stale = med === undefined || now - Date.parse(med.syncedAt) > 6 * HOUR
  const lateIngestion =
    Date.parse(p.receivedAt) - Date.parse(p.dischargedAt) > 2 * HOUR
  const escalated = s.escalations.some(
    (e) => e.caseId === p.id && e.acknowledgedAt === null
  )
  const reason = escalated
    ? "Clinician review pending"
    : missingMed && day >= 5 && day <= 7
      ? "Day 5–7 · pickup unconfirmed"
      : overdue
        ? "Outreach overdue"
        : p.appointment === "Missed"
          ? "Missed appointment"
          : day > 30
            ? "Monitoring window ended"
            : "Routine follow-up"
  const priority: Priority = escalated
    ? "Escalated"
    : overdue ||
        (missingMed && day >= 5 && day <= 7) ||
        p.appointment === "Missed"
      ? "High"
      : "Routine"
  return {
    patient: p,
    day,
    med,
    tasks,
    deadline,
    overdue,
    missingMed,
    stale,
    lateIngestion,
    escalated,
    reason,
    priority,
  }
}
export function queue(s: Workbench): Array<QueueRow> {
  const rank: Record<Priority, number> = { Escalated: 0, High: 1, Routine: 2 }
  return s.cases
    .filter((p) => !p.archived)
    .map((p) => rowInfo(s, p))
    .toSorted(
      (a, b) =>
        rank[a.priority] - rank[b.priority] ||
        Number(
          b.missingMed &&
            b.day >= 5 &&
            b.day <= 7 &&
            b.patient.appointment !== "Scheduled"
        ) -
          Number(
            a.missingMed &&
              a.day >= 5 &&
              a.day <= 7 &&
              a.patient.appointment !== "Scheduled"
          ) ||
        (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") ||
        a.patient.id.localeCompare(b.patient.id)
    )
}
export function dueLabel(date: string | undefined): string {
  if (!date) return "No open task"
  const hours = Math.round((Date.parse(date) - Date.parse(DEMO_NOW)) / HOUR)
  return hours < 0
    ? `${Math.abs(hours)}h overdue`
    : hours === 0
      ? "Due now"
      : `Due in ${hours}h`
}
