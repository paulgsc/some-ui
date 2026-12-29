import { useState } from "react"
import type { ReactNode } from "react"
import { readAudit } from "@/client/api"
import { CaseDrawer } from "@/client/case-drawer"
import { useWorkbench } from "@/client/use-workbench"
import { coordinator, HOUR, DEMO_NOW, barriers } from "@/shared/domain"
import type { Event, Workbench } from "@/shared/domain"
import { queue, dueLabel } from "@/shared/queue"
import type { QueueRow } from "@/shared/queue"
import { createRoot } from "react-dom/client"
import "@/client/style.css"

const filters = [
  "All cases",
  "My caseload",
  "Unassigned",
  "Missing meds",
  "Missed appointments",
  "Escalated",
  "Overdue",
] as const
type Filter = (typeof filters)[number]
type View = "Worklist" | "Clinician queue" | "Audit & SLAs"
function match(row: QueueRow, filter: Filter): boolean {
  switch (filter) {
    case "All cases": {
      return true
    }
    case "My caseload": {
      return row.patient.owner === coordinator
    }
    case "Unassigned": {
      return row.patient.owner === null
    }
    case "Missing meds": {
      return row.missingMed
    }
    case "Missed appointments": {
      return row.patient.appointment === "Missed"
    }
    case "Escalated": {
      return row.escalated
    }
    case "Overdue": {
      return row.overdue
    }
    default: {
      throw new Error("Unhandled filter")
    }
  }
}

