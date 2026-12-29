import { useState } from "react"
import type { ReactNode } from "react"
import type { Status } from "@/client/use-workbench"
import {
  barriers,
  coordinator,
  DEMO_NOW,
  DAY,
  fills,
  kinds,
  outcomes,
  symptoms,
} from "@/shared/domain"
import type {
  Barrier,
  Command,
  Outcome,
  Symptom,
  TaskKind,
  Workbench,
} from "@/shared/domain"
import { dueLabel, rowInfo } from "@/shared/queue"

const format = (iso: string): string =>
  `${new Date(iso).toLocaleString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })} UTC`
type Props = {
  state: Workbench
  caseId: string
  busy: boolean
  status: Status
  retry: () => Promise<boolean>
  onClose: () => void
  submit: (c: Command) => Promise<boolean>
}

const Section = ({
  title,
  children,
}: {
  title: string
  children: ReactNode
}): ReactNode => {
  return (
    <section className="drawer-section">
      <h3>{title}</h3>
      {children}
    </section>
  )
}
export const CaseDrawer = ({
  state,
  caseId,
  busy,
  status,
  retry,
  onClose,
  submit,
}: Props): ReactNode => {
  const patient = state.cases.find((p) => p.id === caseId)
  const [barrier, setBarrier] = useState<Barrier>("None recorded")
  const [outcome, setOutcome] = useState<Outcome>("Reached")
  const [selectedSymptoms, setSymptoms] = useState<Array<Symptom>>([])
  const [note, setNote] = useState("")
  const [reason, setReason] = useState("")
  const [taskKind, setTaskKind] = useState<TaskKind>("Follow-up call")
  const [taskLink, setTaskLink] = useState("")
  const [completeTask, setCompleteTask] = useState(false)
  if (!patient) return null
  const info = rowInfo(state, patient)
  const taskId = info.tasks.some((t) => t.id === taskLink)
    ? taskLink
    : info.tasks[0]?.id
  const med = info.med
  const logs = state.contacts.filter((l) => l.caseId === caseId).toReversed()
  const escalations = state.escalations.filter((e) => e.caseId === caseId)
  const sendLog = async (): Promise<void> => {
    if (
      await submit({
        kind: "contact.record",
        caseId,
        outcome,
        barrier,
        symptoms: selectedSymptoms,
        note,
        taskId: taskId ?? null,
        completeTask:
          completeTask && outcome === "Reached" && taskId !== undefined,
      })
    ) {
      setNote("")
      setSymptoms([])
      setBarrier("None recorded")
      setCompleteTask(false)
    }
  }
  return (
    <aside className="drawer" aria-label="Patient case detail">
      <header className="drawer-head">
        <div>
          <span className="eyebrow">{patient.id} · SYNTHETIC</span>
          <h2>{patient.name}</h2>
          <span className={`pill ${info.priority.toLowerCase()}`}>
            {info.priority}
          </span>{" "}
          <span className="muted">Day {info.day}/30</span>
        </div>
        <button
          className="icon-button"
          onClick={onClose}
          aria-label="Close case"
        >
          ×
        </button>
        <div className="drawer-status save-status" role="status">
          <span>
            {status.kind === "Loading" ? "Refreshing…" : status.message}
          </span>
          {status.kind === "Unconfirmed" && (
            <button
              onClick={async () => {
                if ((await retry()) && status.input.command.caseId === caseId) {
                  if (status.input.command.kind === "contact.record") {
                    setNote("")
                    setSymptoms([])
                    setBarrier("None recorded")
                    setCompleteTask(false)
                  }
                  if (status.input.command.kind === "escalation.route")
                    setReason("")
                }
              }}
            >
              Retry same action
            </button>
          )}
        </div>
      </header>
      <Section title="Clinical snapshot">
        <div className="snapshot">
          <div>
            <span>Diagnosis</span>
            <strong>{patient.diagnosis}</strong>
          </div>
          <div>
            <span>Discharged</span>
            <strong>{format(patient.dischargedAt)}</strong>
          </div>
          <div>
            <span>Ejection fraction</span>
            <strong>
              {patient.ef || "Not recorded"}
              {patient.ef > 0 ? "%" : ""}
            </strong>
          </div>
          <div>
            <span>Target dry weight</span>
            <strong>
              {patient.dryWeight > 0
                ? `${patient.dryWeight} lb`
                : "Not recorded"}
            </strong>
          </div>
          <div>
            <span>Physician</span>
            <strong>{patient.physician}</strong>
          </div>
          <div>
            <span>Follow-up</span>
            <strong>{patient.appointment}</strong>
          </div>
        </div>
        <label className="field">
          Assigned coordinator
          <select
            disabled={busy}
            value={patient.owner ?? ""}
            onChange={(e) => {
              const owner =
                e.target.value === coordinator
                  ? coordinator
                  : e.target.value === "Morgan (demo)"
                    ? "Morgan (demo)"
                    : null
              void submit({ kind: "case.assign", caseId, owner })
            }}
          >
            <option value="">Unassigned</option>
            <option>{coordinator}</option>
            <option>Morgan (demo)</option>
          </select>
        </label>
      </Section>
      <Section title="Pharmacy status">
        {med ? (
          <>
            <p className="muted">
              {med.name} · last simulated feed {format(med.syncedAt)}
            </p>
            <div className="timeline">
              {fills.slice(0, 4).map((f) => (
                <span key={f} className={f === med.status ? "current" : ""}>
                  {f}
                </span>
              ))}
            </div>
            <div className="inline">
              <label className="field">
                Simulate pharmacy feed
                <select
                  value={med.status}
                  disabled={busy}
                  onChange={(e) =>
                    void submit({
                      kind: "medication.update",
                      caseId,
                      status:
                        fills.find((f) => f === e.target.value) ?? med.status,
                    })
                  }
                >
                  {fills.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              {info.stale && <span className="pill high">Feed stale</span>}
            </div>
          </>
        ) : (
          <p>Not received.</p>
        )}
      </Section>
      <Section title="Outreach tasks">
        {info.tasks.length === 0 && <p className="muted">No open tasks.</p>}
        {info.tasks.map((t) => (
          <div className="task" key={t.id}>
            <div>
              <strong>{t.kind}</strong>
              <small>
                {dueLabel(t.dueAt)} · {t.status}
              </small>
            </div>
            <div className="inline">
              <button
                disabled={busy}
                onClick={() =>
                  void submit({
                    kind: "task.snooze",
                    caseId,
                    taskId: t.id,
                    dueAt: new Date(Date.parse(DEMO_NOW) + DAY).toISOString(),
                  })
                }
              >
                Tomorrow
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  void submit({ kind: "task.complete", caseId, taskId: t.id })
                }
              >
                Complete
              </button>
            </div>
          </div>
        ))}
        <div className="inline">
          <select
            aria-label="New task kind"
            value={taskKind}
            onChange={(e) =>
              setTaskKind(kinds.find((k) => k === e.target.value) ?? taskKind)
            }
          >
            {kinds.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <button
            disabled={busy}
            onClick={() =>
              void submit({
                kind: "task.create",
                caseId,
                taskId: crypto.randomUUID(),
                taskKind,
                dueAt: new Date(Date.parse(DEMO_NOW) + DAY).toISOString(),
              })
            }
          >
            Add task
          </button>
        </div>
      </Section>
      <Section title="Log a contact">
        <fieldset disabled={busy}>
          <legend>Outcome</legend>
          <div className="chip-list">
            {outcomes.map((o) => (
              <button
                key={o}
                type="button"
                aria-pressed={outcome === o}
                className={outcome === o ? "selected" : ""}
                onClick={() => setOutcome(o)}
              >
                {o}
              </button>
            ))}
          </div>
          <label className="field">
            Reported barrier
            <select
              value={barrier}
              onChange={(e) =>
                setBarrier(
                  barriers.find((b) => b === e.target.value) ?? "None recorded"
                )
              }
            >
              {barriers.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
          <p className="field">Reported concerns</p>
          <div className="check-grid">
            {symptoms.map((s) => (
              <label key={s}>
                <input
                  type="checkbox"
                  checked={selectedSymptoms.includes(s)}
                  onChange={(e) =>
                    setSymptoms((old) =>
                      e.target.checked
                        ? [...old, s]
                        : old.filter((x) => x !== s)
                    )
                  }
                />
                {s}
              </label>
            ))}
          </div>
          <label className="field">
            Notes (fictional data only)
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              placeholder="Record a simulated call outcome…"
            />
          </label>
          {info.tasks.length > 0 && (
            <>
              <label className="field">
                Linked task
                <select
                  value={taskId ?? ""}
                  onChange={(e) => setTaskLink(e.target.value)}
                >
                  {info.tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.kind}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={completeTask && outcome === "Reached"}
                  disabled={outcome !== "Reached"}
                  onChange={(e) => setCompleteTask(e.target.checked)}
                />{" "}
                Complete linked task if reached
              </label>
            </>
          )}
          <button className="primary full" onClick={() => void sendLog()}>
            Save contact log
          </button>
        </fieldset>
      </Section>
      <Section title="Escalate for clinician review">
        <p className="muted">
          Demo routing only. This does not provide clinical triage or send real
          alerts.
        </p>
        <label className="field">
          Reason
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={250}
            placeholder="Why does this case need clinician review?"
          />
        </label>
        <button
          className="danger full"
          disabled={busy || reason.trim().length === 0}
          onClick={async () => {
            if (await submit({ kind: "escalation.route", caseId, reason }))
              setReason("")
          }}
        >
          Route escalation
        </button>
        {escalations.map((e) => (
          <div className="task" key={e.id}>
            <div>
              <strong>{e.reason}</strong>
              <small>
                {e.acknowledgedAt
                  ? "Acknowledged"
                  : "Waiting for clinician review"}
              </small>
            </div>
          </div>
        ))}
      </Section>
      <Section title="Contact history">
        {logs.length === 0 && <p className="muted">No contact recorded.</p>}
        {logs.map((l) => (
          <article className="log" key={l.id}>
            <strong>{l.outcome}</strong>
            {l.barrier !== "None recorded" && (
              <p>Reported barrier: {l.barrier}</p>
            )}
            <small>
              {format(l.at)} · {l.actor}
            </small>
            {l.note && <p>{l.note}</p>}
            {l.symptoms.length > 0 && <p>{l.symptoms.join(" · ")}</p>}
          </article>
        ))}
        <button
          disabled={busy || info.tasks.length > 0 || info.escalated}
          onClick={async () => {
            if (await submit({ kind: "case.archive", caseId })) onClose()
          }}
        >
          Archive completed case
        </button>
      </Section>
    </aside>
  )
}
