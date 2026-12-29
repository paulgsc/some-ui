# Jobs module action-first design prototypes

Fictional, browser-local interactive design study. Nothing is connected to mail, employers, or the Android APK. No effect has been performed on real data.

## Direction

A: action-first list with deadlines, exact request/action, role and company. B: focused deck with one next decision and role context. Both preserve existing Today, Scout, Record and Interview views.

Current repository source reviewed at 488a8937b91961c53e114139e92d20817de4cb3d: apps/www/src/routes/_dashboard/_apk/jobs.tsx, components/jobs/today.tsx, record.tsx, applications.tsx, inbox-waits.tsx and lib/jobs/model.ts, record-view.ts, home.ts. Existing model already tracks mail outcomes, unmatched actionable replies, next-step answers and rejection hiding, with append-only event history. Existing brief and links should be evaluated as potential reused data, not replaced without investigation. This prototype explores the decision projection; no production source changes.

## UI contract / failure surface

Separate these dimensions rather than one status: application stage, observed message classification, identity-match certainty, context completeness, pending action/actor, external delivery receipt and mailbox cleanup disposition. A single reply can update an application and create an action. Source and derived facts retain timestamps and provenance. Never invent pay/location/deadlines, never turn absence into rejection.

- Application confirmation: quietly record after durable capture. A duplicate confirmation is idempotent.
- Rejection: quietly record. Default views suppress even the count; only explicit archived view shows it. Source cleanup only after durable preservation of required evidence.
- No response: time-derived waiting, or no reply observed; never a rejection. If sync is stale, do not assert no new response.
- Recruiter question: surface exact question, role snapshot and editable draft; user's unknown preferences must be supplied.
- Interview invitation/reschedule: offer time selection; pending request is not a booked interview; cancellation invalidates old slot. Show confirmed appointment only after receipt.
- Assessment: explain task, deadline/source, owner vs agent; prepare separately from approved submission. A sent or completed action must not imply acceptance/score.
- Offer: summarize known terms/missing terms; agent may compare, owner must decide. Refusal/withdrawal needs clear meaning, not a fake send.
- Unmatched/actionable: retain evidence, disambiguate or ask agent to clarify. Do not silently attach a reply to the wrong role.
- Recommended positions: Scout; reviewing/passing does not mean applied. Agent application submits only after appropriate authorization and stores actual receipt.
- Informational, duplicate, newsletter, spam: discriminate relevance/identity; passive job updates to record; unknown/unrelated mail stays untouched. A message containing both passive news and a request retains the unresolved action.
- Cleanup: verify append-only durable capture of original relevant metadata and necessary artifacts (links, attachments, request text, identity/source, timestamps); then enact separately authorized retention policy. Use recoverable trash first if possible. Track failed cleanup/retry, held source, and receipt as machine state. Never delete unknown/mixed messages or destroy an attachment still needed for an assessment. No actual email operations were implemented.

## Prototype limits

Static site with localStorage state and simulated action receipts; no real API, security policy, email processing, sending, external links, APK integration or automated authority. Extended examples add an offer and a reschedule. The user can compare both layouts on the same data, reset, and simulate offline/no confirmation. Actual implementation should preserve current jobs event log, use pure projections and exhaustive typed transitions; confirm provenance and rules with the owner before changing anything.

## Revision: concern explorer

The new default C separates four levels: concern counts, next-step groups, a minimal application selector, and a four-slide individual-job deck. Counts are obligations, not unique companies; the Cedar example has two separately owed tasks. No histogram is drawn. Back navigation preserves the prior grouping. Slide 1 presents what the employer actually asked (a board notification may be opaque); slide 2 preserves the original application facts; slide 3 differentiates historical fit from dated current research; slide 4 gives the actual next-action affordance. The previous A/B concepts remain available as comparisons.

The new Not interested affordance explicitly previews what closing a request or multiple verified requests for the same application means. It never sends an employer reply by implication. A decision is kept, and after simulated durable server acknowledgement the associated message is queued for recoverable Trash. The Mail Details surface models Pending sync, Held, Cleanup queued, Cleanup failed (retry), and Trash confirmed. Unmatched/opaque source remains held. No real mail operation, external sending, or APK/server changes occurred.

### Pivot semantics and deadlines

The explorer now shows top-level concern and lifecycle pivots: New requests, In progress, Saved for later, With agent, Awaiting confirmation, Completed, Not interested, Expired. A request identity is stable; changing the projected bucket does not remove the underlying record. Selecting an appointment or editing an unsent reply creates a draft; leaving the view places it in In progress, and Later stores the current slide, input and review stage. When reopening, resume the saved position. A ticket with an uncertain delivery remains in Awaiting confirmation even past a cutoff, not silently expired.

Known exact deadlines are modeled as time-zone-aware instants (fictional example). Clock means known deadline; amber clock and count indicate due within 48 hours. No source deadline means no artificial expiration. Time advance simulates expiry for new, unsent draft, deferred or agent-preparing requests when the verified cutoff has passed. Expiry means the owner's response window closed, not employer rejection; history and prior unsent work remain inspectable. Unknown deadlines and uncertain submitted deliveries are separately handled. These are browser-local projections, not production server state.

### Attention projection refinement

Today is action-focused: terminal Expired, Completed, and Not interested are excluded from the dashboard; no expiry count or expiry announcement. Routine rejections and expired/declined records are retained and hidden until the explicit Record “Include archived outcomes” control. Confirmed interviews remain accessible in Interview; completed records remain in Record. Open concerns and live work buckets appear only if nonempty. A verified deadline can silently remove an unanswered request from Today after the cutoff while preserving record and draft; an uncertain external submission stays actionable for reconciliation. This is a projection, not deletion.

### Selected design

Paul chose the concern explorer. The earlier A/B comparison controls are removed, so the prototype now opens directly to the single working design. The actual Jobs navigation (Today, Scout, Record, Interview) remains.