const Metrics = ({
  state,
  pick,
}: {
  state: Workbench
  pick: (f: Filter) => void
}): ReactNode => {
  const rows = queue(state)
  const metrics: Array<{
    title: string
    value: number
    sub: string
    filter: Filter
    className: string
  }> = [
    {
      title: "Active cases",
      value: rows.length,
      sub: "30-day monitoring cohort",
      filter: "All cases",
      className: "",
    },
    {
      title: "Outreach overdue",
      value: rows.filter((r) => r.overdue).length,
      sub: "Action due before demo clock",
      filter: "Overdue",
      className: "warm",
    },
    {
      title: "Pickup unconfirmed",
      value: rows.filter((r) => r.missingMed).length,
      sub: "Pickup not confirmed by feed",
      filter: "Missing meds",
      className: "warm",
    },
    {
      title: "Clinician review",
      value: rows.filter((r) => r.escalated).length,
      sub: "Awaiting acknowledgment",
      filter: "Escalated",
      className: "red",
    },
  ]
  return (
    <div className="metrics">
      {metrics.map((m) => (
        <button
          key={m.title}
          className={`metric ${m.className}`}
          onClick={() => pick(m.filter)}
        >
          <span>{m.title}</span>
          <strong>{m.value}</strong>
          <small>{m.sub}</small>
        </button>
      ))}
    </div>
  )
}
const Assurance = ({
  state,
  readMs,
  writeMs,
}: {
  state: Workbench
  readMs: number | null
  writeMs: number | null
}): ReactNode => {
  const rows = queue(state)
  const [events, setEvents] = useState<Array<Event> | null>(null)
  const [auditError, setAuditError] = useState("")
  const totalContacts = state.contacts.filter(
    (c) => c.outcome === "Reached"
  ).length
  const timings = state.cases.flatMap((p) => {
    const first = state.contacts
      .filter((c) => c.caseId === p.id && c.outcome === "Reached")
      .toSorted((a, b) => a.at.localeCompare(b.at))[0]
    return first
      ? [(Date.parse(first.at) - Date.parse(p.dischargedAt)) / HOUR]
      : []
  })
  const barrierCounts = barriers
    .filter((b) => b !== "None recorded")
    .map((b) => ({
      barrier: b,
      count: state.contacts.filter((c) => c.barrier === b).length,
    }))
    .toSorted((a, b) => b.count - a.count)
  const targets = [
    [
      "Discharge ingestion",
      "< 2 hours",
      `${rows.filter((r) => r.lateIngestion).length} late in sample`,
      "Synthetic timestamps; no EHR integration",
    ],
    [
      "Pharmacy feed",
      "< 6 hours",
      `${rows.filter((r) => r.stale).length} stale in sample`,
      "Simulated pharmacy records",
    ],
    [
      "Clinic availability",
      "99.9%",
      "Not measured",
      "Needs longitudinal monitoring",
    ],
    [
      "Read / write latency",
      "P95 < 200 / 300 ms",
      `${readMs ?? "—"} / ${writeMs ?? "—"} ms last request`,
      "Single observations, not percentiles",
    ],
    [
      "Write durability",
      "RPO = 0 target",
      `${state.revision} committed command(s)`,
      "Atomic SQLite event append; disaster recovery not validated",
    ],
    [
      "Escalation routing",
      "< 5 minutes",
      "Persisted in same command",
      "No real notification or external clinician delivery",
    ],
  ]
  return (
    <section className="panel">
      <h2>Supervisor & service evidence</h2>
      <p className="muted">
        Declared design targets, not a certified clinical SLA.
      </p>
      <div className="metrics slim">
        <div className="metric">
          <span>Unassigned</span>
          <strong>{rows.filter((r) => r.patient.owner === null).length}</strong>
          <small>Current cases</small>
        </div>
        <div className="metric">
          <span>Reached contacts</span>
          <strong>{totalContacts}</strong>
          <small>Sample log outcomes</small>
        </div>
        <div className="metric">
          <span>First reached contact</span>
          <strong>
            {timings.length > 0
              ? `${Math.round(
                  timings.reduce((a, b) => a + b, 0) / timings.length
                )}h`
              : "—"}
          </strong>
          <small>{timings.length} case(s) with reached contact</small>
        </div>
      </div>
      <h3>Reported barriers (contact logs)</h3>
      <div className="chip-list barrier-list">
        {barrierCounts.map((b) => (
          <span className="pill" key={b.barrier}>
            {b.barrier}: {b.count}
          </span>
        ))}
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Service target</th>
              <th>Objective</th>
              <th>Evidence</th>
              <th>Boundary</th>
            </tr>
          </thead>
          <tbody>
            {targets.map((t) => (
              <tr key={t[0]}>
                {t.map((x) => (
                  <td key={x}>{x}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="section-heading">
        <h2>Immutable command audit</h2>
        <button
          onClick={async () => {
            try {
              setEvents(await readAudit())
              setAuditError("")
            } catch {
              setAuditError("Audit could not be loaded.")
            }
          }}
        >
          Load audit
        </button>
      </div>
      {auditError && <p role="alert">{auditError}</p>}
      {events &&
        (events.length === 0 ? (
          <p>No commands committed yet. Seed fixtures are not audit events.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Receipt</th>
                  <th>Action</th>
                  <th>Case</th>
                  <th>Actor</th>
                  <th>Recorded (UTC)</th>
                </tr>
              </thead>
              <tbody>
                {events.toReversed().map((e) => (
                  <tr key={e.commandId}>
                    <td>#{e.revision}</td>
                    <td>{e.command.kind}</td>
                    <td>{e.command.caseId}</td>
                    <td>{e.actor}</td>
                    <td>{e.recordedAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </section>
  )
}
const App = (): ReactNode => {
  const vm = useWorkbench()
  const [view, setView] = useState<View>("Worklist")
  const [filter, setFilter] = useState<Filter>("All cases")
  const [selected, setSelected] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const pick = (f: Filter): void => {
    setView("Worklist")
    setFilter(f)
  }
  const state = vm.state
  const rows = state ? queue(state) : []
  const visible = rows.filter(
    (r) =>
      match(r, filter) &&
      `${r.patient.name} ${r.patient.id}`
        .toLowerCase()
        .includes(query.toLowerCase())
  )
  const completed =
    state?.tasks.filter((t) => t.status === "Completed").length ?? 0
  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <div className="mark">C</div>
          <div>
            <strong>
              CARE<span> / C</span>
            </strong>
            <small>Coordination workbench</small>
          </div>
        </div>
        <span className="eyebrow">WORKSPACE</span>
        {(["Worklist", "Clinician queue", "Audit & SLAs"] as const).map(
          (v, i) => (
            <button
              key={v}
              className={`nav ${view === v ? "active" : ""}`}
              onClick={() => {
                setView(v)
                setSelected(null)
              }}
            >
              <span className="nav-symbol">{["▤", "✚", "◫"][i]}</span>
              {v}
            </button>
          )
        )}
        <div className="sidebar-bottom">
          <div className="avatar">C</div>
          <div>
            <strong>Casey</strong>
            <small>Demo coordinator</small>
          </div>
        </div>
      </aside>
      <main className="workspace">
        <header className="topbar">
          <div>
            <div className="eyebrow">CASE C / 30-DAY READMISSION WORKFLOW</div>
            <h1>{view === "Worklist" ? "Patient worklist" : view}</h1>
          </div>
          <div className="badge">
            <span className="dot" /> Synthetic demo
          </div>
        </header>
        <div className="notice">
          Training prototype · do not enter real patient data · fixed demo
          clock: Dec 28, 2026, 16:00 UTC
        </div>
        {state ? (
          <>
            <Metrics state={state} pick={pick} />
            <div className="shift">
              <div>
                <strong>Shift progress</strong>
                <span className="muted">
                  {completed} / {state.tasks.length} outreach tasks completed in
                  this demo
                </span>
              </div>
              <progress
                value={completed}
                max={Math.max(1, state.tasks.length)}
              />
              <span className="tabular">
                {Math.round(
                  (completed / Math.max(1, state.tasks.length)) * 100
                )}
                %
              </span>
            </div>
            <div
              className={`save-status ${
                vm.status.kind === "Error" || vm.status.kind === "Unconfirmed"
                  ? "error"
                  : ""
              }`}
              role="status"
            >
              <span>
                {vm.status.kind === "Loading"
                  ? "Refreshing…"
                  : vm.status.message}
              </span>
              {vm.status.kind === "Unconfirmed" ? (
                <button onClick={() => void vm.retry()}>
                  Retry same action
                </button>
              ) : (
                <button disabled={vm.busy} onClick={() => void vm.refresh()}>
                  Refresh
                </button>
              )}
            </div>
            {view === "Worklist" && (
              <section className="panel">
                <div className="section-heading">
                  <div>
                    <h2>Prioritized queue</h2>
                    <p className="muted">
                      Escalation first, then urgency and due time.
                    </p>
                  </div>
                  <button
                    className="primary"
                    disabled={vm.busy}
                    onClick={async () => {
                      const id = `C-${crypto.randomUUID().slice(0, 8)}`
                      if (
                        await vm.submit({
                          kind: "case.create",
                          caseId: id,
                          name: `Sample patient ${id.slice(2)}`,
                          dischargedAt: DEMO_NOW,
                        })
                      ) {
                        setFilter("All cases")
                        setSelected(id)
                        setQuery("")
                      }
                    }}
                  >
                    + New sample case
                  </button>
                </div>
                <div className="filters">
                  <div className="chip-list">
                    {filters.map((f) => (
                      <button
                        key={f}
                        aria-pressed={filter === f}
                        className={filter === f ? "selected" : ""}
                        onClick={() => setFilter(f)}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                  <input
                    aria-label="Find case"
                    placeholder="Search cases…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <div className="table-wrap">
                  <table className="queue">
                    <thead>
                      <tr>
                        <th>Patient</th>
                        <th>Priority / reason</th>
                        <th>Day</th>
                        <th>Pharmacy</th>
                        <th>Next task</th>
                        <th>Owner</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((r) => (
                        <tr
                          key={r.patient.id}
                          className={
                            selected === r.patient.id ? "row-selected" : ""
                          }
                        >
                          <td>
                            <button
                              className="patient-link"
                              onClick={() => setSelected(r.patient.id)}
                            >
                              {r.patient.name}
                              <small>{r.patient.id}</small>
                            </button>
                          </td>
                          <td>
                            <span
                              className={`pill ${r.priority.toLowerCase()}`}
                            >
                              {r.priority}
                            </span>
                            <small>{r.reason}</small>
                          </td>
                          <td>
                            <strong>{r.day}/30</strong>
                            <div className="mini-progress">
                              <progress value={Math.min(30, r.day)} max={30} />
                            </div>
                          </td>
                          <td>
                            {r.med?.status ?? "Unknown"}
                            {r.stale && (
                              <small className="warm-text">Feed stale</small>
                            )}
                          </td>
                          <td>
                            <span className={r.overdue ? "warm-text" : ""}>
                              {dueLabel(r.deadline)}
                            </span>
                            <small>{r.tasks[0]?.kind ?? "—"}</small>
                          </td>
                          <td>{r.patient.owner ?? "Unassigned"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {visible.length === 0 && (
                    <p className="empty">
                      No matching cases. Choose another filter.
                    </p>
                  )}
                </div>
                <div className="table-footer">
                  {visible.length} of {rows.length} active cases
                </div>
              </section>
            )}
            {view === "Clinician queue" && (
              <section className="panel">
                <h2>Clinician review queue</h2>
                <p className="muted">
                  A durable internal routing record, separate from
                  acknowledgment. No external alert is sent.
                </p>
                {state.escalations.toReversed().map((e) => (
                  <div className="task" key={e.id}>
                    <div>
                      <button
                        className="patient-link"
                        onClick={() => setSelected(e.caseId)}
                      >
                        {state.cases.find((p) => p.id === e.caseId)?.name ??
                          e.caseId}
                      </button>
                      <p>{e.reason}</p>
                      <small>
                        {e.acknowledgedAt
                          ? "Acknowledged"
                          : "Awaiting clinician"}{" "}
                        · Routed at {e.routedAt}
                      </small>
                    </div>
                    <button
                      className="primary"
                      disabled={vm.busy || e.acknowledgedAt !== null}
                      onClick={() =>
                        void vm.submit({
                          kind: "escalation.acknowledge",
                          caseId: e.caseId,
                          escalationId: e.id,
                        })
                      }
                    >
                      Acknowledge
                    </button>
                  </div>
                ))}
              </section>
            )}
            {view === "Audit & SLAs" && (
              <Assurance
                state={state}
                readMs={vm.readMs}
                writeMs={vm.writeMs}
              />
            )}
          </>
        ) : (
          <div className="panel empty">
            <p>
              {vm.status.kind === "Loading"
                ? "Loading worklist…"
                : "The worklist could not be loaded."}
            </p>
            <button onClick={() => void vm.refresh()}>Try again</button>
          </div>
        )}
        <footer>
          Case C · React + TypeScript · durable event-backed demo · not for
          patient care
        </footer>
      </main>
      {state && selected && (
        <>
          <button
            className="scrim"
            aria-label="Close patient drawer"
            onClick={() => setSelected(null)}
          />
          <CaseDrawer
            key={selected}
            state={state}
            caseId={selected}
            busy={vm.busy}
            status={vm.status}
            retry={vm.retry}
            submit={vm.submit}
            onClose={() => setSelected(null)}
          />
        </>
      )}
    </div>
  )
}
const root = document.getElementById("root")
if (!root) throw new Error("Missing application root")
createRoot(root).render(<App />)
