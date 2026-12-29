# Case C — Care Coordination Workbench

An isolated, AI-assisted take-home demonstration of a 30-day post-discharge case workflow. It uses only fictional identifiers, synthetic clinical fields and a fixed demo clock (2026-12-28 16:00 UTC). **Do not enter actual patient information.** This is not a clinical decision-support system, a HIPAA-compliant deployment, or a claim about reducing readmissions.

## Run

From the some-ui root (Node 24+, the repository's pinned pnpm):

```sh
pnpm install --frozen-lockfile --filter @some-ui/care-coordination... --filter some-ui
pnpm --filter @some-ui/eslint-kit build
pnpm --filter @some-ui/care-coordination build
pnpm --filter @some-ui/care-coordination dev
```

Open `http://127.0.0.1:4381`. The Node TypeScript server serves the built React client and HTTP API. The local durable database defaults to `demo.sqlite` in the app directory; set `CARE_DB` to a different file for a clean fixture. A separate Vite dev server can proxy `/api` to that server. The production build also embeds the client in a server-backed Worker and uses the same API with a SQLite-compatible D1 binding. This app does not use the personal Home server or any real EHR/pharmacy connection.

## Demonstrate the workflow

1. The **worklist** begins with an escalated case, then raises Day 5–7 unconfirmed pickup/no scheduled follow-up, overdue outreach and missed appointments. Read the reason beside every priority. Filter by ownership, missing medication, missed appointments or escalation. Open patient 1042 to keep the worklist in place while viewing case detail.
2. Log the synthetic call outcome, optional concern and access barrier. Mark the linked task complete only for a reached call. Saving one contact and completing its task is one committed command. Snooze, assign, create a sample case or schedule an outreach action.
3. Simulate a pharmacy feed update. The status, freshness and worklist respond to the stored event. A filled prescription is not a confirmed pickup.
4. Route a simulated escalation with its reason; the clinician queue shows that durable item immediately, and the simulated clinician can acknowledge it separately. This is an internal queue, not a real clinical notification.
5. On **Audit & SLAs**, inspect the observed sample counters and the immutable command receipts. Reload to verify persistence. Archived cases disappear from the active worklist; their history remains.

## Architecture

- React client; named, typed commands and explicit loading/saving/ready/error/unconfirmed states. Optimistic projection is provisional until receipt; on rejection it rolls back or takes the server's current projection. An uncertain write keeps the original command ID for retry while the page stays open. No local-storage claim or offline queue; reloading during an uncertain write requires reconciling from the durable server audit.
- Shared Zod command boundary and response decoding; TypeScript case, task, contact, medication and escalation projections. `GET /api/workbench`, `GET /api/events`, `GET /api/health`, `POST /api/commands` (intent-based CRUD). The server validates case/task ownership, legal transitions and reasoned escalation. ContactLog has no edit/delete command; archive is logical deletion.
- Append-only SQLite event store (`revision` primary key, unique command ID). A read validates commands; expected revision plus unique next revision serializes concurrent writers. The insert is the atomic commit; a contact plus task transition and its audit entry cannot split. A repeated ID with identical payload returns its prior receipt; different payload conflicts. Triggers reject event update/delete. Projection derives the worklist from deterministic seeds plus committed events. Effective demo time and real server receipt time remain separate.
- Local Node adapter uses SQLite WAL + FULL synchronous; hosted adapter uses D1. No privileged database credentials or actual patient inputs in source. The hosting preview is intentionally private. Fixed demo actors are labels, not an authentication or authorization implementation.
- As designed for a bounded demo, the projection reads the full command sequence. A production design needs indexed per-case projections with a transactional outbox, scoped authorization, retention/erasure controls approved by the institution, bounded replay/checkpointing, backups and restore validation, identity provenance, and end-to-end integrations/alert-delivery receipts.

## SLA targets vs evidence

| Proposed target                   | What is demonstrable here                                                   | What remains unproven                                                                   |
| --------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Discharges < 2h                   | Synthetic discharge vs received timestamps; late count                      | EHR ingestion pipeline/freshness in production                                          |
| Pharmacy < 6h                     | Timestamp freshness flag; simulated update                                  | Actual pharmacy source and delivery                                                     |
| 99.9% availability during shift   | Health endpoint                                                             | Multi-zone deployment, monitoring, SLO window/error budget                              |
| P95 reads < 200ms; writes < 300ms | Last request timings (browser), Server-Timing                               | Representative load, percentile sample and production conditions                        |
| RPO = 0; append-only audit        | Acknowledged single-store commit, restart/replay checks, trigger protection | Disaster RPO, backups, tamper protection and regulatory compliance                      |
| Escalate < 5 min                  | Route and audit persisted in the same command; explicit acknowledgment      | External alert transport, on-call availability, timing through actual clinician receipt |

These are exercise targets supplied in the brief, not clinical standards. No patient safety outcome or clinical threshold is asserted.

## Verification

```sh
pnpm --filter @some-ui/care-coordination typecheck
pnpm --filter @some-ui/care-coordination lint:js
pnpm --filter @some-ui/care-coordination test
pnpm exec oxfmt --check apps/care-coordination pnpm-lock.yaml
pnpm exec stylelint 'apps/care-coordination/**/*.css'
```

The Vitest suite tests priority, atomic contact/task update, receipt retry, immutable event triggers, disk restart, invalid transitions, concurrent writes, case/task creation, snooze, and escalation/acknowledgment/archive. Browser smoke test uses a **new disposable database** with the server running; it logs a synthetic reached call, completes the task, routes a concern, acknowledges, reloads, inspects the audit, and checks the phone viewport:

```sh
CARE_DB=/tmp/case-c-browser.sqlite PORT=4381 pnpm --filter @some-ui/care-coordination dev
# In a second terminal:
pnpm --filter @some-ui/care-coordination test:browser
```

Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` if using a system browser; `CARE_URL` may specify the local test port. The smoke test writes synthetic records; don't run it on a shared or real environment.

## Publication and provenance

Built with ChatGPT under Paul's architectural direction; the user should review and be transparent about AI assistance if using this for a real assessment, and follow the assessment's rules. This is a separate branch demonstration. Do not merge into main or alter production CI/deployments for this take-home.
