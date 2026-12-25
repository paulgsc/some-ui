// ═══════════════════════════════════════════════════════════════════════════
//  CANON I — The Unobservable Learner
//  A Formal Theory of Adaptive Instruction under Latent State,
//  Bounded Persistence, and Absent Oracles
// ═══════════════════════════════════════════════════════════════════════════

#set document(
  title: "The Unobservable Learner",
  author: "some-ui Adaptive Learning Working Group",
)
#set page(paper: "a4", margin: 2.5cm, numbering: "1")
#set text(size: 10.5pt, lang: "en")
#set par(justify: true, leading: 0.68em)
#set heading(numbering: "1.1")
#set list(indent: 0.3em)
#set enum(indent: 0.3em)

// ── Local styling primitives ─────────────────────────────────────────────
//
// Numbering of Definitions / Axioms / Propositions / etc. is done BY HAND
// (the string passed as `num`), not via Typst counters, for the same reason
// the two sibling canons in this directory do it: the numbers are stable
// citation anchors across future amendments (§13), and this document expects
// to be amended far more often than either of them.

#let canon(kind, num, body, name: none) = [
  #v(0.55em)
  #block(inset: (left: 0pt))[
    *#kind #num.* #if name != none [_#name._ ] #body
  ]
  #v(0.35em)
]

#let definition(num, body, name: none) = canon("Definition", num, body, name: name)
#let axiom(num, body, name: none) = canon("Axiom", num, body, name: name)
#let proposition(num, body, name: none) = canon("Proposition", num, body, name: name)
#let theorem(num, body, name: none) = canon("Theorem", num, body, name: name)
#let lemma(num, body, name: none) = canon("Lemma", num, body, name: name)
#let corollary(num, body, name: none) = canon("Corollary", num, body, name: name)
#let remark(num, body, name: none) = canon("Remark", num, body, name: name)

#let proof(body) = [
  #v(0.15em)
  #block(inset: (left: 1em))[_Proof._ #body ∎]
  #v(0.35em)
]

#let rule(name, body) = [
  #v(0.4em)
  #block(
    inset: 8pt,
    stroke: 0.4pt,
    width: 100%,
  )[
    #text(size: 9.5pt)[*#name*]
    #v(0.2em)
    #text(size: 9.5pt)[#body]
  ]
  #v(0.4em)
]

// ═══════════════════════════════════════════════════════════════════════════
// FRONT MATTER
// ═══════════════════════════════════════════════════════════════════════════

#align(center)[
  #v(1.5cm)
  #text(size: 22pt, weight: "bold")[The Unobservable Learner]
  #v(0.4em)
  #text(size: 13pt, style: "italic")[
    A Formal Theory of Adaptive Instruction under Latent State,\
    Bounded Persistence, and Absent Oracles
  ]
  #v(1.2em)
  #text(size: 11pt)[Canon I of the Adaptive Learning Architecture]
  #v(0.15em)
  #text(size: 10pt)[
    Governing `@some-ui/honeycomb` · `@some-ui/leetype` · `@some-ui/topik` ·\
    `@some-ui/makjang` · `@some-ui/interview` · `pedagogy/` · and every tutor
    skill
  ]
  #v(1em)
  #text(size: 9.5pt)[Version 1.23 --- 2026-12-23]
  #v(2cm)
]

#block(inset: (left: 1.5em, right: 1.5em))[
  *Abstract.* Four learning surfaces in this repository --- a Hangul typing
  game, a code-typing trainer, a TOPIK study session, and a mock-interview
  recorder --- were each authored as a distinct application, and each
  independently arrived at the same structural failure: the quantity the
  product exists to move (what the learner knows) is nowhere represented, and
  in its place sits a scalar the product happens to have counted. This
  document does not begin by proposing a learner model and specifying its
  fields. It begins one level up, in a *Prolegomenon* that treats the choice
  of mathematical object as the primary result: it names the recurring pain,
  strips it to a computational class, eliminates six candidate abstractions
  (ordered syllabus, unlock DAG, scalar difficulty controller, spaced-repetition
  scheduler, end-to-end reinforcement learner, oracle-in-the-loop tutor)
  against that pain, and only then *derives*, rather than posits, that the
  system's internal state must be a *belief about a hidden process* and that
  any such system must factor into exactly five transformations. The canon
  then establishes the discipline's defining peculiarity, which distinguishes
  it from the estimation-and-control setting of this directory's sibling canon
  *The Unsettled Surface*: here the actuator and the sensor are *the same
  object*. An exercise both teaches and measures, and Theorem 4.2 proves that
  no exercise maximizes both at once --- so every adaptive system is
  continuously spending one against the other, and a system that does not do
  so explicitly is doing so unaccountably. From that duality, and from three
  hard exogenous constraints (no server, no background process, no guaranteed
  oracle), the remaining architecture is forced: belief must be a versioned
  *population prior plus sparse deviation plus bounded evidence ring*
  (Theorem 5.1); forgetting must be applied *lazily at read time* because a
  static client has no process in which to apply it eagerly (Theorem 5.3);
  no scheduling decision may depend on a remote model (Theorem 8.1); and every
  persisted artifact must be reconstructible-with-degradation from priors
  alone, because the storage is evictable and unsynced (Theorem 7.2). The
  model is then grounded, defect by defect, against the present source of
  `crates/hangul-game-core`, `packages/ui/{honeycomb,leetype,topik,interview}`,
  `pedagogy/`, and the tutor skills --- showing that the hint-visibility gate,
  the uniform random draw, the silent quota-failure swallow, and the
  diagnostic re-run at every session open are not four unrelated quirks but
  four theorems of this canon, three of which were already right for reasons
  nobody had written down.
]

#v(0.6em)
#block(inset: (left: 1.5em, right: 1.5em))[
  *Status of this document.* This is not a design proposal, and it is not a
  specification of a module to be built. It is filed as the reference from
  which every adaptive-learning decision in this repository is *derived*, and
  it is filed *before* the source it governs exists, deliberately. The
  motivating complaint --- that we are building the plane while flying it ---
  is a complaint about ordering, not about quality: each of the four surfaces
  is individually well-built, and each is individually unable to become
  adaptive, because adaptivity is a property of a state space none of them
  has. The remedy is not to refactor four applications. It is to fix the state
  space first, here, and let the four applications become renderers of it.
  Consequently: *no source change to a governed workspace should be authored
  against a user story until that story has been triaged against this canon.*
  A patch that cannot be traced to a numbered result below is a happy-path
  patch, and §10 exhibits four of them already shipped.
]

#v(0.6em)
#block(inset: (left: 1.5em, right: 1.5em))[
  *What kind of object this is.* The artifact maintained here is a *theory*,
  and its maintenance discipline is *theory revision*: the code is disposable
  and re-derived, while the canon is the durable object a falsifying
  observation revises. The design objective throughout is not "the true model
  of learning" --- human learning is unboundedly complex and no such model is
  available to a two-person project with no telemetry --- but the *minimal
  sufficient state space*: among all state spaces capable of expressing the
  pedagogical objective $J$ of §6 and proving the properties of §5--§9, the one
  of least informational content, i.e. the smallest model from which the
  implementation is uniquely derivable. This matters more here than in the
  sibling canons, because pedagogy is a field with an unlimited appetite for
  additional state: every additional latent trait is defensible in isolation,
  and every one of them manufactures new evidence requirements the observation
  channel of §3 cannot satisfy. The Prolegomenon below conducts that search in
  the open, before any notation is spent, and §12 states in advance what would
  refute the result.
]

#v(0.6em)
#block(inset: (left: 1.5em, right: 1.5em))[
  *Relation to the sibling canons.* Three canons now live in `docs/canon/`,
  and they are layered rather than independent. *The Unsettled Surface*
  (`dom-state-estimation-canon.typ`) establishes the general
  observe/estimate/plan/act factorization for maintaining an invariant over a
  process one neither controls nor fully observes; §P.4 below inherits its
  Theorem P.2 and extends it by one transformation, for a reason specific to
  this domain. *The Single-Glyph Ceiling*
  (`hangul-progression-canon.typ`) fixes the *content-model algebra* ---
  stimulus, answer sequence, content domain --- from which the exercises of §4
  draw their material; where this canon says "content", that canon says what
  the content is made of. This document owns exactly one thing neither of them
  owns: the learner.
]

#pagebreak()
#outline(title: "Contents", indent: auto)
#pagebreak()

// ═══════════════════════════════════════════════════════════════════════════
#heading(level: 1, numbering: none)[Prolegomenon --- Why This Object]
// ═══════════════════════════════════════════════════════════════════════════

A model earns its notation only after it has eliminated the alternatives. The
numbered canon (§1 onward) proves propositions about one specific mathematical
object; this Prolegomenon addresses the prior question the proofs cannot reach
from inside themselves --- *why is this the right object?* --- because an
architecture derived here should feel *inevitable* rather than *chosen*. A
reader who disagrees should be able to attack the document *here*, at the
choice of object, rather than quarrel with a definition after the object is
already fixed.

#heading(level: 2, numbering: none)[P.0 · Phenomenology (the pain, stated without a cure)]

Before any abstraction, the recurring field failures, named without proposing
a fix and each paired with the tacit assumption it falsifies. Every item below
is observed in this repository's present source or in its authors' reported
experience of using it; none is hypothetical.

- *The pile-up.* Each new pedagogical intention --- guided tutorial, timed
  assessment, listening drill, review of past mistakes --- arrives as a new
  component tree rather than as new data. The count of screens grows linearly
  in the count of user stories, and the branching inside them grows worse.
  --- _Assumes: a difference in how the learner should be treated is a
  difference in what should be rendered._
- *Vocabulary that is passable but not producible.* A learner clears every
  single-glyph challenge and remains unable to type a word, because the thing
  measured (recognition of a glyph) was silently taken as a proxy for a
  distinct, unmeasured thing (motor recall of an ordered sequence). --- _Assumes:
  one competence per item; competences do not decompose._
- *The uninformative miss.* A learner misses the same item five times and the
  system records five identical failures, though the five plausible causes ---
  ignorance, motor awkwardness, confusion with a neighbour, inattention,
  fatigue --- imply five different interventions. --- _Assumes: a response is
  evidence about the item it was collected on._
- *Amnesia between sessions.* Competence estimated in one session is
  reconstructed from scratch in the next, by re-running a diagnostic, or is
  not reconstructed at all. --- _Assumes: what was learned about the learner is
  cheaper to re-derive than to keep._
- *Monotone progress.* Score, XP, level, and the set of completed items only
  ever increase. A learner who has not opened the application in three months
  returns to a system that believes they are exactly as expert as when they
  left. --- _Assumes: knowledge does not decay, or decay is not the system's
  problem._
- *Silent disappearance.* The single most consequential learner behaviour ---
  not returning --- produces no observation at all, and therefore cannot
  influence anything. --- _Assumes: the observation channel carries what
  matters._
- *Adaptation that cannot be undone.* Where adaptation exists, it is a latch:
  a threshold is crossed, a flag flips, and nothing can flip it back within
  the session. --- _Assumes: adaptation is an event, not a control loop._
- *Incomparable competence.* Two surfaces measure the same underlying skill
  (typing fluency; Korean vocabulary) in units that cannot be compared, and
  neither can inform the other. --- _Assumes: a measurement means the same
  thing wherever it was taken._

Each symptom is shown below to be not an exceptional case to be
special-cased, but evidence that the problem was embedded in a state space too
small to be correct --- an *ontological* error the way a type error is a
*syntactic* one.

#heading(level: 2, numbering: none)[P.1 · Computational characterization]

Strip the subject matter away --- Korean, Rust, algorithms, interviews. What
remains is: *choose a sequence of interactions with a process whose state you
cannot read, in order to drive that state toward a target, where each
interaction both perturbs the state and returns a noisy, confounded
measurement of it, and where the process may unilaterally terminate the
interaction at any time.*

This is not curriculum sequencing (there is no fixed order to schedule; the
order is the output, not the input). It is not search (the objective is
defined over a state you cannot evaluate). It is not recommendation (the
target is not the learner's revealed preference; a well-chosen exercise is
frequently the one they would not choose). It is not testing (a test estimates
without intending to change what it estimates; here every measurement is also
an intervention).

It is the conjunction of three classical problems: *state estimation* over a
partially observable, non-stationary process; *experiment design*, because the
measurements are ours to choose and differ enormously in informativeness; and
*control under a terminal absorbing state*, because the learner can leave.
Naming the class is all P.1 claims. That estimation is *forced* rather than
merely available is argued in P.3 and must not be assumed here.

#heading(level: 2, numbering: none)[P.2 · Candidate models, and why six are rejected]

The falsifiable core of this document. Each row is an object capable, on its
face, of modelling "an app that adapts to a learner"; the verdict column is
the attack the pain of P.0 makes on it. Only the object surviving every attack
is carried into §1.

#table(
  columns: (3.6cm, 2.1cm, 1fr),
  stroke: 0.4pt,
  inset: 6pt,
  [*Candidate object*], [*Verdict*], [*Decisive objection*],

  [*Ordered syllabus* --- content as a linear sequence with a cursor],
  [Rejected],
  [The cursor is a position in the *content*, not a claim about the *learner*.
   It cannot represent decay (a cursor never moves backwards for reasons other
   than a repeat), cannot represent partial competence, and cannot represent
   two learners at the same position for different reasons. Present in
   `packages/ui/topik` (a `{batch, message, question}` cursor) and in
   `pedagogy/` (a checklist), and in both places the pain of P.0's "monotone
   progress" follows immediately.],

  [*Unlock DAG / skill tree* --- prerequisite graph with boolean gates],
  [Partly adopted],
  [The *graph* is retained and becomes Definition 1.2: prerequisite structure
   is real, is finite, and is the mechanism by which evidence propagates
   (Prop. 5.2). The *boolean gate* is rejected: a gate is an absorbing binary
   with no uncertainty and no decay, so it cannot express "probably knows,
   last confirmed in March", which is the modal state of every real learner.
   Present as `HashSet<String>` in the game modes and as an XP threshold in
   `packages/ui/leetype`.],

  [*Scalar difficulty controller* --- one dial, moved by a streak],
  [Rejected],
  [A single global scalar is a one-dimensional quotient of a per-concept
   belief; Theorem 6.1 proves that no policy distinguishing two concepts can
   factor through it. Worse, because the dial is shared, evidence collected on
   one item is gathered under conditions set by performance on others,
   destroying the independence the estimator of §5 needs (Axiom 3.2). This is
   the present model in `crates/hangul-game-core` and it is the single
   most load-bearing thing this canon replaces.],

  [*Spaced-repetition scheduler* --- SM-2 / Leitner / FSRS over items],
  [Partly adopted],
  [The *forgetting curve* and the *interval as a function of stability* are
   retained wholesale (Def. 5.4, Thm. 5.3): they are the best-evidenced
   component available and cost nothing to adopt. What is rejected is
   scheduling as the *whole* policy. A pure repetition scheduler assumes items
   are independent, assumes the only decision is *when*, and has no
   representation of *how* an item should be presented --- so it cannot
   express the guided/assessed distinction that P.0's first symptom is
   entirely about, and cannot trade measurement against instruction (Thm. 4.2)
   because it does not know it is measuring.],

  [*End-to-end reinforcement learner* --- policy learned from raw telemetry],
  [Rejected],
  [Not on principle --- §6 is explicitly written so that a learned policy can
   later replace the handwritten one without touching anything else --- but on
   *sample budget*. An RL policy over raw events must discover the concept
   structure, the forgetting dynamics, and the reward attribution from data;
   the available data is one learner, no server, and no logging pipeline.
   Adopting it now would mean shipping a model that cannot be trained,
   inspected, tested, or replayed. It is admitted in §6 as a *substitution*
   for the policy, never as the *object*.],

  [*Oracle-in-the-loop tutor* --- a language model decides what comes next],
  [Rejected],
  [Makes every scheduling decision depend on a remote, non-deterministic,
   rate-limited, unversioned service that the deployment target (a static
   client, §7) cannot assume. Theorem 8.1 shows this is not merely a cost
   concern: the continuation term of the objective (Axiom 6.1) makes latency
   and unavailability *pedagogical* failures, not infrastructural ones. The
   oracle is re-admitted, in strictly bounded roles, as a *content author* and
   a *sensor* (§8) --- never as the owner of state or policy.],

  [*Partially observable, non-stationary latent-state process over a finite
   concept graph, estimated then controlled, where the control action is
   simultaneously the measurement instrument*],
  [*Accepted*],
  [Survives every objection above. It presumes neither observability of
   competence, nor stationarity, nor independence of items, nor a cooperative
   oracle, nor a sample budget it does not have --- while retaining the
   prerequisite graph from the unlock DAG, the forgetting curve from the
   repetition scheduler, and a clean seam at which a learned policy may later
   be substituted. It is the *smallest* object retaining what works and
   discarding every assumption P.0 falsifies.],
)

#remark("P.0")[
  The accepted object is not the *most expressive* one. A full cognitive
  model --- working-memory load, interference, affect, motivation ---
  is strictly more expressive and is what the education literature would
  recommend. It is rejected on the minimal-sufficiency criterion stated in the
  front matter: each additional latent trait requires evidence the channel of
  §3 cannot supply, and an unidentifiable parameter is not a modelling
  refinement but a free variable the implementation must nonetheless carry,
  serialize, migrate, and defend. Expressiveness past the point of
  identifiability is pure liability.
]

#heading(level: 2, numbering: none)[P.3 · The necessity of estimation (derived, not defined)]

The belief object of §5 is not a design decision. It is forced, in five steps,
by the accepted object alone:

#proposition("P.1", name: "Estimation is forced")[
  Any adaptive learning system must maintain internal state that is a
  *hypothesis* about the learner, never a *record* of the learner.
]

#proof[
  (1) The quantity the system exists to move --- what the learner knows --- is
  not a field of any message the system receives; the system receives
  keystrokes, timings, selections, and silence. (2) Every such observation is
  consistent with many distinct competences (Axiom 3.1), so no observation
  determines the quantity. (3) The quantity changes between observations, both
  upward (study elsewhere) and downward (forgetting), by processes the system
  does not witness (Axiom 2.2), so even a once-correct record decays into a
  claim. (4) Therefore no structure the system maintains can *be* the
  learner's competence --- it can only be a claim about it, refutable by the
  next response. (5) A refutable, evidence-derived, decaying claim about a
  hidden process *is* an estimate, and the discipline maintaining it *is*
  state estimation. The belief is thus obtained, not selected.
]

Read in the reverse of the usual direction: one does not *choose* to model the
learner probabilistically and then justify the choice against simpler
alternatives; one observes that non-observability plus non-stationarity
*leaves no other object available*. A counter, a cursor, and a completed-set
are not simpler learner models --- they are learner models that have
implicitly asserted the observation was the state.

#heading(level: 2, numbering: none)[P.4 · The five transformations (a theorem, not a diagram)]

The sibling canon *The Unsettled Surface* proves (its Theorem P.2) that any
system maintaining an invariant over an environment it neither controls nor
fully observes must factor into four logically distinct transformations:
channel, estimator, planner, actuator. That result is inherited here without
re-derivation. This domain requires exactly one more, for a reason worth
stating precisely, because it is the whole difficulty of the field:

#theorem("P.2", name: "Mandatory factorization, with instrument")[
  Any adaptive learning system must contain five logically distinct
  transformations --- an *instrument* mapping (content, policy vector) to a
  concrete exercise; a *channel* turning learner behaviour and its absence into
  evidence; an *estimator* folding evidence into a maintained belief; a
  *policy* mapping belief to the next instrument configuration; and a
  *renderer* presenting the exercise --- and no two may be collapsed without
  forfeiting a result proved in §3--§9.
]

#proof[
  The five are pairwise irreducible.
  *Instrument $!=$ policy:* the policy chooses *what should happen* given a
  belief; the instrument determines *what that costs in evidence*, and by
  Theorem 4.2 the two objectives it serves are in tension, so a policy that
  cannot separately name the exercise it is configuring cannot make the
  trade-off it is required to make.
  *Instrument $!=$ renderer:* the same exercise is legitimately presented on a
  hex grid, in a code editor, as a flash card, or as audio, and Proposition 9.1
  shows these differ in nuisance latency by more than the effect the estimator
  is trying to detect; collapsing them makes every timing observation
  incomparable across surfaces (P.0's last symptom).
  *Channel $!=$ estimator:* evidence arrives confounded (Axiom 3.1), censored
  (Prop. 3.2), and delayed; recovering a coherent belief requires a fold that
  applies decay by timestamp (Thm. 5.3), which the channel --- which cannot see
  the belief --- is unable to perform.
  *Estimator $!=$ policy:* the belief is provisional and objective-agnostic
  (Def. 2.4), whereas the next exercise is a function of an externally declared
  pedagogical objective $J$ (Def. 6.2); folding $J$ into the estimator makes
  the persisted state invalid the moment the pedagogy changes, which
  Theorem 6.2 shows is fatal given that the pedagogy is precisely the part
  expected to change most.
  *Renderer $!=$ channel:* the renderer must be replaceable without
  invalidating persisted belief; if the renderer is the channel, then every
  visual change is a silent change to the measurement apparatus.
]

#remark("P.1", name: "Why the fifth transformation exists")[
  In the DOM setting of *The Unsettled Surface*, the actuator and the
  observation channel are distinct organs acting on distinct sides of the
  system: one writes, the other reads, and the canon's Axiom 3.5 exists
  precisely to stop the writes from being misread as evidence. Here that
  separation is *unavailable in principle*. The only way to act on a learner
  is to give them something to do, and the only way to observe a learner is to
  watch them do something. The exercise is one object playing both roles at
  once. The instrument is therefore not "the actuator, renamed" --- it is the
  place where the field's central conflict is localized, and §4 is the section
  that pays for it.
]

#heading(level: 2, numbering: none)[P.5 · Scope, and what is deliberately excluded]

Stated up front so that §12's falsifiers are not confused with known gaps:

- *Multi-learner, social, and comparative mechanics* are out of scope. They
  require a server (§7 forbids one) and their pedagogical value is contested.
- *Affect and motivation as modelled latent variables* are out of scope; only
  their behavioural shadow, continuation (Axiom 6.1), is modelled, because
  only that is observable.
- *Content authoring* is out of scope as a process, though §8 fixes the
  boundary at which authored content enters and what it must carry.
- *Assessment validity in the psychometric sense* --- whether the exercises
  measure what they claim --- is out of scope as a research question, but §12
  names it as the canon's largest standing risk.
- *Curriculum authorship* --- which concepts exist and how they depend on each
  other --- is out of scope; §1 fixes the shape of that artifact and requires
  it, but this canon does not author it.

#pagebreak()

// ═══════════════════════════════════════════════════════════════════════════
= The Domain: Concepts, Structure, and Identity
// ═══════════════════════════════════════════════════════════════════════════

Everything below is stated relative to a fixed subject matter. This section
fixes what a subject matter *is*, and establishes the one property of it that
the whole architecture rests on: that it is finite and enumerable in advance.

#definition("1.1", name: "Concept, concept space")[
  A *concept* is a unit of competence about which the system is willing to hold
  a separate belief and about which an exercise can supply evidence. The
  *concept space* $cal(K)$ is the finite set of concepts for a given subject
  matter. Each $k in cal(K)$ carries a stable identifier $"id"(k)$ (Def. 1.3).
]

The two criteria in that definition are jointly necessary and are the test for
whether a proposed concept is real. "Korean" is not a concept (no exercise
supplies evidence about it as such). "The particle 은/는 in contrast with
이/가" is a concept. "Recognises the glyph ㅃ" and "can type ㅃ under time
pressure" are *two* concepts, not one, and P.0's second symptom is exactly the
consequence of having conflated them.

#definition("1.2", name: "Curriculum graph")[
  The *curriculum graph* is the pair $(cal(K), prec)$ where $k_1 prec k_2$
  asserts that competence at $k_1$ is a prerequisite for competence at $k_2$.
  $prec$ is a strict partial order; its transitive reduction is the artifact
  actually authored.
]

#axiom("1.1", name: "Finite closure")[
  For every subject matter this system addresses, $cal(K)$ is finite, known in
  advance of any learner interaction, and does not grow in response to learner
  behaviour.
]

#remark("1.1", name: "The load this axiom bears, and its price")[
  Axiom 1.1 is the single most consequential assumption in this document and
  the one most likely to be wrong at the edges, so it is stated as an axiom
  rather than smuggled in. It is what makes a serverless architecture viable
  at all: it converts "remember everything the learner did" into "hold one
  number per concept", and $|cal(K)|$ is in the hundreds to low thousands for
  every domain here (jamo and their combinations; TOPIK grammar points and
  graded vocabulary; the CLRS/DSA concept inventory; Rust's ownership
  progression). The price is paid honestly in §12: the axiom is *false* for
  open-ended competences such as "explains an unfamiliar design trade-off
  clearly", and any user story requiring those is outside this canon until it
  is amended.
]

#definition("1.3", name: "Concept identity")[
  $"id"(k)$ is a stable string identifier, assigned once, never reused, and
  never derived from the concept's position, display name, or content. Content
  revisions may change a concept's exercises, wording, difficulty, and
  prerequisites; they may not change its identifier.
]

#theorem("1.1", name: "Identity is a precondition for persistence")[
  If concept identifiers are derived from content (index, title, file path,
  ordinal), then any content revision orphans an unbounded fraction of
  persisted belief, and the system is indistinguishable from one with no
  persistence at all.
]

#proof[
  Let $delta$ be persisted deviations keyed by derived identifiers (Def. 5.3).
  A content revision that inserts one item at position $i$ shifts every
  ordinal $> i$; a revision that retitles an item changes its title-derived
  key. In both cases the lookup for concept $k$ after revision returns either
  nothing (belief silently reset to prior) or the belief of a *different*
  concept (belief silently corrupted). The first case is equivalent to
  discarding state; the second is strictly worse than discarding it, since the
  policy of §6 will act confidently on a mismatched belief. Since revisions are
  expected --- content is versioned and shipped with the app (Axiom 1.2) ---
  the loss is not a rare event but the steady state.
]

#axiom("1.2", name: "Content ships, state persists")[
  Content --- concepts, exercises, prerequisite edges, difficulty parameters,
  reference profiles --- is a versioned build artifact shipped with the
  application and is never written at runtime. Belief is written at runtime and
  is never shipped. The two have independent lifecycles, and every belief
  record names the content version under which it was formed.
]

#proposition("1.1", name: "The present surfaces instantiate Def. 1.1 implicitly and badly")[
  Each governed workspace already has a de facto concept space, none of which
  satisfies Def. 1.3.
]

#proof[
  By exhibition. `crates/hangul-game-core` uses the jamo glyph itself as
  `identity: String` --- stable, but conflating the recognition and production
  competences of Remark 1.1 into one key, and scoped to a single content
  domain. `packages/ui/leetype` keys `SolveRecord` by `challengeId`, stable,
  but holds no concept below the granularity of a whole challenge, so
  "understands union-find" is not addressable. `packages/ui/topik` has no
  identifier at all below the file key: competence is a `score` integer over a
  `{batch, message, question}` cursor, all three components of which are
  positional and therefore violate Def. 1.3 by construction. `pedagogy/`
  identifies concepts by heading text in a markdown checklist. In no case does
  a concept identifier survive a content revision by design rather than by
  luck.
]

// ═══════════════════════════════════════════════════════════════════════════
= The Learner: Latent State
// ═══════════════════════════════════════════════════════════════════════════

#definition("2.1", name: "Latent learner state")[
  The learner's state at time $t$ is
  $ S_t = ( (mu_t (k))_(k in cal(K)), z_t ) $
  where $mu_t (k) in [0,1]$ is the true probability that the learner would
  respond correctly to a canonical exercise on concept $k$ presented at time
  $t$ under reference conditions, and $z_t$ collects learner-global quantities
  (fatigue, engagement, input fluency) that modulate responses without being
  about any particular concept.
]

The phrase *under reference conditions* is doing necessary work: without it,
$mu_t (k)$ is not a property of the learner at all, since the same learner
answers the same item differently when hinted, hurried, or tired. Reference
conditions are fixed by the policy vector of Definition 4.2 at a designated
neutral valuation; every non-reference observation must be corrected toward it
before it can update a belief about $mu$ (Prop. 9.1).

#axiom("2.1", name: "Non-observability")[
  $S_t$ is never available to the system. No message the system receives
  contains $mu_t (k)$ or $z_t$; only behaviour, and the absence of behaviour,
  is received.
]

#axiom("2.2", name: "Non-stationarity")[
  $S_t$ changes between observations, in both directions, by processes the
  system does not witness: forgetting decreases $mu$ monotonically in elapsed
  time absent rehearsal; study, exposure, and use elsewhere increase it
  without notice.
]

#axiom("2.3", name: "Endogeneity")[
  Every observation the system collects also changes what it is observing.
  Presenting an exercise on $k$ alters $mu(k)$ (by retrieval practice, by
  exposure to the answer, or by inducing fatigue in $z$), and the alteration
  is not small relative to the effect the observation is used to detect.
]

#remark("2.1", name: "Axiom 2.3 is where this canon parts company with its siblings")[
  *The Unsettled Surface* contains an axiom (its 3.5) whose purpose is to stop
  the system's own writes from being misread as evidence --- there, measurement
  disturbance is a *defect to be excluded*. Here it cannot be excluded, because
  it is the product. The system exists to change $mu$; the only way it can is
  by doing the very thing that also measures $mu$. Every theorem in §4 is
  downstream of this axiom.
]

#proposition("2.1", name: "A score is not a state")[
  No scalar accumulated over responses --- score, streak, XP, accuracy,
  words-per-minute, count correct --- is a sufficient statistic for $S_t$, and
  no policy over such a scalar can distinguish two learners requiring
  different interventions.
]

#proof[
  Let learners $A$ and $B$ have completed the same number of exercises with the
  same number correct, $A$ failing only on concept $k_1$ and $B$ failing
  only on $k_2$, with $k_1 != k_2$. Every accumulator named is a function of the
  counts alone and is therefore identical for $A$ and $B$, while the correct
  next exercise differs (it is about $k_1$ for $A$ and $k_2$ for $B$). A policy
  is a function of the state it is given; a function cannot return two values
  on equal inputs. Hence no such policy exists.
]

#corollary("2.1")[
  `GameStats { score, current_streak, best_streak, total_correct, total_missed }`
  (`crates/hangul-game-core`), `PlayerProgress { xp, level }`
  (`packages/ui/leetype`), and `ActiveSessionState.score`
  (`packages/ui/topik`) are, individually and jointly, incapable of supporting
  adaptation. This is not a criticism of their implementations, which are
  correct as *displays*. It is the observation that the display was mistaken
  for the model.
]

#proposition("2.2", name: "Completion is not a state either")[
  A set $C subset.eq cal(K)$ of "completed" concepts, with membership granted
  on a qualifying response and never revoked, cannot express (i) partial
  competence, (ii) uncertainty, or (iii) decay; and its induced policy ---
  "draw from $cal(K) without C$" --- provably stops adapting exactly when
  adaptation begins to matter.
]

#proof[
  (i) and (ii) are immediate: $C$'s indicator has codomain $\{0,1\}$ and
  carries no second moment. (iii): membership is granted by a monotone
  operation and there is no revocation rule, so $C$ is non-decreasing in $t$
  while $mu(k)$ is not (Axiom 2.2); hence for any $k$ admitted at time $t_0$
  and unpractised thereafter, $|C| $ and $mu(k)$ diverge without bound in
  probability as $t$ grows. For the policy claim: the draw is uniform over
  $cal(K) without C$, so all not-yet-completed concepts are equiprobable
  regardless of how nearly complete each is; the learner one response away from
  competence on $k_1$ and hopeless on $k_2$ receives them at equal rates,
  which is the definition of not adapting.
]

#corollary("2.2")[
  `CompletionMode.completed: HashSet<String>` and
  `VocabularyMode.completed: HashSet<String>` are instances of $C$. So is the
  checklist in `pedagogy/README.md`, and so is `ALGORITHM_UNLOCK_LEVEL` in
  `packages/ui/leetype`, which is $C$ quantized to a single threshold.
]

#proposition("2.3", name: "History is not a state")[
  A buffer of the most recent $N$ interactions is not a sufficient statistic
  for $S_t$ for any finite $N$, and cannot be made one by increasing $N$ within
  any storage budget of §7.
]

#proof[
  Fix $N$ and let a learner practise concepts $cal(K)_1$ exclusively for the
  last $N$ interactions, having demonstrated competence at $k in cal(K)
  without cal(K)_1$ before that window. The buffer contains no evidence about
  $k$; a system whose state is the buffer must therefore treat $k$ as
  unobserved, i.e. as prior, discarding a demonstrated result. Increasing $N$
  postpones but does not remove the boundary, since $N$ is bounded by the
  storage budget while elapsed time is not. Note also that the failure is not
  symmetric with forgetting: forgetting is *modelled* decay toward the prior at
  a rate that depends on demonstrated stability, whereas window eviction is
  *unmodelled* collapse to the prior at a rate that depends on unrelated
  activity.
]

#remark("2.2")[
  Prop. 2.3 refutes a specific and attractive proposal: that a small sliding
  window of recent question-answer pairs is sufficient, because a competent
  reader of that window --- human or model --- can infer everything relevant.
  The inference step is not the problem; the window is. What survives of the
  proposal is exactly its good half, and it survives as Definition 5.5: a
  bounded evidence ring is retained, not as the state, but as the *unfolded
  evidence* that justifies and permits revision of the state.
]

#definition("2.4", name: "Belief")[
  The system's belief at time $t$ is
  $ hat(B)_t : cal(K) -> [0,1] times RR_(>0) times TT times RR_(>0) $
  assigning to each concept $k$ a tuple $(hat(mu), hat(sigma), tau, lambda)$:
  a point estimate of $mu_t (k)$, a dispersion (how much the estimate should
  move on the next observation), the timestamp at which the estimate was last
  supported by evidence, and a stability parameter governing decay (Def. 5.4).
  $hat(B)$ additionally carries global estimates for $z$.
]

#theorem("2.1", name: "Uncertainty is load-bearing")[
  A belief that omits $hat(sigma)$ --- a point estimate per concept --- cannot
  support the policy of §6, and the omission cannot be repaired downstream.
]

#proof[
  The objective of Def. 6.2 contains an information term whose value on
  concept $k$ is a function of the *dispersion* of the belief at $k$: an
  exercise on a concept the system is already certain about yields nothing
  (Def. 3.2), regardless of whether that certainty is of high or low mastery.
  A point estimate assigns the same value to "0.5, from two hundred
  observations" and "0.5, from none", though the first should never be probed
  and the second should be probed immediately. Since the policy must
  distinguish them and the state does not, no function of the state
  distinguishes them, and no downstream component can recover the distinction.
  The same argument establishes that $tau$ is not optional: without it, decay
  cannot be applied (Thm. 5.3), and "0.9, confirmed today" is
  indistinguishable from "0.9, confirmed in March".
]

#remark("2.3", name: "On the temptation to store one number")[
  Theorem 2.1 is the answer to the recurring proposal that the learner model
  can be "just a mastery percentage per concept". It can be four numbers per
  concept or it cannot be adaptive; four numbers per concept for
  $|cal(K)| = 2000$ is under 100 KB serialized, which §7 shows is affordable
  by two orders of magnitude. The economy is not where the constraint binds.
]

// ═══════════════════════════════════════════════════════════════════════════
= The Observation Channel
// ═══════════════════════════════════════════════════════════════════════════

#definition("3.1", name: "Observation")[
  An *observation* is a tuple
  $ o = (k, e, r, Delta t, p, t) $
  recording that at wall-clock time $t$ the learner was presented an exercise
  $e$ bearing on concept $k$ under policy valuation $p$ (Def. 4.2), and
  produced outcome $r$ after latency $Delta t$. Outcomes include *correct*,
  *incorrect with response*, *expired*, *abandoned*, and *absent* (Prop. 3.2).
]

#axiom("3.1", name: "Confounded observation")[
  The map from learner state to outcome is many-to-one and is modulated by
  $z$, by $p$, and by renderer nuisance (Def. 9.2). In particular, a single
  incorrect outcome is consistent with: absent competence; present competence
  under motor failure; present competence confused with a neighbouring
  concept; present competence under attentional lapse; present competence
  under time pressure exceeding motor capability; and present competence with
  the response never attempted.
]

#theorem("3.1", name: "Single-channel non-identifiability")[
  From binary outcomes alone, on a single concept, no amount of data
  distinguishes the confounds of Axiom 3.1.
]

#proof[
  Let $H_1$ be "does not know $k$" and $H_2$ be "knows $k$ but the presentation
  exceeds motor capability", and let each produce an incorrect outcome with
  probability $q$. The likelihood of any sequence of binary outcomes on $k$ is
  a function of $q$ alone and is identical under $H_1$ and $H_2$; the
  posterior therefore equals the prior ratio for every sample size. The same
  construction applies pairwise to every confound listed.
]

#corollary("3.1", name: "The three admissible resolutions")[
  Identifiability must be bought, and there are exactly three currencies:
  *(a) vary the policy vector* --- present the same concept under different
  valuations of $p$ (with and without time pressure, with and without hint)
  and attribute the difference, which separates competence confounds from
  presentation confounds; *(b) vary the concept* --- observe neighbouring
  concepts and attribute correlated failure to the neighbourhood rather than
  the item, which separates confusion from ignorance; *(c) add a channel* ---
  collect evidence of a different type (latency distribution, a second
  modality, or a free-text self-report, §8) whose likelihood differs across
  the confounds. All three are the *deliberate design of the measurement*,
  which is why the instrument is a first-class transformation (Thm. P.2) and
  not an implementation detail of the policy.
]

#remark("3.1", name: "The repository's confusion structure is unmodelled and free")[
  Resolution (b) is nearly free in the Hangul domain and is not taken. The
  tense/plain/aspirate consonant families (ㅂ/ㅃ/ㅍ, ㄷ/ㄸ/ㅌ, ㄱ/ㄲ/ㅋ,
  ㅈ/ㅉ/ㅊ) are a known confusion structure available *a priori* from the
  writing system, requiring no learner data to author. Under Def. 1.2 they are
  edges; under Prop. 5.2 a failure on ㅃ then raises the probability that ㅂ
  and ㅍ are also unstable. The present engine, which keys everything on the
  glyph string alone, cannot represent the relation and therefore cannot
  perform the attribution.
]

#definition("3.2", name: "Evidential yield")[
  The *evidential yield* of an exercise $e$ under belief $hat(B)$ is the
  expected reduction in uncertainty about $S$ from observing its outcome:
  $ Y(e, hat(B)) = H(hat(B)) - EE_(r) [ H(hat(B) | r) ] >= 0. $
  An exercise with $Y = 0$ is *uninformative*: its outcome is predictable from
  the belief, and running it teaches the system nothing.
]

#proposition("3.1", name: "The system can produce zero-yield observations, and does")[
  If the exercise displays the answer, then for any belief, the outcome is
  predictable from the display rather than from $mu$, and $Y = 0$ with respect
  to $mu$.
]

#proof[
  Let $p$ have the hint enabled, so the correct response is visible at the
  moment of response. Then $"Pr"[r = "correct"]$ is a function of the learner's
  transcription ability, not of $mu(k)$; formally $r perp mu(k) | p$, so
  $H(hat(B)|r) = H(hat(B))$ and $Y = 0$ by Def. 3.2.
]

#corollary("3.2", name: "The hint gate, derived")[
  A system that credits mastery on a hinted response is updating belief on
  evidence with zero yield --- i.e. writing a posterior that its own likelihood
  does not support. The correct behaviour is to withhold the mastery update
  while the hint is visible, and this is a theorem, not a heuristic.
]

#remark("3.2", name: "Grounding: this rule is already in the source, undermotivated")[
  `CompletionMode::on_match`, `VocabularyMode::on_match`, and
  `EndlessMode::on_match` in `crates/hangul-game-core` all gate their mastery
  signal on `!show_romanization`. The governing canon *The Single-Glyph
  Ceiling* records (its Remark 6.2) that this gate was first mistaken for
  accidental coupling, removed in analysis, and then restored on direct
  product feedback that a hinted match "isn't evidence of recall". Corollary
  3.2 supplies the derivation that feedback was standing in for. The gate is
  correct; it was correct for a reason nobody had written down; and until now
  nothing prevented the next author from removing it again on the same
  reasoning that removed it the first time. That is precisely the failure mode
  a canon exists to end.
]

#proposition("3.2", name: "Absence is an observation")[
  Non-appearance is evidence and must enter the channel as a first-class
  outcome, not as a gap between observations.
]

#proof[
  Consider two learners with identical belief at time $t_0$; one returns daily
  for a week, the other not at all. At $t_0 + 7$ days their true states differ
  substantially --- in $mu$ by decay (Axiom 2.2) and in $z$ by disengagement ---
  and the difference is entirely determined by information the system
  possesses (the timestamps of its own sessions). A system that represents
  absence as "no rows" has that information but cannot act on it, because
  nothing in the channel fires. Since the policy is driven by the estimator and
  the estimator by the channel, absence must be lifted into the channel to
  have any effect. Operationally this means the channel emits a *censored*
  observation at read time --- the interval $[t_"last", "now"]$ during which
  the learner was not observed --- which is exactly the input the lazy decay
  of Theorem 5.3 consumes.
]

#axiom("3.2", name: "Shared presentation couples observations")[
  If a presentation parameter is global to a session and is itself driven by
  learner performance, then observations on distinct concepts collected within
  that session are not conditionally independent given $S$: the conditions
  under which concept $k$ was measured depend on responses to concepts
  $k' != k$.
]

#proposition("3.3", name: "The shared difficulty dial corrupts the evidence it collects")[
  Under Axiom 3.2, a naive estimator that treats within-session observations as
  independent will systematically overestimate mastery on concepts encountered
  during a high streak and underestimate it on concepts encountered after a
  miss.
]

#proof[
  Let $ell_t$ be the presentation window, decreasing with streak and increasing
  with misses. The probability of a correct outcome is increasing in $ell$ for
  fixed $mu$. A concept drawn during a long streak is presented at small $ell$,
  so a correct response there is *stronger* evidence than the same response at
  large $ell$; a naive estimator scoring both identically under-credits the
  former. Symmetrically, a concept drawn immediately after a miss is presented
  at large $ell$, where a correct response is weaker evidence, and is
  over-credited. The bias does not average out across concepts, because the
  assignment of concepts to streak positions is not independent of the
  concepts: the ones the learner is good at generate the streaks. In the
  present engine this is `current_lifetime_ms`, moved by `compute_speedup` and
  `compute_slowdown` in `internal/difficulty.rs`, shared across the entire
  board.
]

#corollary("3.3")[
  Presentation parameters must be recorded on the observation ($p$ in
  Def. 3.1) and corrected for by the estimator, *or* be held fixed per
  concept. They may not be global, learner-driven, and unrecorded, which is
  the present arrangement.
]

#definition("3.3", name: "Evaluation report")[
  An *evaluation report* is a tuple
  $ epsilon = (c, w, n, d, s, a, t) $
  in which the learner, at time $t$ and at the end of a unit of content $c$,
  states whether the unit was worthwhile ($w$), how keen they are for the next
  one ($n$), how its difficulty felt ($d$: too easy, about right, too hard),
  which of its items were blocking them ($s$), and, in free text, what they
  feel the teaching is making them into ($a$). Its
  object is the teaching, not the learner's competence: it names no concept $k$
  and carries no outcome $r$, so it is not an observation in the sense of
  Definition 3.1.
]

#proposition("3.4", name: "An evaluation report is not evidence of mastery")[
  No belief update may consume an evaluation report.
]

#proof[
  "Too hard" is consistent with low $mu$ over the unit's concepts; with high
  $mu$ under fatigue or disengagement in $z$; with a presentation that exceeded
  a nuisance parameter (Def. 9.2); and with a unit that is simply not what the
  learner wants to learn. These are Axiom 3.1's confounds, reported instead of
  measured, and the report carries no outcome through which any of the three
  resolutions of Corollary 3.1 could separate them. Folding it into $U$
  (Def. 5.1) would write a posterior its own likelihood does not support ---
  the failure Corollary 3.2 derives for the hint, and the one §10 records for
  `packages/ui/topik`, where a learner-pressed `BATCH_PASSED` made the
  evaluation learner self-report and the score decorative.
]

#remark("3.3", name: "What an evaluation report is for")[
  The system makes no claim that a unit taught anything: by Theorem 3.1 a
  single unit's outcomes cannot carry that claim, and this canon does not
  pretend otherwise. It holds the weaker claim that persistence is how learning
  happens, so what a unit owes the learner is a reason to come back --- and
  the evaluation report is a measure of that, of how well the unit fit, not of
  what it taught. It is input to content generation, which is class IV (Def. 8.1) and happens
  at authoring time (Rem. 4.7): it steers which forms return, how long lines
  run and which scenes are chosen, within a level the report does not set. Two
  properties make it worth asking. It is cheap to falsify, because the
  observation record of the same unit says whether "too easy" held. And it
  carries what no observation record contains --- interest, frustration, and
  what the learner is trying to become --- which is exactly what a generator
  choosing among open-world outputs lacks. It is distinct from the self-report
  of Corollary 3.1 (c), which reports on competence and may enter the channel
  with its own likelihood; this one reports on the teaching and may not.
]

#corollary("3.4", name: "The handheld lesson asks for one")[
  The handheld Topik valuation (Cor. 4.5) gains one step: when a unit is
  completed, and before its closing tally, the learner is asked for an
  evaluation report. The step is skippable, gates nothing, and changes neither
  the tally nor any outcome. Its candidates for what was blocking are the
  probes the learner missed on first presentation, offered as choices: a miss
  is an outcome and remains one, and the selection is the report --- missing
  an item is not the same as being blocked by it. The report is persisted, like the resume point
  (Cor. 4.4 (iii)), outside the belief envelope, and losing one costs that
  report and nothing else.
]

#remark("3.4", name: "The disputed key")[
  An evaluation report may carry one further component: the set $f$ of items
  whose authored answer the learner disputes --- "this answer looks wrong",
  raised on an item already answered. Definition 3.3 is extended by $f$ and
  otherwise unchanged. Its object is the content, not the learner: it says
  that a candidate's authored validity (Rem. 4.7) may be mistaken, which is
  the one judgement Remark 4.7 withholds from runtime. It is therefore not an
  outcome, alters no outcome already recorded, and falls under
  Proposition 3.4 like the rest of the report. Because it is about the item
  rather than the unit, it outlives the rest: a learner who declines the
  report at the end of the unit has still raised the dispute, and $f$ is kept
  alone. Where content is authored under review (Prop. 8.1) the dispute is a
  report to the reviewer; where it is authored by the learner's own model
  (Def. 8.3) there is no reviewer, and $f$ is the only check on the key that
  runs inside the loop.
]

#remark("3.5", name: "The report selects by default")[
  Remark 3.3 placed the evaluation report as input to content generation. It
  is amended in one respect: by default the report steers *selection*, not
  generation. The learner chooses among a small set of served units
  (Cor. 8.3), and the report orders them on the device. That makes it a
  class I decision under Definition 8.1, with no oracle involved. The report
  still does not set the level: the order is taken within the level the
  learner holds. It acts through three things a unit's manifest entry
  carries:
  (i) a unit whose authored relations include one the learner named
  blocking comes first, so what blocked them returns;
  (ii) length follows the verdict: "too hard" or "running out of steam"
  puts shorter units first, and "too easy" puts longer ones first;
  (iii) a unit the learner just reported on comes later. It is never
  hidden, because going through a unit again is expected.
  (i) outranks (iii): when the unit just reported on is the one that
  exercises what blocked the learner, it is the unit to go back to.
  Generating a unit from the report stays available as the learner's
  opt-in path (Cor. 8.2). Proposition 3.4 is untouched: an order is not a
  belief.
]

#remark("3.6", name: "A stuck report is a pacing signal")[
  The read-aloud exercise (Def. 4.8) accepts one report from the learner
  while an item is showing: that it did not click --- they could not sound it
  out, or sounded it out and did not know it. The report names one item, is
  made in the moment, and is the learner's word alone: nothing checks it, and
  with the spoken response unobserved (Cor. 4.6) nothing could. It is
  therefore not an observation (Def. 3.1), since it carries no outcome the
  system could assign a likelihood to, and not an evaluation report
  (Def. 3.3), since its object is one item rather than the unit.
  Proposition 3.4's argument applies to it unchanged, and it may enter no
  belief update. What it may do is steer pacing: the item returns later in
  the set and its pause lengthens (Cor. 4.6). A report that is only worth
  anything when it is made honestly must neither cost the learner anything
  nor pay them anything (Prop. 6.4 (ii)).
]

#remark("3.7", name: "A margin note")[
  A surface that shows one artifact at a time (a round's program, its bounds,
  its rewrites, its question) accepts a *margin note* on whichever artifact
  is showing, at any moment, before or after the learner commits. A note is a
  tuple $(c, x, kappa, a, t)$: the content $c$ it was raised on, the artifact
  $x$ of $c$ that was showing (with the member of $D$ the learner had picked,
  if any), a kind $kappa$, optional free text $a$, and the time $t$. The kinds
  separate the two reasons a learner stops, which this canon otherwise cannot
  tell apart: *unclear*, the learner cannot tell what is being asked; *gap*,
  they understand the question and do not know the answer; *wrong*, they
  think the artifact itself is mistaken (Rem. 3.4's dispute, raised on an
  artifact rather than an answered item); and *thought*, anything else. The
  kind alone is a complete note. Free text may be typed or spoken.

  A margin note is the learner's word about themselves or about the teaching,
  made in the moment and checked by nothing. Like the stuck report of
  Remark 3.6 it carries no outcome, so it is not an observation (Def. 3.1),
  and its object is one artifact rather than the unit, so it is not an
  evaluation report (Def. 3.3). Proposition 3.4's argument applies unchanged:
  *gap* is consistent with low $mu$, with fatigue, and with a presentation
  the learner could not parse, and the note carries nothing that separates
  them. So no belief update consumes a note, and neither does the draw of the
  next unit. What a note may do is what Remark 3.3 allows an evaluation
  report: it is input to content generation, carried in the prompt the
  learner copies to their own model (Def. 8.3), and it is the learner's own
  record of what the teaching made hard, for whoever revises that teaching.
  A note neither costs nor pays the learner anything (Prop. 6.4 (ii)), and
  no surface shows a count of them.

  Notes are a record outside the envelope (Rem. 7.5), bounded on their own:
  at most thirty are kept, the most recent; each expires after thirty days;
  and free text is cut at five hundred characters. Unlike an evaluation
  report's (Rem. 7.4), a note's free text is not deleted once a prompt has
  carried it, because it has a second reader, the learner reviewing their
  own record; the cap and the expiry bound it instead. Notes stay on the
  device (Rem. 7.3), are never sent by the application, and losing them
  costs the learner their notes and nothing else (Thm. 7.2), so a write that
  fails is swallowed (Prop. 7.2).

  A spoken note is persisted as its transcript; the audio is never written
  anywhere. The transcript is made by the speech recognizer the platform
  provides (the browser's, or the phone's), which may send the audio to its
  vendor to recognize it. That is a departure from Remark 7.3 that this
  application does not make itself and cannot prevent, so a surface that
  offers speech says, before the learner first speaks, that the platform
  recognizes it, and typing remains available everywhere speech is.
]

#remark("3.8", name: "The margin note, retired")[
  Remark 3.7 is retired: no surface governed here raises a margin note. What
  a learner wants to say about a unit they say as a session reflection, which
  the host application offers in every activity. Remark 3.7's reasoning
  stands for a reflection: it carries no outcome, so it is not an observation
  (Def. 3.1), and Proposition 3.4 keeps it out of every belief update and
  every draw. Two consequences differ. A spoken reflection is kept as the
  recording, on the device, and nothing transcribes it, so Remark 3.7's
  departure from Remark 7.3 (a platform recognizer that may send the audio to
  its vendor) is gone with the note. And the prompt the learner copies to
  their own model (Def. 8.3) no longer carries what they said: a reflection
  leaves the device only when the learner shares it, through the platform's
  share sheet (Rem. 8.3). Remark 3.3 still permits a prompt to carry such a
  report; carrying reflections would be a new amendment.
]

#remark("3.9", name: "A spoken reflection, heard at home")[
  Remark 3.8's "nothing transcribes it" is amended for the owner's deployment
  (Rem. 7.7) and no other. There a spoken reflection goes home as a voice note
  once it is kept, while the phone is paired with home, and home, where its
  hearing is turned on, transcribes it on its own hardware and keeps the words
  it heard beside the recording, never instead of it: the recording stays the
  reflection. Home is the owner's own storage (Rem. 7.7), so this is no
  departure from Remark 7.3, and Remark 3.7's platform recognizer, which may
  send the audio to its vendor, does not come back with it. The same holds of
  every take Remark 4.16 keeps as a spoken reflection is kept. The words home
  heard are not an observation (Def. 3.1) any more than the reflection is, and
  Proposition 3.4 keeps them out of every belief update and every draw. They
  leave home only as Remark 7.7 lets anything leave it. Where there is no home
  --- the Pages build, and every learner who is not the owner --- Remark 3.8
  holds as filed.
]

// ═══════════════════════════════════════════════════════════════════════════
= The Exercise: Instrument and Intervention
// ═══════════════════════════════════════════════════════════════════════════

This is the section the motivating complaint is actually about. The complaint
was that each new pedagogical intention produced another component tree; the
diagnosis is that pedagogical intention had been encoded as *control flow*
rather than as *data*, and the remedy is to exhibit the data.

#definition("4.1", name: "Exercise")[
  An *exercise* is a tuple
  $ e = (k, "obj", c, p, "term") $
  where $k in cal(K)$ is the concept under examination, $"obj"$ is the
  objective (what competence is being exercised: recognition, production,
  recall, transfer, discrimination), $c$ is the content instance drawn for it
  (a `Challenge` in the sense of *The Single-Glyph Ceiling* --- a stimulus
  paired with an ordered answer sequence), $p$ is the policy vector (Def. 4.2),
  and $"term"$ is the termination predicate.
]

#definition("4.2", name: "Policy vector")[
  The *policy vector* $p$ is a valuation of a fixed, finite set of independent
  presentation and evaluation decisions. The canonical dimensions:
  #v(0.3em)
  #table(
    columns: (3.4cm, 1fr),
    stroke: 0.4pt,
    inset: 5pt,
    [*Dimension*], [*Range and meaning*],
    [$p_"hint"$], [none / on-demand / progressive / full --- how much of the answer is exposed, and when],
    [$p_"pressure"$], [none / soft deadline / hard deadline, with the deadline value],
    [$p_"scored"$], [whether the outcome contributes to visible score],
    [$p_"credited"$], [whether the outcome updates belief (distinct from $p_"scored"$; see Rem. 4.1)],
    [$p_"retry"$], [forbidden / free / bounded --- whether an error may be corrected in place],
    [$p_"modality"$], [the stimulus channel: glyph / image / audio / prose],
    [$p_"response"$], [the response channel: keystroke sequence / selection / free text / spoken],
    [$p_"direction"$], [recognition (stimulus $->$ meaning) or production (meaning $->$ stimulus)],
    [$p_"repeat"$], [whether the item may re-present within the session, and after what],
    [$p_"reveal"$], [what is shown after the outcome: nothing / correct answer / explanation],
  )
]

#theorem("4.1", name: "Mode elimination")[
  The pedagogical "modes" that motivate separate implementations --- tutorial,
  assessment, review, drill, listening, dictation, timed test --- are not
  primitive. Each is a named point (or small region) in the product space of
  Definition 4.2, and the set of implementations required is a function of the
  *dimensions*, not of the number of named modes.
]

#proof[
  By exhibition, giving the valuation of each named mode:
  #v(0.3em)
  #table(
    columns: (2.6cm, 1fr),
    stroke: 0.4pt,
    inset: 5pt,
    [*Named mode*], [*Valuation*],
    [Tutorial],
    [$p_"hint" = "progressive"$, $p_"pressure" = "none"$, $p_"scored" = "false"$, $p_"credited" = "false"$, $p_"retry" = "free"$, $p_"reveal" = "explanation"$],
    [Assessment],
    [$p_"hint" = "none"$, $p_"pressure" = "hard"$, $p_"scored" = "true"$, $p_"credited" = "true"$, $p_"retry" = "forbidden"$, $p_"reveal" = "nothing"$],
    [Review],
    [$p_"hint" = "on-demand"$, $p_"pressure" = "soft"$, $p_"credited" = "true"$, $p_"repeat" = "on-error"$, $p_"reveal" = "answer"$],
    [Listening],
    [$p_"modality" = "audio"$, $p_"direction" = "production"$; every other dimension free],
    [Dictation],
    [$p_"modality" = "audio"$, $p_"response" = "keystrokes"$, $p_"hint" = "none"$],
    [Timed drill],
    [$p_"pressure" = "hard"$, $p_"repeat" = "always"$, $p_"hint" = "none"$, $p_"credited" = "true"$],
  )
  #v(0.3em)
  No two rows differ in anything except the valuation; in particular no row
  requires a term absent from Def. 4.2, and no row requires a different
  *renderer*, since by Def. 9.1 the renderer consumes the exercise state and
  the valuation is part of that state. Since every named mode is a valuation
  and valuations are data, the implementations required are one per dimension
  (to interpret it), not one per mode.
]

#corollary("4.1", name: "The pile-up, dissolved")[
  Under Theorem 4.1 the count of implementations is $O(|p|)$ and the count of
  named modes is unbounded and free. The motivating symptom --- "a new learning
  activity means a new component" --- is therefore not a discipline failure but
  a direct consequence of having no $p$: without it, a difference in valuation
  has nowhere to live except in a branch, and branches live in components.
]

#remark("4.1", name: "Why the scored and credited dimensions are separate")[
  They are routinely conflated and must not be. $p_"scored"$ is a *product*
  decision about what the learner is shown; $p_"credited"$ is an
  *epistemic* decision about whether the estimator may update. Proposition 3.1
  forces $p_"credited" = "false"$ whenever $p_"hint" = "full"$, regardless of
  what the score display does; conversely a diagnostic probe may be uncredited
  in the visible score and fully credited in belief. Collapsing them makes
  Corollary 3.2 inexpressible.
]

#definition("4.3", name: "Intervention gain")[
  The *intervention gain* of an exercise is the expected improvement it causes
  in the learner's true state:
  $ G(e, S) = EE [ mu_(t+1)(k) - mu_t (k) | e ] $
  where the expectation is over outcomes and the learner's response process.
]

#theorem("4.2", name: "Instrument--intervention tension")[
  $Y$ and $G$ cannot in general be maximized by the same exercise. Along the
  hint dimension in particular, they are strictly opposed: increasing
  $p_"hint"$ weakly increases $G$ and weakly decreases $Y$, and there exist
  beliefs at which both inequalities are strict.
]

#proof[
  Fix $k$ with $hat(mu)(k)$ low and $hat(sigma)(k)$ high. At $p_"hint" =
  "full"$: the learner is shown the answer, so $G > 0$ (exposure and guided
  production are learning events) while $Y = 0$ by Proposition 3.1. At
  $p_"hint" = "none"$: the outcome is a draw whose likelihood depends on
  $mu(k)$, so $Y > 0$; and $G$ is smaller in expectation for low $hat(mu)$,
  since the modal outcome is failure, from which the unhinted learner acquires
  no correct production (retrieval practice benefits accrue mainly to
  successful retrieval, and a failed unhinted attempt at an unknown item is
  near-zero gain and non-zero frustration cost). Both inequalities are
  therefore strict at this belief, and no valuation attains both maxima.
]

#corollary("4.2", name: "Every adaptive system spends one against the other")[
  Since no exercise is jointly optimal, the choice of $p$ is an *allocation*
  between learning now and knowing more in order to teach better later. A
  system without an explicit allocation is not avoiding the trade-off; it is
  making it implicitly, uniformly, and without record. This is the
  exploration--exploitation dilemma, and in this domain it has an unusual
  property: the exploratory action is the one that feels, to the learner, like
  being tested, and the exploitative action is the one that feels like being
  taught.
]

#remark("4.2", name: "The tutorial request, answered")[
  The motivating request --- "I need a tutorial mode where the vocabulary
  renders and I just key the jamo, with the current index highlighted" --- is
  now expressible without a new component and without a new mode: it is
  $p_"hint" = "progressive"$, $p_"pressure" = "none"$, $p_"credited" = "false"$,
  $p_"retry" = "free"$, over the existing word-challenge content of *The
  Single-Glyph Ceiling*. The highlight-current-index behaviour is not a
  pedagogical decision at all but a rendering of $p_"hint" = "progressive"$
  against the existing cursor $c$ of that canon's Definition 4.2, and belongs
  wholly to the renderer (§9). What the request *does* legitimately demand of
  this canon is Def. 4.2's $p_"credited"$ dimension: without it there is no way
  to say "this session is instruction, and its outcomes must not move the
  belief".
]

#corollary("4.3", name: "LeetType M20's valuation, declared")[
  LeetType milestone M20 occupies Theorem 4.1's *Tutorial* valuation ---
  $p_"hint" = "progressive"$, $p_"pressure" = "none"$, $p_"scored" = "false"$,
  $p_"credited" = "false"$ --- with two deviations worth naming rather than
  glossing: $p_"retry" = "bounded"$, not free (`MAX_STEP_ATTEMPTS = 3`; the
  bound is what makes the gate's escape, and therefore the exercise's
  termination, true); and $p_"reveal"$ is the *witness itself*, disclosed
  progressively by the control loop as it is earned, rather than a post-hoc
  explanation surfaced once the outcome is known --- a different point in the
  space from the Hangul tutorial case cited alongside Remark 4.2, and worth
  being legible as one. Under $p_"credited" = "false"$, Proposition 3.1 and
  Corollary 3.2 hold *vacuously* for every session this surface runs, hinted
  or not: no posterior is written, so none is written badly.
]

#remark("4.5", name: "The valuation is this increment's position, not a terminal design")[
  Corollary 4.3 records where M20 sits, not where `packages/ui/leetype` stays.
  The eventual product carries persistence and scoring (O3, O5) and will care
  about reveal state at the moment it is disclosed, not merely that
  disclosure occurred. The valuation changes when, and only when, a belief
  envelope (O3) exists for this surface to write into: at that point
  $p_"credited"$ moves off `"false"` for some subset of sessions,
  Proposition 3.1's vacuous satisfaction stops covering that subset, and the
  corpus facts LTY-SEAM S3 and S5 declare now --- transfer pairs, stable
  concept identity --- become inputs the estimator (O4) needs on day one
  rather than a retrofit onto a corpus that shipped without them.
]

#proposition("4.1", name: "Mode strings are a lossy quotient")[
  A mode selected by string at construction time --- `create_game_mode("completion" | "vocabulary" | "vocabulary-endless" | _)` ---
  is the quotient of the policy space by a partition into four cells, fixed
  before the first observation and unchangeable thereafter. Consequently
  (i) valuations differing only in a dimension not encoded by the string are
  inexpressible, and (ii) the policy of §6 cannot change presentation in
  response to evidence, since the mode is bound at construction.
]

#proof[
  Immediate from the signature: the mode is a `&str` consumed by a factory
  returning `Box<dyn GameMode>`, and the returned object's presentation
  behaviour is fixed for the lifetime of the engine. (i) follows because the
  four strings cannot encode a product space of $>= 2^6$ points; (ii) because
  no method on the trait accepts a revised valuation. The `endless: bool`
  field of `VocabularyMode` is the visible symptom: it is one policy dimension
  ($p_"repeat"$) that escaped the string and had to be smuggled in as a
  constructor flag, and it will not be the last.
]

#definition("4.4", name: "Session")[
  A *session* is a finite sequence of exercises delivered in one sitting,
  bounded by a wall-clock budget and by the learner's continuation
  (Axiom 6.1). Sessions are not pedagogical units: no belief update depends on
  session boundaries, and no concept's treatment is defined in terms of "this
  session". The session exists because attention and wall clocks exist.
]

#remark("4.3", name: "A session is not a batch")[
  Definition 4.4 is deliberately weaker than the present `packages/ui/topik`
  arrangement, in which content is grouped into fixed *batches*, a batch is
  passed or failed as a unit, and failure replays the identical batch from its
  first item. Under this canon, batch-level pass/fail is not a
  learner-model operation at all: it discards the per-item outcome
  distribution that Prop. 2.1 shows is the only thing carrying information,
  and its remedy (replay everything, in the same order) is the policy of
  maximal ignorance applied at the granularity of a file. The batch is
  admissible as a *content-authoring* convenience and as a UI pacing device.
  It is not admissible as a unit of belief.
]

#definition("4.5", name: "Assembly response")[
  The range of $p_"response"$ in Definition 4.2 is extended with *assembly*:
  the learner orders a presented multiset of tokens --- syllables, or
  space-delimited words (어절) --- drawn from the answer and padded with
  distractors, and the ordered sequence is the response. Nothing else in
  Definition 4.2 changes; the extension is a new value of an existing
  dimension, which is exactly the growth Theorem 4.1 says is cheap.
]

#remark("4.6", name: "Assembly is neither selection nor free text")[
  An assembly outcome must be recorded as $p_"response" = "assembly"$ and
  never folded as if it were free text. The tile inventory discloses the
  answer's *constituents* while withholding their *order*, so relative to a
  free-text response it is a partial hint in the sense of Proposition 3.1:
  its yield about recall of the constituents is reduced (to zero when the
  distractors are implausible), while its yield about their arrangement is
  not. Relative to a selection it is strictly more productive: the learner
  builds the response rather than recognising it. The direction and
  objective of the exercise are those of the item it realises; only the
  response channel --- and therefore the nuisance vector $nu$ of
  Definition 9.2 --- differs.
]

#corollary("4.4", name: "The handheld Topik valuation, declared")[
  The handheld renderer of `packages/ui/topik` (capability set per
  Definition 9.3: $p_"response" in {"selection", "assembly"}$,
  $p_"modality" in {"audio", "glyph"}$ with audio present iff a speech
  adapter is, and a budget of one conversation, resumable at line
  granularity) delivers two exercise kinds, each at a declared valuation.

  *Line* (listening): $p_"modality" = "audio"$, $p_"hint" = "progressive"$
  over the ladder audio $->$ Hangul $->$ gloss, $p_"pressure" = "none"$,
  $p_"scored" = "false"$, $p_"credited" = "false"$. Where no speech adapter is
  present the ladder starts at Hangul, since a rung the renderer cannot
  realise is outside its capability set.

  *Check* (comprehension): anchored to a line and presented immediately after
  it; $p_"response" = "selection"$ for a multiple-choice item and
  $"assembly"$ (Def. 4.5) for a free-text item; the anchor line's gloss is
  withheld until the check is answered; $p_"pressure" = "none"$,
  $p_"scored" = "true"$ (a per-conversation tally, never pass/fail),
  $p_"credited" = "false"$, $p_"retry" = "forbidden"$,
  $p_"repeat" = "on-error"$ (once, after the conversation's last line), and
  $p_"reveal" = "explanation"$ together with the withheld gloss.

  Three decisions are named rather than glossed. (i) The pacing unit is the
  *line*, extending Remark 4.3's admission of the batch as a pacing device to
  a finer grain; no batch-level pass/fail exists on this surface. (ii) A
  check's anchor is read from the content when it declares one
  (`anchorMessageId`, an authoring-time field per Prop. 8.1) and otherwise
  derived at runtime by textual containment, falling back to the last line;
  this is admissible because anchoring is pacing, not belief. (iii) The resume
  point persists a conversation index and a *message identifier*, resolved by
  identity on read and discarded to the conversation's start when it no
  longer resolves (Thm. 1.1); it is not a competence claim, so it sits outside
  O3, and losing it costs a restart and nothing else (Thm. 7.2).
  As in Corollary 4.3, $p_"credited" = "false"$ makes Proposition 3.1 and
  Corollary 3.2 hold vacuously, and Remark 4.5's trigger applies unchanged:
  when O3 exists, each check's $(p_"response", "rung reached on its anchor")$
  is the $p$ of the observation it emits.
]

#definition("4.6", name: "Utterance relation")[
  Let $u$ be an utterance of the content. An *utterance relation* is a
  labelled relation $r in cal(R)$ between $u$ and a candidate $u'$ --- another
  utterance, or a description of a situation or of a meaning --- drawn from a
  finite, authored set: tense shift, negation, question form, paraphrase,
  register shift, felicitous reply, situation of use, and gloss. A *morphism
  candidate* is a pair $(r, u')$; it is *valid* iff $u'$ stands in $r$ to $u$.
  A *morphism probe* is an exercise (Def. 4.1) whose content instance is $u$
  together with a set of candidates, asking either which candidates are valid,
  which one is not, or --- with $p_"response" = "assembly"$ (Def. 4.5) --- for
  the learner to construct the $u'$ that stands in a given $r$ to $u$.
]

#definition("4.7", name: "Comprehension order")[
  An exercise over an utterance $u$ is *first-order* when its objective is the
  image of $u$ under the gloss relation alone --- "what does this mean?" ---
  *second-order* when it asks for validity under a structural relation (tense,
  negation, question form, paraphrase), and *third-order* when it asks for
  validity under a pragmatic relation (felicitous reply, register, situation
  of use: when would this be rude, what would you say back).
]

#proposition("4.2", name: "First-order probes are confounded by content-word matching")[
  A first-order selection whose options differ in content words can be
  answered by recognising one content word of $u$ and matching it to the
  option that names it, without parsing the rest of $u$. Its outcome
  therefore does not discriminate a learner who parsed $u$ from one who
  recognised a single noun, and by Axiom 3.1 it confounds the competence it
  is taken to measure with a strictly weaker one.
]

#proof[
  By exhibition, from the handheld surface as shipped at v1.3. For
  $u = $ 가사가 예뻐요 the options were "The lyrics are pretty", "The singer is
  pretty", "The song is pretty", "The melody is pretty". The options share
  their predicate and differ only in the noun, so recognising 가사 (lyrics)
  selects the answer; the predicate 예뻐요, its tense, its register and its
  polarity need never be parsed. Two learners who differ in exactly those
  competences produce the same outcome distribution, which is Axiom 3.1's
  confounding stated for this item. A morphism probe holds the content words
  of $u$ fixed across its candidates and varies the structure a relation acts
  on --- 예뻐요 against 예뻤어요, 안 예뻐요, 예쁘세요 --- so its outcome depends on
  exactly the competence the first-order item let the learner skip.
]

#remark("4.7", name: "Validity is authored; grading is a lookup")[
  Deciding that a candidate stands in a relation to an utterance --- that
  안 주세요 is not the negation of a request, that -ㄹ게요 does not take a question
  form --- is semantic judgement, class IV under Definition 8.1. Candidates,
  their validity and their one-line reasons are therefore authored
  (Prop. 8.1), shipped with the content, and graded at runtime by lookup,
  which Proposition 8.3 already prefers. A rule-based conjugator that
  *generated* candidates at runtime would be admissible only where it is a
  deterministic grader in Proposition 8.3's sense; none is in scope here, and
  a malformed authored probe is dropped at load rather than failing the
  topik that carries it (Thm. 8.2).
]

#corollary("4.5", name: "The handheld Topik valuation, amended")[
  Corollary 4.4 is retained and amended in one respect: on the handheld
  surface the *Check* exercise is a morphism probe of order two or three
  (Def. 4.7), and first-order checks are withheld altogether --- a
  conversation that carries no probes is delivered as listening alone, rather
  than falling back to an item Proposition 4.2 shows is confounded. Probes
  are identified by an authored id, so a first try and a review entry are
  keyed by identity rather than position (Thm. 1.1). Every other decision of
  Corollary 4.4 stands: anchoring to a line, the gloss withheld until every
  probe on that line has been answered, repeat-on-error once, no pass/fail,
  $p_"credited" = "false"$. Two presentation choices are named. (i) Each
  candidate is shown with its differences from $u$ highlighted, which tells
  the learner *where* a relation acts but not *whether* it holds, and so is a
  rendering of the item rather than a hint on its outcome (Rem. 4.2). (ii) A
  gloss candidate inside a second-order probe exposes a *candidate* meaning,
  valid or not; under $p_"credited" = "false"$ this is harmless, and it is
  recorded here so that the day $p_"credited"$ moves (Rem. 4.5) it is a known
  interaction with Proposition 3.1 rather than a discovered one.
]

#remark("4.8", name: "The relation set is open")[
  Definition 4.6 is amended in one clause: a relation is not drawn from a
  finite set. It is authored with the probe and named by its author --- tense
  shift, negation and felicitous reply, but equally a reason connective
  exchanged for another (-아서 for -(으)니까), reported speech, or a register
  lowered by one step --- and the enumeration in Definition 4.6 is
  illustrative. What is fixed is the invariant, not the list: (i) the probe
  is never first-order, so its answer is never a gloss, the one relation the
  system reserves by name; (ii) validity is authored and graded by lookup
  (Rem. 4.7); (iii) the transformation is commensurate with the level of the
  content, acting on grammar that level supports. The order of a probe
  (Def. 4.7) is likewise authored with it, since whether a transformation
  acts on structure or on use is known to its author and not to any list.

  The closed set was a real defect, not a matter of taste. At the second
  TOPIK level most of the grammar is clause-linking (-아서, -(으)니까, -는데,
  -(으)면), for which the enumeration had no relation; a probe naming one was
  dropped at load by Theorem 8.2's safeguard, which a closed list turned into
  a silent filter on what could be taught. Which transformation a probe tests
  is content, like its prompt, and the system that delivers it has no need to
  know it.
]

#definition("4.8", name: "Read-aloud rep")[
  A *read-aloud rep* is an exercise (Def. 4.1) whose content instance is a
  word or a sentence, presented as glyphs, and whose objective is decoding
  aloud: the learner reads the item aloud before hearing it. Its direction
  is neither of Definition 4.2's --- not recognition (stimulus $->$
  meaning), nor production (meaning $->$ stimulus) --- but written form $->$
  spoken form, and $p_"direction"$ is extended with that value, *decoding*. It runs a
  fixed ladder advanced by the clock rather than by request --- the glyphs,
  the learner's *turn* to read them aloud, the item's audio, a second turn
  to repeat it (the *echo*), and its gloss --- and it ends when the ladder
  does. The learner's spoken response is not captured:
  $p_"response" = "spoken"$, unobserved. The concepts a rep examines are the
  words it presents, each identified by an authored concept identifier
  (Def. 1.3), with the word's dictionary form as content attached to that
  identifier rather than as the identifier itself: a word rep examines one,
  and a sentence rep examines each word its line is authored with. For
  read-aloud reps, Definition 4.1's $k$ is extended to a set $K_e$ of
  concepts, a singleton for a word rep; nothing else in Definition 4.1
  changes, and the extension is a new value of an existing component, the
  growth Theorem 4.1 says is cheap. A *set* is a short run of reps closed by a summary; it is
  the exercise's pacing unit in Remark 4.3's sense and nothing more, and a
  session (Def. 4.4) is as many sets as the learner chooses to run.

  The ladder is Corollary 4.4's *Line* ladder reversed. There the learner
  hears a line before reading it, which is the order in which a learner can
  understand every line by ear while never having read one.
]

#corollary("4.6", name: "The read-aloud valuation, declared")[
  The read-aloud renderer of `packages/ui/topik` (capability set per
  Definition 9.3: $p_"response" = "spoken"$ and unobserved,
  $p_"modality" = {"glyph", "audio"}$, and sets run hands-free one at a
  time, with no bound on a session beyond the learner's continuation,
  Def. 4.4) delivers the read-aloud rep (Def. 4.8) at one declared
  valuation. Audio is part of the capability set rather than optional in
  it: the ladder's audio and echo are the rep, so where no speech adapter
  is present the exercise is not offered at all, unlike Corollary 4.4's
  line, which falls back to starting at Hangul. The valuation:
  $p_"modality" = "glyph"$, then $"audio"$;
  $p_"direction" = "decoding"$ (Def. 4.8);
  $p_"hint" = "progressive"$ over glyph $->$ audio $->$ gloss, advanced by
  the clock;
  $p_"pressure" = "soft"$ --- the turn ends and the audio plays, and nothing
  is lost when it does;
  $p_"scored" = "false"$; $p_"credited" = "false"$;
  $p_"retry" = "free"$, realised as the echo;
  $p_"repeat" = "on-report"$ --- an item the learner reports stuck
  (Rem. 3.6) returns later in the same set, at most twice. A word reported
  on first sight is first *introduced* --- its audio, glyphs and gloss shown
  together, which is not a read-aloud rep and counts toward nothing
  (Prop. 6.4 (ii)) --- and then returns as a rep;
  $p_"reveal" = "answer"$ (the audio and, where it differs from the
  spelling, the pronunciation), then the gloss.

  Four decisions are named rather than glossed.
  (i) *Mixed sets.* A set interleaves words with sentences of several
  lengths, in an order drawn afresh for each set, and never presents three
  items of one kind in a row (Rem. 4.9).
  (ii) *A sentence's turn is set by level.* It lasts as long as a reader at
  the learner's chosen level needs to read that many syllables aloud, at a
  rate fixed per level, and nothing the learner does moves it. A parameter
  that is not learner-driven cannot couple observations as Axiom 3.2
  describes, whatever $p_"credited"$ becomes.
  (iii) *A word's turn adapts, and that is pacing.* It shortens a little each
  time the word runs without a stuck report and lengthens when one is made.
  The per-word factor is Corollary 6.1's pacing dial held per item rather
  than shared: it is keyed by the word's authored identity (Thm. 1.1), read
  by nothing but the pause, never shown as an achievement (Prop. 6.4 (iii)),
  persisted outside O3 like the resume point (Cor. 4.4 (iii); Rem. 7.5),
  and losing it costs the learner their pace and nothing else (Thm. 7.2).
  (iv) *The glyphs follow the sound.* While the learner reads and while the
  audio plays, the block being read or heard is marked --- a syllable at a
  time for a word, a word at a time for a sentence --- and while the audio
  and the echo run, blocks whose pronunciation differs from their spelling
  are shown as pronounced, then restored at the gloss. A word's division
  into stem and ending is shown only at the gloss, where it bears on
  meaning; shown earlier it would dim the syllables the learner still has
  to say. All of this renders $p_"hint" = "progressive"$ (Rem. 4.2) and
  belongs to the renderer. Its inputs --- where a stem ends, and a
  pronunciation where it differs --- are authored with the content
  (Prop. 8.1, Rem. 4.7); an entry whose pronunciation does not align with
  its spelling is shown without the substitution rather than dropped
  (Thm. 8.2).

  Nothing is checked: the gloss is shown, never asked for, so
  Proposition 4.2 has nothing to act on. As in Corollaries 4.3 and 4.4,
  $p_"credited" = "false"$ makes Proposition 3.1 and Corollary 3.2 hold
  vacuously. Remark 4.5's trigger does not carry over: with the spoken
  response unobserved this exercise emits no outcome, so O3 existing would
  give it nothing to credit. It would first need a channel (Cor. 3.1 (c),
  Prop. 8.2). A check at the end of a set, whose outcome the learner never
  sees, is drafted for a later amendment (issue \#1568) and is not part of
  this one.
]

#remark("4.9", name: "Variation against fitting the drill")[
  A drill whose items share a shape teaches the shape. A learner who only
  ever reads isolated words, each alone on the screen and each given the
  same pause, becomes practised at exactly that: decoding one short word at
  a comfortable rate, primed by the length of the pause and the rhythm of
  the set. Reading is not that. A reader reads a line, a long one included,
  in about the time the line takes to say. Corollary 4.6 (i) varies the
  three things a learner could otherwise fit --- the kind of item, its
  length, and its place in the set --- and (ii) ties a sentence's time to
  the level rather than to the learner, so the target is the rate at which
  that level reads, not one the learner has settled into. The order is
  drawn uniformly, which Proposition 6.2 shows is exactly right for a
  surface that holds no belief (Rem. 6.2); the one constraint on the draw,
  no three alike in a row, is a presentation constraint and selects nothing.

  What a set holds follows the same rule. Within a sitting the sentences are
  drawn without replacement: those not yet shown first, then, once every one
  has been shown, the one shown longest ago, and within a set a repeat comes
  after the sentences not yet shown. That selects by the sitting's own
  history, a list of the sentences the screen has shown since the sitting
  began, and holds no belief about the learner: it is a function of what was
  shown, never of what the learner did or failed to do. A sentence is shown
  when its rep reaches its first step, and a return or an introduction adds
  nothing (Prop. 6.4 (ii)), so withholding a stuck report changes no list and
  no later draw. The list lives in memory for as long as the sitting's clock
  (Rem. 4.10), is cleared when the next sitting starts, and is never stored.
  A word is not drilled on its own when a sentence of the same set holds it,
  which is a presentation rule of the same kind. When a sentence is back
  because the learner marked it stuck, or because the echo reads it a second
  time, the screen says so; and the count of sentences shown, and the note
  when every one has been, report what was shown and nothing about what was
  learned.
]

#remark("4.10", name: "The read-aloud session budget, amended")[
  Corollary 4.6 declared its capability set with "no bound on a session
  beyond the learner's continuation". That clause is amended, and the rest
  of Corollary 4.6 stands. Definition 9.3 requires a capability set to
  declare an upper bound on the session budget, and Definition 4.4 bounds a
  session by a wall clock as well as by continuation, so the clause declared
  a capability set no renderer can supply. The read-aloud renderer declares
  instead: sets run hands-free one at a time, as many as the learner
  chooses, and a sitting lasts at most thirty-two minutes. The rule is
  stated over everything the renderer shows, not over a list of screens:
  after thirty minutes nothing new begins --- no rep, no introduction
  (Cor. 4.6), no set summary (Def. 4.8), nor anything else --- and whatever
  is showing finishes, and the session ends. The renderer declares every
  screen it shows bounded at two minutes: a rep's ladder is bounded by its
  clock (Cor. 4.6), an introduction runs the same audio, glyphs and gloss
  without the learner's turns and is shorter, and a set summary closes
  itself when its countdown runs out. That bound on every screen, not on
  any one kind of screen, is what makes the budget finite.
  The set in progress is not abandoned: it resumes at its next rep when the
  learner next sits down, and the learner may do so at once. The bound marks
  a sitting and nothing else: no count is reset by it, nothing is withheld,
  no rep is cut short by it, and Proposition 6.4 compares ways through a
  set, never through a session.
]

#remark("4.11", name: "A consequence is a reveal")[
  Definition 4.2's $p_"reveal"$ gains a value, *consequence*: after an
  outcome, what is shown is content the chosen candidate leads to --- in a
  drama unit (Cor. 4.7), the scene the chosen option opens, authored with the
  unit (Prop. 8.1) --- with the candidate's authored reason available after
  it. It is a new value of an existing dimension, which Theorem 4.1 says is
  cheap: no mode is introduced, and every other dimension keeps its meaning.
  A consequence is presentation, not evidence. Which scene follows an outcome
  changes nothing about how the outcome is recorded (Cor. 4.7 (iv)).
]

#corollary("4.7", name: "A drama unit is a bounded tree")[
  The handheld Topik renderer (Cor. 4.4, Cor. 4.5) gains a second unit shape,
  the *drama unit*, which it plays in place of a conversation. A drama unit
  is one *scene*: lines and narration, each with the audio, Hangul and gloss
  ladder of Corollary 4.4, ending in at most one *choice*. A choice is a
  morphism probe of order two or three (Def. 4.6, Def. 4.7, Rem. 4.8) with two
  to four candidates, each identified by an authored id (Thm. 1.1) and each
  leading to a child scene, which is a scene in its own right. Corollary 4.4
  is retained and amended in four respects.

  (i) *The unit is a bounded tree, not a sequence.* No route crosses more than
  two choices: a scene two choices below the root has none, and the unit
  resolves there. A scene above it may resolve too.

  (ii) *A miss leads to its consequence, not to a repeat.* Corollary 4.4's
  $p_"repeat" = "on-error"$ is replaced. A candidate other than the one the
  item keys opens its consequence scene ($p_"reveal" = "consequence"$,
  Rem. 4.11), whose own choice, where it has one, is the repair item. What
  comes back after a miss is authored into that subtree and bounded by the
  tree's depth: there is no loop to retry in. $p_"retry" = "forbidden"$
  stands, so going back within a scene stops at its first line and never
  crosses a choice.

  (iii) *A choice off the route is no outcome.* A choice the learner's route
  never reaches was never presented, so it is not an outcome of any kind, and
  in particular not a miss.

  (iv) *An outcome is the first choice.* A choice's outcome is the candidate
  first chosen there, kept when the unit is gone through again, which
  Corollary 8.2 expects; a choice made again on a replay records nothing new,
  and a learner who reached a scene by a repair branch is recorded no
  differently for the items there.

  Every other decision of Corollaries 4.4 and 4.5 stands: first-order checks
  are withheld, $p_"pressure" = "none"$, $p_"credited" = "false"$ (so
  Proposition 3.1 and Corollary 3.2 hold vacuously, as there), and an item the
  audit rejects is not asked. In a tree that means its scene ends there and
  the subtree under it is dropped, which is Remark 4.7's "dropped at load"
  for a tree and leaves every route a unit (Thm. 8.2). One is amended in
  passing: $p_"scored" = "false"$, since the unit ends on how its scene
  resolved, not on a tally. The shape is checked in two audits by owner:
  the bounds and identities by `@some-ui/makjang`'s story audit, the items by
  `@some-ui/topik`'s teaching audit.
]

#remark("4.12", name: "A choice is about its scene")[
  Corollaries 4.4 and 4.5 present a check right after the line it anchors to,
  and withhold that line's gloss until it is answered. A choice in a drama
  unit is presented at the end of its scene and may turn on any line the
  route has shown, including lines whose gloss the learner has already
  reached. Its valuation is declared: $p_"hint" = "on-demand"$ over the route
  so far, since every line's gloss stays one rung away as the ladder allows.
  Candidates carry no gloss of their own, and each candidate's authored
  reason stays hidden until the choice is answered, as Corollary 4.4
  withholds the anchor line's gloss: an English rendering of each candidate
  would spell out the transformation the item tests, which is
  Proposition 4.2's confound by another road. That a line's gloss may be
  reached before the choice is answered is recorded here, as Corollary 4.5
  (ii) records the gloss candidate, so that the day $p_"credited"$ moves
  (Rem. 4.5) it is a known interaction with Proposition 3.1 rather than a
  discovered one: the rung reached on each line of the route is then part of
  the choice's $p$.
]

#remark("4.13", name: "The budget is one unit, and the resume point is a route")[
  The handheld capability set's budget (Def. 9.3), one conversation in
  Corollary 4.4, is one drama unit when the renderer plays one: one route
  through one tree, at most three scenes. The resume point of Corollary 4.4
  (iii) is amended: in place of a conversation index and a message
  identifier it holds the route (the candidate ids chosen from the root),
  where in the current scene the learner is (a line or narration by its id,
  the scene's open choice, or the unit's end), and the candidate first
  chosen at each choice reached
  (Cor. 4.7 (iv)). It is resolved by identity and discarded to the root when
  any part of it no longer resolves (Thm. 1.1). As before it is not a
  competence claim, it sits outside O3, and losing it costs a restart and
  nothing else (Thm. 7.2). Nothing crosses units: a drama unit refers to no
  other unit, and its generator is given none, beyond the digest of
  evaluation reports Corollary 8.2 already carries, which is about fit and
  not about what happened.
]

#remark("4.14", name: "The last unit crosses, and its review")[
  Remark 4.13's last sentence is amended for the handheld drama: one thing
  crosses units besides what Corollary 8.2 carried, the *record of the last
  unit* the learner played to an end. It holds the unit's identity, level
  and title; the scenes any play of it reached, by place and feeling; for
  each choice reached, its prompt, the candidate first chosen and whether
  that candidate answered it (the first choice of Cor. 4.7 (iv), with its
  text, since the unit is gone when the record is read); and an optional
  *drama review*. Nothing else crosses: no story, no cast, no line.

  (i) The review is an evaluation report (Def. 3.3) of another shape,
  offered at the unit's end and never required: whether the learner enjoyed
  it, how much Korean they are comfortable following next time (easier,
  about the same, more of a stretch), which scenes reached they want more
  of, and free text on where the drama should go. Its object is the
  teaching's fit, not the learner's competence; "about the same" from a
  learner who followed a tenth of the unit is complete and true. It names
  no concept and carries no outcome, Proposition 3.4 applies unchanged, and
  it gates nothing (Cor. 3.4's step, retired from the phone with the
  conversation lesson, is not reinstated).

  (ii) The first choices are outcomes, so the record holds observations
  (Def. 3.1). The surface keeps no belief, so no update consumes them; the
  application draws no inference from them and shows the learner none. They
  reach the learner's own model only inside the prompt the learner copies
  (Cor. 8.2), as text, and that model weighs them as the average and the
  review over them, strongly but never completely. That is input to content
  generation, class IV (Def. 8.1), which Remark 3.3 already allows a report;
  extended here to outcomes because the unit's shape is fixed, so its first
  choices support an inference about fit on average and nothing about any
  one item.

  (iii) It is a record outside the envelope (Rem. 7.5), bounded at one: a
  new unit's record replaces it, a unit being the same by identity and by
  content (an identifier a model chose can recur), and a replay of the same
  unit adds the scenes it reached and keeps the review and the first choices
  already recorded, as Corollary 4.7 (iv) keeps them. It expires after
  thirty days, its free text is deleted once a prompt has carried it
  (Rem. 7.4), it stays on the device (Rem. 7.3), and losing it costs the
  next prompt its last unit and nothing else (Thm. 7.2), so a write that
  fails is swallowed (Prop. 7.2), and the record before it is removed,
  since it describes another play. The level the learner holds defaults to
  the record's level; the review never moves it.
]

#definition("4.9", name: "Grammar-lens item")[
  A *grammar-lens item* is a morphism probe (Def. 4.6) over a pair of
  authored lines $(a, b)$: the *cue* $a$, which sets what $b$ must be --- a
  question, a time, a verb that takes one particle and not another --- and
  the *response line* $b$. Its relation is well-formedness of $b$ given $a$,
  or of $b$ alone where $b$ itself decides and the cue is absent (Rem. 4.8
  lets it be named so), and its order, two or three (Def. 4.7), is authored
  with it: a tense that ignores the cue's question fails a felicitous reply.
  Its candidates are $b$ as authored and *misforms* of $b$: $b$ with one
  written word replaced by a form a learner is known to write there, each
  naming one entry of an authored *mistake catalogue* (an identifier, a
  one-line rule, and where the mistake comes from). An item takes one of two
  shapes. A *pick* shows $b$ with one word's particle or ending left open
  and offers the authored form against that word's misforms. A *judge* shows
  $b$ whole, either as authored or with exactly one misform in place, and
  asks for the word that is wrong or for "looks right". Only a line with at
  least one misform yields items. Its objective is discrimination, and its
  concepts are the catalogue entries its line's misforms name, by identifier
  (Def. 1.3): Definition 4.1's $k$ is extended to a non-empty set $K_e$, as
  Definition 4.8 extends it for read-aloud, and a judge shown as authored
  examines the same set as every other item on its line. Its direction is a new
  value of $p_"direction"$, *judgement* (a written form to whether it is well
  formed), a new value of an existing dimension, which Theorem 4.1 says is
  cheap.

  Misforms are authored, never generated (Rem. 4.7): 부산에서 가요 is well
  formed (setting off from Busan), so the swap that makes 편의점에 일해요 a
  misform would make it valid.
]

#corollary("4.8", name: "The grammar-lens valuation, declared")[
  The grammar-lens renderer of `packages/ui/topik` (capability set per
  Definition 9.3: $p_"response" = "selection"$, the cue's modality within
  ${"glyph", "audio"}$, and the session budget of Remark 4.10) delivers
  Definition 4.9's item at one declared valuation, in its own session: the
  read-aloud start screen offers a read-aloud session and a grammar-lens
  session as two starts, and neither session's sets ever hold the other's
  items. The valuation:
  $p_"modality"$ of the cue one of ${"glyph"}$, ${"audio"}$ and
  ${"glyph", "audio"}$, drawn per item among those the item allows (an
  author may withhold audio alone from a long cue), uniformly from the
  set's seed, so the draw selects nothing (Rem. 4.9); $b$ is always glyphs,
  and where no speech adapter is present the cue is glyphs and the session
  is still offered;
  $p_"response" = "selection"$, observed;
  $p_"direction" = "judgement"$ (Def. 4.9);
  $p_"hint" = "none"$;
  $p_"pressure" = "soft"$, the deadline at two minutes: nothing counts down
  on screen, and an item unanswered when it is reached closes as *expired*
  (Def. 3.1);
  $p_"scored" = "true"$ --- right or wrong is shown at once, and the set's
  summary counts both under every catalogue entry the item showed: each
  misform a pick offered, the one a judge put in place, and, apart from
  them, judges shown as authored, which show none; $p_"credited" = "false"$;
  $p_"retry" = "forbidden"$; $p_"repeat" = "none"$;
  $p_"reveal" = "explanation"$ --- the authored form, the catalogue rule,
  the word of $a$ or $b$ that decided it, and for a missed pick what the
  chosen form does instead; after a miss, once the step-down of
  Remark 4.15 has ended.

  Three decisions are named.
  (i) *No meaning is given.* The surface shows no gloss of $a$ or $b$, before
  or after the outcome. Remark 4.8 (i) already reserves the gloss; here it is
  withheld from the reveal too, because the learner's own reading of what $b$
  means is what the sealed checks of Remark 4.15 sample, and a gloss shown
  first would answer them.
  (ii) *A misform is never voiced.* Speech is asked only for $a$ and for $b$
  as authored, and only $b$ as authored is offered for reading aloud
  (Rem. 4.16), so the session never rehearses the mistake it shows.
  (iii) *Some judges are right as written.* A share of judge items shows $b$
  as authored, fixed per set and never zero, so "looks right" is an answer
  the learner must sometimes give and the item asks for a judgement rather
  than a search.

  A set is a fixed number of items closed by its summary, and the budget is
  Remark 4.10's, stated over every screen this session shows --- an item, its
  reveal, each step-down question, the situation check, a take and the
  summary --- each bounded at two minutes, and a sitting of either session
  ends as Remark 4.10 says. An item's step-down and reveal belong to it: an
  item showing at thirty minutes finishes with both, and what does not begin
  is the next item. Grammar-lens items enter no practice record
  (Def. 6.6).
]

#remark("4.15", name: "The step-down and the situation check, sealed")[
  Two checks follow an outcome, and both are *sealed*: no answer to them is
  marked right or wrong, and nothing on the device acts on one beyond
  choosing the step-down's next question --- no summary, no later item, no
  policy reads it. After a miss,
  the *step-down* asks easier questions about the same $b$, one at a time,
  each on a lower rung of a fixed ladder --- name the line's tense, find its
  subject or object, find where a word's particle starts, find its verb ---
  and ends at the first one answered rightly, when the ladder runs out, or
  when the learner skips; it asks at most three. Its flow does disclose each
  answer, since it moves on after a wrong one and stops after a right one;
  what it withholds is any marking and the explanation. After alternate right
  answers, an optional *situation check* asks when someone would say $b$: a
  third-order probe (Def. 4.7) whose candidates are situations of use,
  authored with the line, and whose choice is acknowledged and nothing more.
  A situation is not a gloss (Def. 4.6 keeps the two relations apart), but it
  is the one place the learner's own language reaches the surface, and it is
  kept to that.

  Both are graded by lookup on authored data: the step-down on each word's
  role, its stem's end and the line's tense, offering a question only where
  its answer is unique in $b$; the situation check on its authored
  candidate. After a miss, the item's reveal (Cor. 4.8) waits until its
  step-down ends, since an explanation shown first would answer it
  (Prop. 3.1). Both are uncredited, unscored and skippable. Neither names a
  concept of its own, so their answers are not observations (Def. 3.1): they
  are the learner's answers kept as text, as a stuck report is (Rem. 3.6),
  and Remark 4.18 keeps them, the step-down's last rung above all.
]

#remark("4.16", name: "A take of one's own reading")[
  After the reveal the learner may record themselves reading $b$ as
  authored, before or after hearing it. The take is kept as Remark 3.8 keeps
  a spoken reflection, graded by nothing, carrying no outcome, and it leaves
  the device only as Remark 4.18's record does. The record keeps what can be
  said of a take without listening to it: how many were made, how long the
  last ran, and whether the learner heard $b$ first. A take is never
  required. Takes are bounded on their own (Rem. 7.5): at most forty, each at
  most thirty seconds. None expires and none is evicted: a take leaves the
  device only once the learner says an export carrying it arrived, and at
  the bound a new take is refused, with a line saying how to make room.
  Losing one costs the learner that recording and nothing else (Thm. 7.2).
]

#remark("4.17", name: "Time to answer, and racing")[
  The time from an item's appearing to its answer is recorded. An answer is
  *rushed* when it came sooner than the time to read $b$ aloud, and $a$ when
  $a$ was shown as glyphs, at twice the level's rate (Cor. 4.6 (ii)); a
  session is *racing* once three of its last five answers were rushed, and
  stays so. Neither is shown, neither gates or moves anything, and neither
  enters the summary, so no way through a set is paid or charged for its
  speed (in the sense of Proposition 6.4 and its clause (iii)). They are for
  whoever reads the record, who may weigh a racing session's outcomes less.
]

#remark("4.18", name: "The grammar-lens record")[
  The outcomes of Corollary 4.8 and Remarks 4.15--4.17 are kept as one
  record: per item, its identity, when it closed, the cue's modality, the
  answer and whether it was right or expired, the catalogue entries it showed and the one
  chosen, if a misform was, the time to answer
  and whether it was rushed, the step-down's questions, answers and last
  rung, the situation chosen, and the take's count, last length and whether
  $b$ was heard first; per session, whether it was racing. The items'
  outcomes are observations (Def. 3.1), and the sealed checks' answers ride
  with them as text (Rem. 4.15); the surface keeps no belief,
  so no update consumes them, and the application draws no inference from
  them. They reach the learner's own agent only inside the study-context
  export, a file the learner hands to the share sheet as Remark 8.3 allows
  and in which Remark 3.8's reflections already leave, as text, with the
  takes beside it. That extends Remark 4.14 (ii) from first choices to
  per-item outcomes, because the items are drawn from a fixed, authored
  catalogue: what an item's outcome supports is an inference about which
  catalogue entries, cues and rungs fit this learner, which is input to the
  next deck's authoring, class IV (Def. 8.1), and never to belief. The record
  is kept only where that export exists (the phone app); elsewhere nothing is
  recorded. It is a record outside the envelope (Rem. 7.5), at most a
  thousand items, and since it is the learner's history, none expires and
  none is evicted: an item leaves the device only once the learner says an
  export carrying it arrived, and only if it is unchanged since. At the bound
  a new item is not kept, and the session's summary says so until an export
  makes room. It stays on the device until then (Rem. 7.3), and losing it
  costs the next export its grammar-lens section and nothing else
  (Thm. 7.2), so a write that fails is swallowed (Prop. 7.2).
]

#remark("4.19", name: "A question on a read-aloud rep, withdrawn")[
  `packages/ui/topik` gave a read-aloud sentence a grammar question while its
  ladder ran (\#1791), with no amendment: it asked on a rep, which
  Corollary 4.6 says nothing does, and its set summary showed a found-of-asked
  tally, against Corollary 4.6's $p_"scored" = "false"$. It moved neither a
  word's pace nor the practice record. It is withdrawn, and Corollary 4.6 is
  restored as filed: a read-aloud set asks nothing. On a clocked turn the
  question competed with reading aloud, and its reveal came before it was
  understood (the owner, \#1839). What it asked survives as Remark 4.15's
  step-down; what it reached for is Definition 4.9's, in a session of its own
  (Cor. 4.8).
]

#definition("4.10", name: "Spoken turn")[
  A *spoken turn* is an exercise (Def. 4.1) in five steps. (1) The *prime*:
  its content instance $c$, what is put in front of the learner --- a
  moment, a feeling or a scene, in Hangul. (2) One *take*: the learner
  speaks, and the recording is the response. (3) The take *heard*: the words
  home transcribed from it, with the prime as the hearing's context
  (Prop. 8.5). (4) The learner's *confirmation* of the words heard, one of
  *meant* (they are what the learner meant to say), *again* (another take
  for the same prime, the first kept), or *fixed* (the learner writes the
  words they meant, kept beside the words first heard). (5) The *reply*: the
  next turn's prime. A track may add a way out of the confirmation of its
  own; each lands with an amendment of its own.

  Its direction is production (Def. 4.2), meaning $->$ spoken form, and its
  response is spoken and *observed*: unlike Definition 4.8's rep, the take
  is captured, and it is observed through the words heard of it and the
  learner's confirmation. Nothing in the turn has a right answer. For a
  spoken turn, Definition 4.1's $c$ is a stimulus with an empty answer
  sequence; its $k$ is extended to a set $K_e$ as Definition 4.8 extends it,
  the concepts the prime is authored with, and that set may be empty, since
  the turn credits nothing (Cor. 4.9). Nothing else in Definition 4.1
  changes.

  Which content supplies the reply, and when, is not settled here. A reply
  authored ahead of time is content under Proposition 8.1 and needs nothing
  new. A reply written by a model while the learner waits is class IV at
  runtime (Def. 8.1), which Proposition 8.1 places at authoring time, so
  admitting it is a later amendment (the owner's decision D1 on issue
  \#2545), and this one does not make it.
]

#corollary("4.9", name: "The spoken-turn valuation, declared")[
  The handheld renderer of `packages/ui/topik` gains the spoken turn
  (Def. 4.10). Corollary 4.4's capability set, $p_"response" in
  {"selection", "assembly"}$, is extended by $p_"response" = "spoken"$,
  observed, for this exercise alone, and only where the take is captured and
  heard: the phone app, paired with home. Where the take cannot be captured
  the turn is not offered, as Corollary 4.6's rep is not offered without
  its audio; Corollary 4.4's line and check are unchanged. The valuation:
  $p_"direction" = "production"$;
  $p_"response" = "spoken"$, observed;
  $p_"modality" = "glyph"$ for the prime, with the drama's renditions
  (Rems. 9.2, 9.3) where a scene primes it;
  $p_"hint" = "none"$;
  $p_"pressure" = "none"$ --- nothing times a turn;
  $p_"scored" = "false"$; $p_"credited" = "false"$;
  $p_"retry" = "free"$, realised as *again*;
  $p_"repeat" = "none"$;
  $p_"reveal" = "heard"$, a new value of an existing dimension (Thm. 4.1):
  the words home heard of the learner's own take, shown back as theirs. It
  is not a hint and not an answer: it discloses nothing the learner did not
  say, and there is no answer for it to sit beside.

  Three decisions are named rather than glossed. (i) *The confirmation is
  the learner's word*, checked by nothing. It makes the words heard an
  observation of what the learner said, never of whether it was right.
  (ii) *Everything is kept.* Every take, the words heard of it and the
  confirmation are kept, a fix beside the words first heard and never
  instead of them, on the device and home (Rem. 7.7); a turn's record is a
  record outside the envelope (Rem. 7.5), and the bound it is kept under
  lands with the source that keeps it. (iii) *A turn without its words is
  complete.* Where home's hearing is absent --- not paired, turned off, or
  the words not back --- the take is kept, the turn says it is not heard
  yet, and the learner may write the words, confirm them once they come, or
  move on (Prop. 8.5 (iv)).

  As in Corollaries 4.3--4.6, $p_"credited" = "false"$ makes
  Proposition 3.1 and Corollary 3.2 hold vacuously. Remark 4.5's trigger
  carries over with a condition: when O3 exists, a confirmed turn is an
  observation of production with no deterministic grader (Prop. 8.3), so
  crediting it needs a grader admitted first.
]

// ═══════════════════════════════════════════════════════════════════════════
= The Estimator
// ═══════════════════════════════════════════════════════════════════════════

#definition("5.1", name: "Belief update")[
  The estimator is a fold
  $ U : hat(B) times o -> hat(B) $
  incorporating one observation into the belief. It is a pure function, and
  the belief at any time is $U$ folded over the observation history in
  timestamp order from the initial belief $hat(B)_0$ (Def. 5.2).
]

#axiom("5.1", name: "Timestamp-ordered commutativity")[
  $U$ is commutative and idempotent over observations *bearing the same
  timestamp*, and is otherwise order-sensitive only through elapsed time. Two
  observations of the same concept minutes apart may be folded in either order
  with the same result; the same two observations months apart may not,
  because decay intervenes between them.
]

#remark("5.1")[
  Axiom 5.1 is the weakest form of the convergent-merge property that *The
  Unsettled Surface* obtains in full (its Theorem 5.1). It is weaker here for a
  concrete reason: that canon's estimator folds evidence about a state it does
  not believe changes between observations, whereas Axiom 2.2 says this one
  does. The practical consequence is a hard implementation obligation ---
  every observation carries a timestamp and the fold is performed in
  timestamp order --- and one prohibition: an "apply this batch of results"
  API that loses the per-observation timestamps is inadmissible.
]

#definition("5.2", name: "Reference profile")[
  A *reference profile* $rho_v$ is a versioned, shipped assignment of an
  initial belief to every concept, representing the population of learners the
  application expects. It is content (Axiom 1.2): authored, reviewed, shipped,
  and versioned, never written at runtime.
]

#definition("5.3", name: "Sparse deviation")[
  The persisted per-learner state is a partial map
  $ delta : "dom"(delta) -> "BeliefEntry", quad "dom"(delta) subset.eq cal(K) $
  defined only at concepts where the learner has been observed to differ from
  the profile by more than a threshold. The effective belief is
  $ hat(B) = Lambda_(Delta t) ( rho_v plus.circle delta ) $
  where $plus.circle$ is pointwise override and $Lambda$ is decay (Def. 5.4).
]

#theorem("5.1", name: "Prior decomposition")[
  The triple (versioned reference profile, sparse deviation, bounded evidence
  ring) is sufficient to reconstruct a belief adequate for the policy of §6,
  and is the smallest such representation under the persistence budget of §7.
]

#proof[
  *Sufficiency.* $rho_v$ supplies a defined belief at every concept, so the
  policy is total. $delta$ supplies every place the learner is known to differ,
  so the policy's ordering of concepts by expected value is correct wherever
  evidence exists. $Lambda$ supplies the time-dependence Axiom 2.2 requires. The
  ring supplies the recent evidence needed to revise (Def. 5.5). *Minimality.*
  Removing $rho_v$ forces a cold learner to a uniform belief, which by Prop. 6.2
  makes the policy uniform-random until enough evidence accumulates, at a rate
  bounded by session length --- i.e. the first sessions, the ones with the
  highest abandonment hazard, are the least adapted. Removing $delta$ removes
  all per-learner content. Removing $Lambda$ violates Axiom 2.2. Removing the
  ring leaves no evidence from which a revised profile or a corrected
  attribution can be recomputed, making every past update irreversible.
]

#remark("5.2", name: "Where the reference profiles come from, and the honest caveat")[
  Profiles are authorable today, without any learner data, from published
  structure that already exists: acquisition-order and frequency data for
  Korean grammar and vocabulary, the TOPIK level bands, the writing system's
  own confusion families, and --- for the systems and algorithms domains --- the
  well-documented consensus difficulty ordering (ownership before borrowing
  before lifetimes; recursion before dynamic programming; array before hash
  before union-find). The caveat is that a profile is a *prior over a
  population this project has not sampled*, so its calibration is unverified.
  §12 lists this as a falsifier: if observed learners diverge from $rho$ more
  than $delta$ can sparsely express, the decomposition's economy claim fails
  even though its structure survives.
]

#proposition("5.1", name: "Cold start is bounded by prior quality, not evidence")[
  For a learner with no observations, the policy's regret is entirely
  determined by $rho_v$. No estimator improvement can help; only a better
  profile can.
]

#proof[
  With $delta = emptyset$ and an empty ring, $hat(B) = Lambda_0 (rho_v) = rho_v$
  by Def. 5.3. The policy is a function of $hat(B)$ (Def. 6.1). Hence the first
  exercise, and every exercise until the first observation is folded, is a
  function of $rho_v$ alone.
]

#theorem("5.2", name: "Profile revision safety")[
  If $delta$ stores absolute beliefs, then shipping a revised profile
  $rho_(v+1)$ either has no effect on returning learners or silently
  contradicts their evidence. $delta$ must therefore store *deviations* and
  record the profile version $v$ under which they were formed, and a
  re-anchoring operator $ delta_(v) |-> delta_(v+1) $ must exist and be
  applied at load.
]

#proof[
  Suppose $delta$ holds absolute values at observed concepts. At a concept
  $k in "dom"(delta)$, the override wins and the revision is invisible --- so
  learners never receive corrections to a profile that was wrong exactly where
  they had evidence. At $k in.not "dom"(delta)$ the revision applies fully. The
  resulting belief mixes two profile versions with no record of which, so
  neither the deviation nor the base is recoverable, and no later correction is
  possible. Storing deviations keyed to $v$ makes re-anchoring a defined
  operation: $delta_(v+1)(k) = delta_v (k)$ composed with the change
  $rho_(v+1)(k) - rho_v (k)$ where the profile moved, with widened
  $hat(sigma)$ to reflect that the anchor itself moved.
]

#definition("5.4", name: "Decay operator")[
  $Lambda_(Delta t)$ maps a belief entry $(hat(mu), hat(sigma), tau, lambda)$
  to one in which $hat(mu)$ has relaxed toward the profile value and
  $hat(sigma)$ has widened, as a function of elapsed $Delta t = "now" - tau$
  and the stability $lambda$. $lambda$ increases with each successful spaced
  retrieval and decreases on failure; it is the state variable that
  distinguishes a fact learned once from a fact learned durably.
]

#theorem("5.3", name: "Decay must be lazy")[
  Under the persistence axiom of §7 --- a static client with no server and no
  background execution --- decay may not be implemented as a scheduled write.
  It must be a pure function evaluated at read time from the persisted
  timestamps, and consequently every belief entry must carry $tau$.
]

#proof[
  A scheduled write requires a process that runs while the application is
  closed. Axiom 7.1 grants no such process: the deployment target is a static
  client, executing only while a document is open. Therefore the *only* moments
  at which state can be rewritten are moments at which the learner is present
  --- precisely the moments when decay has already occurred and matters most.
  A decay implemented as a write on open would therefore have to reconstruct
  the elapsed interval anyway, from a stored timestamp, making the write
  redundant; and a decay implemented as a write on *close* is unreliable
  (documents are closed by termination as often as by navigation) and, worse,
  would have to *predict* the return time, which is unknown. Hence decay is a
  read-time function of $("now" - tau)$, and $tau$ must be stored. That the
  system is offline is not an obstacle to modelling forgetting: forgetting is
  the one dynamic that needs no observations at all, only a clock.
]

#corollary("5.1")[
  Absence therefore requires no special mechanism beyond Prop. 3.2 and Theorem
  5.3 acting together: the learner who does not return is modelled exactly, at
  zero cost, by the belief they will find when they do. A three-month gap
  produces a belief that is uncertain rather than stale, and the policy of §6
  will spend the first minutes of the returning session re-establishing
  measurement rather than pushing new material --- which is the behaviour the
  motivating complaint asked for, obtained without an inactivity heuristic.
]

#definition("5.5", name: "Evidence ring")[
  A bounded, fixed-capacity, timestamp-ordered buffer of the most recent
  observations, retained *in addition to* the belief, whose purposes are
  exactly three: (i) to permit an attribution to be revised when later evidence
  reinterprets an earlier outcome; (ii) to supply the input to any semantic
  sensor of §8, which needs raw responses and not summaries; and (iii) to make
  the estimator auditable and its updates replayable in tests. It is *not* the
  state (Prop. 2.3), and no policy may read it directly.
]

#proposition("5.2", name: "Evidence propagates along the curriculum graph")[
  An observation on $k$ updates the belief at every $k'$ related to $k$ under
  $prec$ or under a confusion edge, with magnitude decreasing in graph
  distance. Failure to propagate wastes the majority of the information a
  well-designed probe supplies.
]

#proof[
  If $k' prec k$ and the learner demonstrates competence at $k$, then by the
  meaning of $prec$ (Def. 1.2) they satisfy the prerequisite, so
  $"Pr"[mu(k') "high"]$ rises; conversely a failure at $k'$ lowers the
  probability of competence at every $k$ above it. A probe designed to load
  several prerequisites at once therefore reduces uncertainty at all of them,
  which is what makes a small number of well-chosen diagnostics competitive
  with a large number of narrow ones. Under a belief with no graph, each
  observation informs exactly one entry, and the diagnostic advantage vanishes.
]

#remark("5.3", name: "This is what makes the small-state claim work")[
  Propositions 5.1 and 5.2 together are the reason the persistence budget of §7
  is not merely survivable but comfortable. The system does not need many
  observations because (a) it starts from a population prior rather than
  ignorance and (b) each observation updates a neighbourhood rather than a
  point. The proposal the motivating attachment reached for --- that a handful
  of well-chosen forcing questions can substitute for a longitudinal record ---
  is *correct in this exact sense* and for these exact two reasons, and its
  error was only in what it kept afterwards: the answers, rather than the
  belief they justified.
]

// ═══════════════════════════════════════════════════════════════════════════
= The Policy
// ═══════════════════════════════════════════════════════════════════════════

#definition("6.1", name: "Policy")[
  A *policy* is a map $ pi : hat(B) -> e $ from the current belief to the next
  exercise, i.e. to a choice of concept, objective, content instance, and
  policy vector. It reads the belief and nothing else --- not the raw evidence
  ring (Def. 5.5), not the renderer, not the session history.
]

#definition("6.2", name: "Pedagogical objective")[
  The objective the policy maximizes over a horizon $T$ is
  $ J(pi) = EE [ sum_(t=0)^(T) gamma^t ( alpha dot G(e_t, S_t) + beta dot Y(e_t, hat(B)_t) ) dot "Pr"["continue" | e_(<=t)] ] $
  --- a discounted sum of intervention gain and evidential yield, *weighted by
  the probability that the learner is still there*. $alpha, beta >= 0$ are the
  explicit allocation demanded by Corollary 4.2.
]

#axiom("6.1", name: "The session is voluntary")[
  The learner may terminate at any time, permanently, without notice, and the
  hazard of termination depends on the exercises delivered. There is no
  mechanism by which the system can prevent this and no channel through which
  it learns the reason.
]

#remark("6.1", name: "Why continuation is inside the objective, not beside it")[
  It is tempting to treat engagement as a product concern layered on top of a
  pedagogical core. Definition 6.2 forbids that, and the reason is arithmetic:
  the objective is a *product* of per-step value and survival probability, so
  an exercise policy that is optimal per-step and halves the survival
  probability is worse than a mediocre one that does not. This is the formal
  content of "adaptive along the axis of abandonment". It also disposes of a
  common failure: a perfectly calibrated maximum-information policy probes
  exactly what the learner cannot do, which is exactly the experience a learner
  abandons. Maximum information is not the objective; it is one term of it,
  and its coefficient $beta$ is finite.
]

#theorem("6.1", name: "Scalar-dial insufficiency")[
  Let a policy's only actuator be a single scalar $ell$ shared across all
  concepts. Then for any belief $hat(B)$, the policy's behaviour is constant on
  the level sets of $ell$, and no such policy can implement any $pi$ that
  distinguishes two concepts with different beliefs.
]

#proof[
  The policy factors as $hat(B) -> ell -> e$. The first map has codomain $RR$,
  so it is a quotient of the belief space by all distinctions except one
  dimension. Any two beliefs mapping to the same $ell$ --- for instance,
  learner $A$ weak at $k_1$ and strong at $k_2$, and learner $B$ with the
  reverse, chosen so that their aggregate performance coincides --- produce the
  same exercise. Since the correct exercises differ (Prop. 2.1's argument), the
  policy is wrong on at least one of them. The failure is not one of tuning:
  no assignment of values to $ell$ repairs it, because the loss of information
  occurs before $ell$ is used.
]

#corollary("6.1")[
  `calculate_spawn_interval`, `compute_speedup`, and `compute_slowdown`
  (`crates/hangul-game-core/src/internal/difficulty.rs`) constitute a complete
  and correct implementation of a scalar controller, and are therefore
  incapable of adaptation in the sense of this canon, however they are tuned.
  They remain correct and useful as what they are: a *pacing* mechanism over
  the shared presentation parameter. Under Corollary 3.3 that parameter must
  additionally be recorded on each observation so the estimator can correct
  for it. The defect is not the dial; the defect is that the dial is the only
  actuator.
]

#proposition("6.1", name: "A latch is not a policy")[
  An adaptation implemented as a one-way flag, set when an aggregate crosses a
  fixed threshold and never cleared, is not a policy in the sense of
  Definition 6.1: it is a function of a scalar aggregate rather than of a
  belief, it is not a function of the current belief but of the belief's
  historical maximum, and it is not persisted, so it is re-derived from zero at
  every remount.
]

#proof[
  By exhibition against `packages/ui/leetype`: `adaptiveHidden` is a React
  `useState(false)` flipped in the render body when `wpm >= 40` and never
  flipped back; `wpm` is a session aggregate over a single content instance,
  and the state is component-local, so unmounting the component discards it.
  Each of the three clauses follows directly. Note also that the threshold is
  a global constant applied to every learner and every challenge, which by
  Prop. 5.1 is a reference profile of exactly one bit, shipped without version.
]

#proposition("6.2", name: "Uniform sampling is the policy of maximal ignorance")[
  Drawing the next concept uniformly at random from the eligible pool is the
  optimal policy for a system whose belief is uniform, and is strictly
  suboptimal for every non-uniform belief.
]

#proof[
  Under a uniform belief every concept has equal $Y$ and equal $G$, so every
  draw has equal objective value and uniform sampling attains the maximum.
  Under a non-uniform belief the objective is non-constant across concepts, so
  a draw proportional to objective value strictly dominates a uniform draw
  wherever the values differ.
]

#remark("6.2", name: "The generous reading of `choose(&mut thread_rng())`")[
  Proposition 6.2 should be read as exoneration and diagnosis in one. The
  uniform draw in `EndlessMode`, `CompletionMode`, and `VocabularyMode` is not
  a lazy placeholder for a real policy --- it is *precisely correct* given the
  belief those modes hold, which is uniform by construction because they hold
  no belief. The defect is not in the sampler. It is that nothing ever makes
  the belief non-uniform, so the sampler never becomes wrong in a way anyone
  would notice. This is the general shape of the problem this canon addresses:
  every component is locally right, and the thing that would make them
  collectively adaptive is absent rather than broken.
]

#theorem("6.2", name: "Policy--estimator separation")[
  If the estimator's update depends on the pedagogical objective, then any
  change to the objective invalidates all persisted belief.
]

#proof[
  Suppose $U$ is parametrized by $(alpha, beta)$ or by the policy's notion of
  what matters. Then $hat(B)$ is a fold of $U_(alpha,beta)$ over history, and
  changing to $(alpha', beta')$ yields a state that is neither the old fold nor
  the new one, and which cannot be corrected without replaying history --- which
  is unavailable, since the ring is bounded (Def. 5.5). Since the pedagogy is
  the component this project expects to revise most often, and the persisted
  belief is the component it can least afford to lose, the coupling is fatal in
  exactly the wrong direction.
]

#corollary("6.2", name: "The substitution seam")[
  Theorem 6.2 is what makes a future learned policy cheap. Because $pi$ reads
  $hat(B)$ and writes $e$, and because $U$ knows nothing of $pi$, a
  handwritten $pi$ may be replaced by a bandit, a planner, or a learned model
  without migrating a single stored byte. The rejection of end-to-end
  reinforcement learning in P.2 is therefore a rejection of it *as the object*,
  and explicitly not a foreclosure.
]

#definition("6.3", name: "Cohort bucket")[
  A *bucket* is a named region of the belief space with an associated
  reference profile --- "TOPIK I complete", "new to Rust", "types fluently,
  reads Hangul slowly". Buckets are a *quantization for content-authoring
  economy*: they let a small team author and validate a handful of starting
  points instead of a continuum. They are not a modelling primitive, they are
  never the learner's state, and a learner's bucket assignment is a derived,
  revisable label over $hat(B)$, not a field of it.
]

#remark("6.3", name: "The bucketing question, answered precisely")[
  The proposal that a learner be treated as a representative member of a
  population until they demonstrate divergence is adopted in full, and it is
  adopted as Theorem 5.1, not as a bucketing mechanism. Definition 6.3 records
  the residual reason to also keep an explicit bucket vocabulary: authoring
  cost. What must not happen is the bucket becoming the state --- "this learner
  is a level 3" --- because that reintroduces Prop. 2.1's scalar under a new
  name, and because it makes the sparse deviation, which is the entire
  per-learner content of the system, unrepresentable.
]

#definition("6.4", name: "Policy obligations")[
  Any conforming $pi$ must satisfy: *(P1) totality* --- defined for every
  belief, including the empty one; *(P2) determinism given a seed* --- so
  sessions are replayable in tests; *(P3) oracle-freedom* --- computable with
  no network (Thm. 8.1); *(P4) bounded latency* --- computable within one frame
  budget, since it runs between exercises; *(P5) explicability* --- able to
  report, for its chosen exercise, which belief entries drove the choice, so
  that a human reviewer can falsify it.
]

#definition("6.5", name: "Sink and bridge")[
  A *confusion edge* is an ordered pair $(k_1, k_2) in cal(K) times cal(K)$
  recording that construction of $k_2$ predictably stalls where $k_1$ is
  unavailable --- the second relation O1 already requires alongside $prec$
  (Def. 1.2), formalized here for the first time. A *sink* is a triple
  $(k_1, k_2, b)$ where $(k_1, k_2)$ is a confusion edge and $b in "Bridge"$
  is a bounded route that resolves the incidental burden $k_1$ names and
  returns the learner to the *same* obligation at $k_2$ --- never to a
  different one (Prop. 6.3). A bridge is built from machinery this canon
  already has and nothing else: a revised policy-vector valuation
  (Def. 4.2) for the same exercise --- $p_"hint"$ moved earlier,
  $p_"retry"$ loosened --- a short additional sequence of ordinary
  exercises (Def. 4.4) drawn from $k_2$'s neighbourhood under $prec$
  (Def. 1.2), or a bounded composition of the two. A route that needs a
  rendering surface, a UI mode, or a policy-vector dimension that does not
  already exist is not a bridge under this definition; it is a change of
  scope to §4 or §6, to be argued on its own merits. For a subject matter
  with finite declared sink set $Sigma$ (Axiom 1.1 applies to $Sigma$
  exactly as it applies to $cal(K)$), *classification* is the map from an
  attempt to $Sigma union {bot}$ that decides which sink, if any, applies:
  sinks are checked in a fixed declared order and the first confusion edge
  whose condition holds is the match; an attempt matching none is $bot$
  --- "no declared sink matched." This makes classification single-valued
  by construction rather than by assumption: an attempt satisfying more
  than one confusion edge's condition still resolves to exactly one sink,
  the earliest in the declared order, never to a set. A *routing function*
  is then a map $"route" : Sigma union {bot} -> "Bridge"$. This introduces
  no relation beyond the two O1 already names: a sink is what a confusion
  edge is called once it is equipped with a bridge, not a third kind of
  thing.
]

#remark("6.4", name: "A sink is local and falsifiable, never a learner identity")[
  In the register of Remark 2.1: the same learner reaches different sinks on
  different problems, and on different attempts at the same problem, because
  a sink is a property of *this attempt at this obligation* (the exercise
  $e$ of an observation $o$, Def. 3.1), not of the learner's state $S_t$
  (Def. 2.1). "This attempt reached the sink $(k_1, k_2)$" is local and
  falsifiable by the next attempt; "this learner lacks $k_1$" is a claim
  about $mu_t (k_1)$ that Axiom 3.1 already rules a single attempt cannot
  supply. A sink store keyed on the learner rather than on the edge
  reintroduces Proposition 2.1's rejected scalar under a routing name.
]

#proposition("6.3", name: "Bridge losslessness")[
  For a sink $(k_1, k_2, b)$, if $b$ terminates at an obligation other than
  $k_2$, or at $k_2$ under an objective different from the one being probed
  (Def. 4.1's $"obj"$), then $b$ has not resolved the confusion $(k_1, k_2)$
  names --- it has substituted a different exercise for it.
]

#proof[
  By Definition 6.5, $b$ exists to discharge the *incidental* burden the
  confusion edge names while leaving the obligation $k_2$ intact. A route
  terminating elsewhere either abandons $k_2$ --- silently withdrawing the
  exercise the learner was being probed on --- or answers a different
  objective at $k_2$, e.g. a lesson on the syntax of $k_1$ where the
  obligation asked for the invariant of $k_2$. Either way, the evidential
  yield $Y$ (Def. 3.2) collected downstream is about an exercise
  $"route"$ never advertised, which is the same corruption Corollary 3.3
  forbids for an unrecorded shared presentation parameter --- here
  committed by the bridge itself rather than by the channel.
]

#corollary("6.3", name: "Sinks do not become modes")[
  Derivable from Theorem 4.1 together with Definition 6.5's constraint on
  what a bridge may be built from: a bridge is either a revised
  policy-vector valuation or a short additional sequence of ordinary
  exercises over a prerequisite neighbourhood, so it costs exactly the
  implementations Theorem 4.1 and Definition 4.4 already require --- $O(|p|)$
  to interpret a valuation, and nothing further to run one more exercise in
  a session --- independent of $|Sigma|$. A route that needs a component
  the runner does not already have is not a bridge under Definition 6.5,
  so it cannot be the witness against this corollary; admitting one would
  reproduce Corollary 4.1's pile-up with the word "sink" in place of the
  word "mode".
]

#theorem("6.3", name: "Routing totality")[
  If $Sigma$ is finite (Axiom 1.1) and $"route"(bot)$ is defined as a
  bridge requiring no member of $Sigma$ to have matched, then
  $"route" : Sigma union {bot} -> "Bridge"$ is total --- and totality does
  not require $Sigma$ to cover every latent cause of blockage, only that
  $"route"$ have a value on every *observable* state, which $Sigma union
  {bot}$ exhausts by construction, since $bot$ is defined as its
  complement.
]

#proof[
  By Definition 6.5's classification rule, every attempt resolves to
  exactly one element of $Sigma union {bot}$: the earliest-declared sink
  whose condition holds, or $bot$ if none does — never to more than one
  and never to nothing, so $Sigma union {bot}$ is the entire range
  classification can produce, not merely an intended one. $"route"$ is
  defined on every element of $Sigma$ by hypothesis (each sink carries its
  own bridge, Def. 6.5) and on $bot$ by the fallback route's construction,
  which does not depend on which sink, if any, a larger taxonomy would have
  matched. Enlarging or shrinking $Sigma$ therefore changes which bridge a
  given attempt receives but never removes a value from $"route"$'s domain
  --- which is Definition 6.4's (P1) at the routing sub-decision,
  instantiated rather than argued afresh. A compiled graph can discharge
  this structurally, over its finite node and edge set, in place of
  enumerating $Sigma$'s coverage of human causes of blockage.
]

#axiom("6.2", name: "Honest repetition teaches")[
  For a read-aloud rep $e$ (Def. 4.8) whose concepts are $K_e$, take its
  intervention gain (Def. 4.3) to be the mean over $k in K_e$ of the gain on
  $k$, and write $overline(mu)_t (e)$ for the mean of $mu_t (k)$ over the
  same set; for a word rep both reduce to Definition 4.3's. Write
  $G_h (e, S)$ for that gain conditioned on the learner practising $e$
  honestly --- reading aloud in the turn, repeating in the echo, and
  reporting stuck when the item did not click --- and $G_(not h) (e, S)$ for
  the gain conditioned on their not doing so, so that
  $G = pi dot G_h + (1 - pi) dot G_(not h)$, where $pi$ is the probability
  that the learner practises $e$ honestly. There is a fixed $g in (0, 1]$
  such that $G_h (e, S) >= g dot (1 - overline(mu)_t (e))$ for every rep,
  whether or not anything measures it; $G_(not h) >= 0$; and no
  introduction (Cor. 4.6) has negative gain.
]

This is Remark 3.3's weaker claim, that persistence is how learning happens,
stated for one exercise so that it can be falsified (§12). It is an
assumption and not a result: the exercise observes nothing from which it
could be derived. The bound shrinks as the rep's words near mastery, as it
must: $mu$ is bounded by one (Def. 2.1), so no fixed positive gain could
hold for every rep. What it asserts is that honest practice on words not yet
mastered always helps, and helps more the less they are mastered, while
repeating what is already known buys little.

#corollary("6.4", name: "For read-aloud, honest engagement is the lever it aims at")[
  Under Axiom 6.2, the objective of Definition 6.2 for the read-aloud
  exercise has no $beta$ term, and
  $ J >= alpha g dot EE[N_gamma], quad
    N_gamma = sum_(t=0)^(T) gamma^t dot pi_t dot (1 - overline(mu)_t (e_t)) dot "Pr"["continue" | e_(<=t)], $
  where $pi_t$ is the probability that rep $t$ is practised honestly, and
  zero for an introduction. $N_gamma$ is the expected count of honest reps
  the learner goes on to practise, each discounted by when it comes,
  weighted by the chance the learner is still there, and weighted by how
  much of its words remains to learn. $N_gamma$ is not observed either ---
  neither $pi_t$ nor $mu_t$ is --- but it names what the surface's design
  aims at, and the exercise shows no score but a proxy for one of its
  factors (Def. 6.6).
]

#proof[
  With $p_"credited" = "false"$ and the spoken response unobserved
  (Cor. 4.6), no outcome reaches the estimator, so the belief after a rep
  equals the belief before it and $Y = 0$ for every rep (Def. 3.2). The
  $beta$ term therefore vanishes, and what remains is the sum over $t$ of
  $gamma^t dot alpha dot G(e_t, S_t) dot "Pr"["continue" | e_(<=t)]$. For
  a rep, Axiom 6.2 gives
  $G = pi_t dot G_h + (1 - pi_t) dot G_(not h) >= pi_t dot g dot (1 - overline(mu)_t (e_t))$,
  since $G_(not h) >= 0$; an introduction's term is non-negative. Summing
  and taking expectations gives the bound. It is a bound and not an
  identity: $G_h$ varies with the design --- two ladders that keep
  $EE[N_gamma]$ equal may teach differently --- so two such designs may
  differ in $J$, and Definition 6.2 still judges them by it. What the
  corollary settles is narrower. Nothing on this surface measures $G_h$, so
  choices that act on it (the order of the ladder, the glyphs that follow
  the sound) are argued from the canon, as Corollary 4.6 and Remark 4.9
  argue them, and tested only by the falsifiers of §12. $N_gamma$ moves in
  three ways --- whether the learner keeps coming back, whether they
  practise honestly, and whether the words they practise are ones they have
  not yet mastered --- and the surface measures none of them. It can count
  reps that ran, a proxy for the first (Def. 6.6); it can arrange that
  honesty is never rewarded against (Prop. 6.4), without observing it; and
  without O3 it cannot tell which words are mastered. Remark 6.1's
  continuation term is therefore not one term among several here; it is the
  lever this exercise aims at, through a proxy.
]

#definition("6.6", name: "Practice record")[
  The *practice record* of the read-aloud exercise is what the learner is
  shown of their own engagement: for each recent day, how many reps ran to
  the end, how many sets were finished, and how much practice those reps
  amount to, with running totals of the same three counts. Practice is
  credited per counted rep at a nominal duration fixed by the item's length
  and the level's rate, not measured on the clock, so nothing the adaptive
  pause does can move it. It names no item and
  carries no outcome, so it is not an observation, and Proposition 2.1
  already says what it is not: a count, read by no policy, correct as a
  display (Cor. 2.1). It is a proxy for the continuation factor of
  $N_gamma$ (Cor. 6.4): it counts reps that ran, not whether they were
  practised honestly or whether their words were already known. It cannot tell a rep read aloud from one watched in silence, and
  nothing on the surface can; that limit is the learner's side of
  Axiom 6.2, and §12 names it.
]

#proposition("6.4", name: "The record must not pay for dishonesty")[
  A practice record is admissible only if no quantity it shows is higher
  for a less honest way through a given set than for the honest way through
  the same set. In particular:
  (i) a rep counts only if every step of its ladder ran to the end while the
  exercise was on screen, so a skipped rep, a rep abandoned by leaving, and
  a rep interrupted by the page being hidden do not count;
  (ii) a stuck report neither costs nor pays: it lowers no count and ends
  no set early, and a rep reported stuck counts like any other; the returns
  and the introduction it causes run like any rep but add nothing to the
  record, neither reps nor time, so a set shows the same whether or not a
  report was made;
  (iii) no quantity shown is a rate, a pace, or any other function that
  improves as stuck reports are withheld;
  (iv) practice is credited only to counted reps, at the nominal duration
  of Definition 6.6, never as time measured on the clock --- so neither a
  pause nor a pace lengthened by false stuck reports adds to it.
  Where the surface cannot tell two ways through a set apart --- the set
  read aloud, and the same set left running and watched in silence --- the
  record shows the same for both. The proposition permits that and does not
  claim to exclude it: it is Definition 6.6's limit, and §12 names it. The
  comparison is per set, not per minute. In a sitting bounded by the clock
  (Def. 4.4), an honest stuck report spends time on returns that earn
  nothing, so withholding it can fit more sets into the same minutes; the
  record cannot remove that cost without paying for returns, which (ii)
  forbids, and the proposition does not claim to.
]

#proof[
  What the learner is shown acts on continuation (Rem. 9.1), so a shown
  quantity rewards whatever raises it. Suppose one rises when a stuck report
  is withheld. Withholding is then rewarded; a withheld report means the
  item does not return ($p_"repeat" = "on-report"$, Cor. 4.6) and its pause
  keeps shrinking, so the item the learner could not read is the one they
  stop being given time to read. That rep is not honest in Axiom 6.2's
  sense, and the record grows while $N_gamma$ does not. The converse is
  closed by (ii): a report made when the item did click would bring it back,
  and if returns counted, false reports would farm the record; since returns
  add nothing, a report can move nothing shown in either direction. Nor can
  it act later: a false report lengthens that word's pause (Cor. 4.6 (iii)),
  and clocked time would pay for the longer pause on every later rep of the
  word, which is why (iv) credits practice at a nominal duration instead.
  Clauses (i) and (iv) close the same gap for reps skipped, abandoned or
  left behind a hidden page. What remains is the time an honest report
  costs within a clock-bounded sitting, which the per-set comparison does
  not cover; clause (iii) at least keeps it from showing as a score, since
  no rate or pace is displayed that would turn the time into a number the
  learner is rewarded for raising. None of the four can make a set watched in
  silence count for less than one read aloud, because nothing shown depends
  on a difference the surface cannot see; they ensure only that it never
  counts for more. By exhibition: the prototype this amendment was drawn
  from closed each set with the learner's average turn length. The turn
  shortens only on reps run without a stuck report, so that summary
  rewarded withholding the report, and (iii) excludes it.
]

#remark("6.7", name: "Engagement is the lever, not the whole objective")[
  Two phrases filed at v1.9 say more than Corollary 6.4 does: the §10
  TPK-READ row's "an objective that is continuation alone", and the v1.9
  log entry's "a read-aloud exercise whose only objective is engagement".
  Both are to be read as Corollary 6.4 states it, and this remark records
  the reading rather than rewriting either. The objective of Definition 6.2
  keeps its intervention term $alpha dot G$ for this exercise; what
  Corollary 6.4 bounds from below is that term, through $N_gamma$, and what
  the surface aims at is $N_gamma$, through the practice record as a proxy
  for its continuation factor (Def. 6.6). The difference matters to an
  implementer: a ladder that raises continuation while lowering the gain of
  an honest rep is not preferred on engagement alone. Choices that act on
  $G_h$ --- the order of the ladder, the glyphs that follow the sound, the
  variation of Remark 4.9 --- are argued from the canon and tested by the
  falsifiers of §12, and a change that trades them for engagement has to be
  argued the same way.
]

#axiom("6.3", name: "Honest exposure teaches, for the drama")[
  For a route $w$ through a drama unit (Cor. 4.7), let $K_w$ be the concepts
  its lines present and $overline(mu)_t (w)$ the mean of $mu_t (k)$ over
  $K_w$, and take the route's intervention gain (Def. 4.3) to be the mean of
  the gain over $K_w$. Write $G_h (w, S)$ for that gain conditioned on the
  learner following the route honestly --- reading, or hearing and reading,
  each line in the language being learned, and reaching for its gloss only
  when the line will not come otherwise --- and $G_(not h) (w, S)$ for the
  gain conditioned on their not doing so, with $pi$ the probability of
  honest practice, as in Axiom 6.2. There is a fixed $g_D in (0, 1]$ such
  that $G_h (w, S) >= g_D dot (1 - overline(mu)_t (w))$ for every route,
  whether or not anything measures it, and $G_(not h) >= 0$.
]

This is Remark 3.3's weaker claim stated for following a scene, as
Axiom 6.2 states it for reading aloud, and it is likewise an assumption and
not a result: the drama observes nothing from which it could be derived. It
is what makes "literacy emerges from continued time with the drama" a claim
this canon holds rather than a slogan, and it conditions the gain on honest
practice. A learner who reaches the gloss of every line is following the
drama in their own language, and the axiom promises nothing for that route.
Remark 6.7's reading carries over unchanged: a change that makes the drama
more pleasant by making it less Korean (glosses up front, narration in
English) raises continuation at the cost of $pi$, and is not preferred on
engagement alone.

// ═══════════════════════════════════════════════════════════════════════════
= The Persistence Budget
// ═══════════════════════════════════════════════════════════════════════════

This section states the exogenous constraint that most sharply distinguishes
this project from the systems the literature describes, and derives its
consequences. The constraint is not a temporary embarrassment to be lifted
when funding arrives; it is treated as permanent, because every result below
is *better* under it --- smaller state, no migration fleet, no privacy
surface, no availability dependency --- and because a design that survives it
also survives its relaxation.

#axiom("7.1", name: "The deployment envelope")[
  The application is a static client. There is (i) no server the project
  controls, (ii) no background execution while the application is closed,
  (iii) no cross-device synchronization, (iv) client-local storage only, which
  is *evictable without notice* by the user agent or the user, and (v) a
  storage quota of a few megabytes shared with everything else the origin
  stores.
]

#definition("7.1", name: "Storage budget")[
  The persisted footprint is $ |delta| dot s_"entry" + |W| dot s_"obs" + s_"meta" $
  --- deviations, evidence ring, and metadata (schema version, profile
  version, identity). Nothing else is persisted. In particular the belief
  itself is not persisted: it is *derived* at load from $rho_v plus.circle delta$ under
  $Lambda$ (Def. 5.3).
]

#theorem("7.1", name: "Bounded state")[
  A conforming system's persisted footprint is $O(|cal(K)|)$ in the worst case
  and $O(|"dom"(delta)|)$ in practice, and in particular is independent of the
  number of interactions.
]

#proof[
  $delta$ is a partial map on the finite set $cal(K)$ (Axiom 1.1), so
  $|"dom"(delta)| <= |cal(K)|$ regardless of how many observations produced it,
  because the fold $U$ writes in place. $W$ is fixed-capacity by Def. 5.5.
  $s_"meta"$ is constant. No term counts interactions.
]

#proposition("7.1", name: "Append-only interaction logs are inadmissible")[
  Persisting a growing record of interactions violates Theorem 7.1, and under
  Axiom 7.1(v) it fails in the worst available way: silently, late, and to the
  most engaged learners first.
]

#proof[
  `packages/ui/leetype` persists
  `PlayerProgress { xp, level, solves: Array<SolveRecord> }` under a single
  key, appending one `SolveRecord` per completed challenge with no bound
  (`solves: [...progress.solves, fullSolve]`), and writes it whole on each
  update. Footprint grows linearly in interactions, so the quota is reached
  after some number of solves --- reached first, by construction, by the
  learners who used the application most. At that point `setItem` throws and
  the handler swallows it, so writes stop succeeding while reads continue
  returning the last good value: the application behaves normally and silently
  stops learning. Note this is not an argument against the *swallow* (see
  Prop. 7.2) but against the unbounded growth that makes the swallow load-bearing.
]

#theorem("7.2", name: "Eviction tolerance")[
  Under Axiom 7.1(iv) every persisted artifact must be reconstructible-with-degradation
  from shipped content alone. Formally: the system's behaviour with
  $delta = emptyset, W = emptyset$ must be *correct but less adapted*, never
  incorrect and never blocked.
]

#proof[
  Eviction is not an error condition the system may detect and refuse; it is a
  legitimate action of the user agent, indistinguishable at read time from a
  first visit. A system with a mandatory persisted artifact would therefore be
  unable to distinguish "returning learner whose storage was cleared" from
  "new learner", and any behaviour conditioned on that distinction is
  unimplementable. Hence no behaviour may be so conditioned, which is the
  claim. Theorem 5.1 already supplies the mechanism: $rho_v$ is shipped, so
  the empty-$delta$ system is exactly the cold-start system of Prop. 5.1,
  which is fully functional.
]

#proposition("7.2", name: "Silent write failure is admissible, and only because of Thm. 7.2")[
  Swallowing a storage write error without surfacing it to the learner is
  correct behaviour under this canon, and would be incorrect under any design
  that did not satisfy Theorem 7.2.
]

#proof[
  Under Thm. 7.2 a failed write degrades adaptation and nothing else; the
  learner's session proceeds identically, and surfacing the failure would
  present an actionable-looking error for which the learner has no useful
  action. Under a design where belief is required for correctness, the same
  swallow would silently corrupt the session. Both
  `packages/ui/leetype/src/lib/leetype/player-store` and
  `packages/ui/interview/src/lib/interview/session-storage` swallow, and both
  comment that they do so deliberately. They are right, and Theorem 7.2 is the
  reason --- a reason neither of them states, and which is not true of
  `leetype` for as long as Prop. 7.1's unbounded growth stands.
]

#theorem("7.3", name: "Schema migration is mandatory and forward-only")[
  Persisted state must carry a schema version, and every shipped release must
  contain a total migration from every schema version it may encounter to the
  current one, where "total" includes the option of *principled discard* ---
  dropping fields whose meaning changed, with $hat(sigma)$ widened to record
  that the belief is now less supported.
]

#proof[
  Content and code ship together and update atomically; state does not update
  with them and may be arbitrarily old, since a learner may return after
  months (Axiom 7.1(ii): nothing ran in between). Therefore the set of schema
  versions encountered at load is unbounded above by the previous release.
  Parsing failure must not be fatal, by Thm. 7.2. Migration is therefore the
  only mechanism, and discard-with-widened-uncertainty is available as the
  terminal case, which is why it is always total.
]

#remark("7.1", name: "Three keys, three schemas, no versions")[
  The repository currently persists learner-adjacent state under
  `"leetyping_progress"` and `"some-ui:mock-interview:session"`, with
  disjoint, unversioned shapes and no shared vocabulary; `honeycomb` persists
  nothing at all, so its entire learner state is destroyed at unmount. The
  interview store validates on read with a schema and returns `null` on
  mismatch --- which is Theorem 7.3's discard case, implemented, though without
  a version field it can only discard, never migrate. Under this canon there is
  one key, one versioned envelope, and one $delta$ spanning all surfaces; the
  incomparability symptom of P.0 is a direct consequence of there being three.
]

#definition("7.2", name: "Portability obligation")[
  Because Axiom 7.1(iii) forbids synchronization, a conforming system must
  provide *export* and *import* of the persisted envelope as a single
  self-describing document. The human is the transport.
]

#remark("7.2", name: "The tutor skills are already doing this, by hand")[
  Definition 7.2 is not speculative future work; it is the formalization of a
  workaround already in use. The `lc-tutor` skill instructs the model to
  "recall last session's state (if provided by candidate or memory)" and, when
  it is not, to ask the candidate to paste a prior session summary. That is
  export/import performed by a human with no schema. The `korean-jit-reader`
  skill takes the other branch and re-runs a five-question diagnostic at every
  session open, mapping the score through a fixed table to a TOPIK level ---
  i.e. it reconstructs a one-scalar belief from scratch each time and discards
  it at session end, which is P.0's amnesia symptom and Prop. 2.1's scalar
  symptom simultaneously. Both skills are *correct given no shared artifact to
  read*. Definition 7.2 supplies the artifact, and §8 fixes what the skills may
  then do with it.
]

#remark("7.3", name: "What may leave the device")[
  Axiom 7.1 (i) is amended in one respect, and the rest of Axiom 7.1 is
  retained. Content (Axiom 1.2) may be *served* rather than bundled --- the
  handheld Topik surface reads its units from the project's file host since
  CNT1 --- because content is the same for every learner and says nothing
  about any of them. Everything a learner writes stays on the device: belief,
  the evidence ring, the resume point, evaluation reports and their $f$
  (Rem. 3.4). None of it is sent, and nothing on the server may be keyed by
  who a learner is. The one admissible exception is a learner's *own* content
  (Def. 8.3), and only in this shape: (a) the learner asks for it, per unit;
  (b) it is stored against an identity the learner claims, not a profile the
  server builds; (c) it is capped per claimed identity, so it is a shelf and
  not a library --- the server is not a catalogue of every unit anyone has
  generated; (d) it holds content only, never a report, an observation or a
  belief record; (e) losing it costs the learner a regeneration and nothing
  else, so Theorem 7.2 holds with the server in the same role as local
  storage. Nothing on the server may record which units a learner was given
  or how they did on them: those are observations (Def. 3.1), and a governed
  surface does not send them. A learner's own unit is never announced to
  anyone else, and it does not enter a catalogue other learners read. A
  counter that names no unit and no outcome --- how far a subject's reminders
  have caught up with newly served content, say --- records neither, and this
  remark does not reach it. Remark 7.6 adds what a learner's account may hold.
]

#remark("7.4", name: "Learner records are brief")[
  What Remark 7.3 keeps on the device is kept briefly. Evaluation reports are
  capped at ten, the most recent, and expire after thirty days. A report's
  free text is deleted once a prompt has carried it to the learner's model:
  it said what it had to say once. A unit the learner pasted is held for the
  session (the browser tab) and not kept past it. Their conversation with
  their own model already holds that unit, and replaying it means pasting it
  again. Three facts argue against keeping more:
  (a) client storage is synchronous, and a store of whole units validated on
  every read costs a phone its frames;
  (b) its quota is shared with everything else the origin stores
  (Axiom 7.1 (v));
  (c) a user agent may evict it without notice after days of disuse
  (Axiom 7.1 (iv)), so a device-kept shelf of units fails exactly the
  learner who drifts away and comes back.
  Theorem 7.2 is what makes brevity safe: losing any of these degrades
  adaptation and nothing else.
]

#remark("7.5", name: "Records outside the envelope, bounded")[
  Definition 7.1 says the persisted footprint is the belief envelope's and
  that nothing else is persisted. It is amended in one respect: that clause
  governs the envelope (O3). Records the canon admits outside it are
  persisted too --- the resume point (Cor. 4.4 (iii)), evaluation reports
  (Rem. 7.4), and now the practice record (Def. 6.6) and the per-word pace
  of Corollary 4.6 (iii) --- and the storage budget is the envelope's
  footprint plus theirs. Each must satisfy Theorem 7.1's condition on its
  own: bounded independently of how many interactions produced it. The
  practice record keeps one entry per day for a fixed number of recent days
  (sixty), three counts each, and three running totals; the pace is bounded
  by the size of the vocabulary shipped. Neither is an interaction log
  (Prop. 7.1). Both stay on the device (Rem. 7.3). Losing either costs the
  learner their history or their pace and nothing else (Thm. 7.2), so a
  write that fails is swallowed (Prop. 7.2). The portability obligation
  (Def. 7.2) extends to the practice record, which is the learner's own
  history; the pace is cheaper to relearn than to carry, and need not
  travel.

  The read-aloud drill's *sentence tally* is admitted on the same terms. It
  holds one row per sentence the device has been given --- a line's id with
  its Korean, so a line written again is another sentence --- and in each row
  when the sentence was first and last shown, how many times it was shown, and
  how many times a rep of it ran to the end. It is bounded by the distinct
  sentences the device has been given, a row of about a hundred bytes each, not
  by how long the learner has read, and a showing opens a row only the first
  time a sentence is shown. It is not an interaction log
  (Prop. 7.1): nothing in it is ordered or timed beyond those two dates. A
  sentence is shown as Remark 4.9 says and read to the end as Definition 6.6
  counts a rep; a return, an introduction and a stuck report add nothing
  (Prop. 6.4 (ii), (iii)), so a report changes no row by itself and the same
  reps leave the same rows with or without it. It names nothing the learner
  was not already shown, stays on the device and is never sent (Rem. 7.3), and
  is not part of the export of Definition 7.2. The screen reads it to mark a
  sentence new or seen before and to show the row on request: facts about what
  was shown, never a belief about the learner. Nothing trims it, and the
  learner may clear it on purpose, which costs the marks and nothing else
  (Thm. 7.2); a write that fails is swallowed (Prop. 7.2). A word's mark reads
  the pace above and keeps nothing more.
]

#remark("7.6", name: "What an account may hold")[
  Axiom 7.1 (i)--(iii) and Remark 7.3 describe a client with no server of its
  own. The application also runs against the project's file host, which can
  hold an *account* the learner chooses, and this remark amends them for that
  learner and no other. Learning on the device stays the default and stays
  complete: for every build with no account, and for every learner who has not
  chosen one, nothing a learner writes leaves the device, as Remark 7.3 says.

  A learner who keeps an account may have the file host hold, against the
  account's random identifier (an identity the learner claims, Remark 7.3 (b)),
  three things and no others:
  (a) their *sessions*: a plan the learner composed (its name, the activities
  and layout they chose) with its status and the times it was started and
  finished. A session is a schedule, not an observation (Def. 3.1): it names
  no unit the learner was given within an activity and records nothing of how
  they did on one;
  (b) their *shelf*, exactly as Remark 7.3 admits it; and
  (c) only if the learner turns on *reporting*, which is its own act, off by
  default, made per device, and forgotten at every sign-in, sign-out and move
  back to the device, so that it never carries from one account to the next:
  the session-grain signals that let the server remind them with the browser
  closed (a session was prepared, started, completed with the fraction
  reached, or abandoned after an elapsed time), which session is open, and the
  push address of the browser to remind.

  Nothing in (a)--(c) is a belief, an evidence ring, a resume point, an
  evaluation report or its $f$, a practice record, a pace, or an observation of
  a unit (Defs. 3.1, 3.3; Rems. 7.4, 7.5). Those stay on the device
  (Remark 7.3). Moving the sessions a device already holds into an account is
  the learner's explicit act, taken per account and confirmed after being told
  what would be sent, never a side effect of signing in; the device keeps what
  it had. Losing the account, or only its session, costs the learner what the
  account held and nothing else (Thm. 7.2): the device carries on from its own
  sessions, and nothing is wiped, uploaded or merged by the loss.

  This is about what the application sends, and what the server may be asked
  to hold. It does not say what the server does with it beyond reminding, and
  it does not reach what a network or a proxy observes of the request that
  carries it: those are stated, with what enforces them, in the file host's
  `docs/identity.md` ("What is still exposed"), and for the browser's side in
  `docs/learner-data-authority.md`. Axiom 7.1 (iii) is amended to the extent
  that the sessions in (a) are available on another device the learner signs
  in on; the export document of Def. 7.2 remains the way to carry the rest.
]

#remark("7.7", name: "The owner's deployment")[
  Remarks 7.3 and 7.6 bound what the application sends for learners the
  project does not know. One deployment is not that: the application as its
  owner runs it, the only person who signs in, on their own devices and
  against a file host on their own home network that they administer
  (*home*). For that deployment, and no other, Axiom 7.1 (i), (iii) and (iv)
  and Remarks 7.3 and 7.6 are amended. Home is not a third party. It is the
  owner's own storage, in the same role as the device, and anything a learner
  writes may be kept there: the deviations, the evidence ring, reports, the
  practice record, the pace, the sentence tally, reflections and recordings.
  Home is the record's store and the source of truth, and the device shows it.
  The device keeps what home has not yet confirmed, and what the owner keeps
  for use away from home. Sending to home is the default and asks nothing of
  the owner. Theorem 7.2 holds with home in the role of local storage, and the
  record then outlives the device. Proposition 7.2 covers the device's own
  writes only: nothing written for home is let go until home confirms it.

  The boundary is the edge of the owner's devices and home. Beyond it are a
  document service, the mailbox the routines read and the model that reads
  it, and only what a routine needs crosses, by the carrier that keeps the
  least for the shortest time. Nothing on the device is let go because
  something beyond the boundary says it holds a copy. Axiom 7.1 (ii) is
  unchanged, and Remarks 7.3 and 7.6 keep their full force for the Pages
  build and for every learner who is not the owner.
]

// ═══════════════════════════════════════════════════════════════════════════
= The Semantic Boundary
// ═══════════════════════════════════════════════════════════════════════════

This section answers the standing question --- whether a language model is
required, and if so where --- by locating the boundary rather than by
estimating a cost.

#definition("8.1", name: "Information classes")[
  Every decision in the system falls into exactly one class:
  #v(0.3em)
  #table(
    columns: (2.9cm, 1fr, 2.2cm),
    stroke: 0.4pt,
    inset: 5pt,
    [*Class*], [*Character*], [*Oracle needed*],
    [I. Structured],
    [Inputs and outputs are typed data; the decision is a computation. Belief update, decay, scheduling, ordering, item selection.],
    [No],
    [II. Latent],
    [The quantity is hidden but the model is specified; the decision is inference. Mastery estimation, confusion attribution, abandonment hazard.],
    [No],
    [III. Unstructured input],
    [The evidence arrives as natural language and must be mapped into a fixed schema. Self-reports, free-text answers, explanations.],
    [Often],
    [IV. Open-world output],
    [The output space is combinatorial and has no enumerable optimum. Generating new exercises, prose, worked explanations.],
    [Usually],
  )
]

#axiom("8.1", name: "The oracle's properties")[
  Any language model available to this system is remote or local-but-large,
  non-deterministic, unversioned from the application's point of view,
  rate-limited, and may be absent entirely. Its latency is orders of magnitude
  above a frame budget.
]

#theorem("8.1", name: "Oracle-free scheduling")[
  No belief update and no policy decision may depend on the availability of an
  oracle.
]

#proof[
  Suppose $pi$ requires an oracle call. By Axiom 8.1 the call may fail or be
  slow; by Def. 6.4(P4) the policy runs between exercises, so its latency is
  in the learner's critical path; by Axiom 6.1 and Definition 6.2 the
  continuation probability depends on the experience delivered, so latency and
  unavailability enter the *objective* directly rather than as an
  infrastructural concern. A policy that stalls therefore reduces $J$ by
  reducing survival, and a policy that fails leaves the system with no next
  exercise at all, violating (P1) totality. By Def. 8.1 both scheduling and
  belief update are class I--II, so no oracle is needed to satisfy them; the
  dependency would be gratuitous as well as harmful.
]

#definition("8.2", name: "Authoring time versus runtime")[
  *Authoring time* is any moment before the artifact ships: a build step, a
  content-generation script, a reviewed pull request. Its outputs are content
  under Axiom 1.2 --- versioned, inspectable, diffable, testable. *Runtime* is
  any moment during a learner's session.
]

#proposition("8.1", name: "Class IV belongs at authoring time")[
  Exercise generation, prose composition, worked explanations, distractor
  construction, and reference-profile drafting are class IV, and all of them
  may be performed by an oracle at authoring time, where Axiom 8.1's
  properties are harmless: latency is irrelevant, non-determinism is resolved
  by review, and the output is versioned by the same mechanism as the rest of
  the content.
]

#remark("8.1")[
  Proposition 8.1 is the load-bearing economic claim of this section. It says
  the *most valuable* thing an oracle does for this project --- authoring
  content that would otherwise take a human months --- is precisely the thing
  that needs no runtime dependency, no key, no quota, and no availability
  guarantee. The content pipeline is: source material $->$ oracle $->$ JSON
  artifacts $->$ review $->$ repository $->$ static client.
]

#proposition("8.2", name: "Class III is admissible at runtime, as a sensor")[
  An oracle may convert unstructured learner input into schema-bounded
  evidence at runtime, subject to four conditions: (i) its output is an
  *observation* (Def. 3.1) carrying a confidence, never a belief write;
  (ii) the schema is closed and validated, and validation failure discards the
  observation rather than propagating it; (iii) the interaction is
  off-critical-path --- between sessions or on explicit request, never between
  exercises; (iv) the feature degrades to absent, not to broken.
]

#remark("8.2", name: "Why a small local model suffices here")[
  Condition (ii) reduces the class III task to constrained extraction against a
  closed schema --- "the learner said they confuse the doubled consonants when
  rushing" becomes a bounded record naming concepts already in $cal(K)$ and a
  trigger already in the policy vector. That is a mapping task, not a reasoning
  task, and it does not require frontier capability. Under condition (iv) the
  choice of model is a quality dial with no architectural consequence, which is
  the precise sense in which this project does not depend on any particular
  provider.
]

#proposition("8.3", name: "Deterministic graders strictly dominate where they exist")[
  For grading, an oracle is admissible only where no deterministic grader
  exists, and its verdict enters as one bounded-weight observation rather than
  as ground truth.
]

#proof[
  A deterministic grader --- exact match, canonicalized comparison, a
  compiler, a unit test, an edit distance --- is class I: it is free, instant,
  replayable, testable, and has no failure mode the estimator must model. An
  oracle verdict is a noisy channel whose error rate is unknown and
  uncalibrated, so under Def. 5.1 it must be folded with a likelihood
  reflecting that noise, i.e. with bounded weight. Where both are available the
  deterministic one dominates on every axis. Where only the oracle is
  available --- an open-ended explanation, a free translation --- it is the
  only channel, and the bounded weight is what keeps a single hallucinated
  verdict from moving a belief further than a single observation should.
]

#theorem("8.2", name: "Degradation containment")[
  Removing the oracle entirely changes the *richness of evidence* and the
  *supply of content*. It does not change the belief schema, the estimator, the
  policy's type, the renderer, or any persisted artifact.
]

#proof[
  By Thm. 8.1 no class I--II component calls an oracle, so their code paths are
  unchanged. By Prop. 8.1 class IV output is content, already shipped, so its
  absence affects only future releases. By Prop. 8.2 class III produces
  observations, and the absence of a source of observations is already a
  modelled condition (Prop. 3.2, Thm. 5.3). Hence the offline system is a
  strict subset of the online one, with identical types.
]

#corollary("8.1", name: "The standing question, answered")[
  The system does not need a language model to be adaptive; adaptivity is
  class I--II throughout. It needs one to be *stocked* (class IV) and it
  benefits from one to be *conversational* (class III). Both are separable,
  and the first is separable in time rather than in space, which is why the
  cost of the project's constraint is a slower content pipeline rather than a
  weaker product.
]

#definition("8.3", name: "Learner-side authoring")[
  *Learner-side authoring* is class IV generation performed by a model the
  learner chooses and runs, at a moment the learner chooses, between units.
  The application supplies the *grammar* --- the prompt, the content schema,
  the probe invariants of Remark 4.8, and a digest of the learner's most
  recent evaluation reports --- and the learner carries it to their model and
  the reply back, as Definition 7.2's human transport. The application then
  checks the reply deterministically: it parses it against the schema and
  runs the same audit that gates reviewed content. What passes is content
  under Axiom 1.2 in every respect but two: it is not shipped, and it has no
  reference profile (Def. 5.2).
]

#proposition("8.4", name: "Learner-side authoring is authoring time")[
  Learner-side authoring satisfies Theorem 8.1 and Theorem 8.2 unchanged, and
  the review Proposition 8.1 relies on is replaced by a deterministic check
  and the learner's dispute.
]

#proof[
  The application never calls a model: the prompt leaves and the reply
  returns through the learner, so no class I--II code path acquires an oracle
  dependency, and Theorem 8.1 holds. The generation happens between units,
  so Axiom 8.1's latency is in no one's critical path. With no model at
  all, the learner has the served content and nothing is broken, which is
  Theorem 8.2. Proposition 8.1 needs review to resolve non-determinism. The
  schema and the audit are class I graders, which Proposition 8.3 prefers
  wherever they exist. They decide everything about a unit except the
  validity of its authored candidates, which is semantic. That judgement is
  left to the learner's dispute (Rem. 3.4), which feeds the next generation
  and not belief. No belief is at risk in the meantime: with no reference
  profile the unit's observations cannot enter Definition 5.1, and the
  handheld valuation credits nothing anyway ($p_"credited" = "false"$,
  Cor. 4.4).
]

#corollary("8.2", name: "The handheld generation loop")[
  The handheld Topik valuation (Cor. 4.5) gains a way to write a unit. The
  learner picks a TOPIK level and, optionally, a scene, and copies a prompt
  carrying the grammar and a digest of their last five evaluation reports ---
  the delta, not the path. They paste their model's reply back. The audit
  names each problem, and its findings are offered as a message for the
  learner's model, so the loop that repairs a unit runs between the learner
  and their model and not through the application. A unit that parses may be
  kept on the device, in a store with a fixed capacity (Thm. 7.1), and
  replayed at will: going through the same unit again is expected, because
  persistence is the claim (Rem. 3.3). An item that has been answered can be
  disputed (Rem. 3.4), and the dispute rides the next prompt.
]

#corollary("8.3", name: "The weekly batch, and the loop as an option")[
  The handheld surface's default content is a small batch of units the
  operator generates at authoring time and reviews before serving, which is
  Proposition 8.1 exactly. The batch is rotated weekly, the same for every
  learner, and served as content under Remark 7.3. The learner reaches the
  next unit by the selection of Remark 3.5, with no setup, no wait and no
  model of their own. The generation loop of Corollary 8.2 remains as the
  learner's option, amended by Remark 7.4 in what it keeps. It runs through
  the learner's clipboard only: the application holds no model credential,
  so Proposition 8.4's "the application never calls a model" is a decision
  and not merely the present state.
]

#remark("8.3", name: "The share sheet, and a file picked back")[
  Corollary 8.3's "through the learner's clipboard only" is amended on the
  handheld surface inside its Android app: the prompt may also leave as one
  file the application writes to its own cache and hands to the platform's
  share sheet, and a unit may come back as a file the learner picks through
  the platform's file picker. Both are the learner's own act, per use, like a
  copy and a paste. The application chooses no destination, learns nothing
  of where the file went, holds no credential for it, and calls no model, so
  Proposition 8.4 and Remark 7.3 are unchanged. The file holds exactly what a
  copy would (the prompt, with Remark 4.14's record), plus a note telling
  whatever reads it what to write and under which name, so that a learner's
  own agent watching their storage can answer it unattended; that agent is
  learner-side authoring (Def. 8.3), and what it writes is read back through
  the same audits as a paste (Rem. 4.7). A file the learner sent is a prompt
  handed off, so Remark 7.4's deletion of carried free text applies to it; a
  share the learner backed out of is not. The file itself stays in the
  application's cache until the next share replaces it, since the receiving
  app may still be reading it when the sheet closes.
]

#proposition("8.5", name: "Home's hearing is a sensor inside the turn")[
  Home's transcription of a take is class III (Def. 8.1): it maps speech
  into text, by a speech model with Axiom 8.1's properties --- slow against
  a frame, non-deterministic, and possibly absent. It is admitted at runtime
  on the terms of Proposition 8.2, with condition (iii) amended for the
  spoken turn (Def. 4.10): its words may come back while the turn is open,
  because nothing waits on them. Each condition, for the turn:
  (i) the words heard are an observation of the take, held as text beside
  it, whose confidence is the learner's confirmation (Cor. 4.9 (i)); they
  are never a belief write;
  (ii) the schema is closed --- the words as text, or nothing yet --- and an
  answer from home that does not read so is discarded, leaving the take
  unheard, never shown;
  (iii) the hearing is asked for once the take is kept, and no step of the
  turn waits on it (Cor. 4.9 (iii)): the next prime is drawn as it would be
  without the words, so no policy decision reads them (Thm. 8.1). A reply
  that answers what was said would read them, and is the later amendment
  Definition 4.10 names;
  (iv) without home, or with its hearing off, a take is kept unheard, and
  the turn is as Corollary 4.9 (iii) says.
  The prime may go with the take as the hearing's context. It is content,
  the same for every learner (Rem. 7.3), and it biases what is heard toward
  itself, which is what the confirmation is there to catch (§12). Home is
  the owner's own storage (Rem. 7.7), so neither the take nor its prime
  leaves the boundary to be heard.
]

// ═══════════════════════════════════════════════════════════════════════════
= The Renderer
// ═══════════════════════════════════════════════════════════════════════════

#definition("9.1", name: "Renderer")[
  A *renderer* is a function from exercise state to presentation, together
  with a mapping from raw user input to outcome candidates. It holds no
  pedagogical state, makes no selection decisions, and is replaceable without
  reference to anything in §§1--8 except the exercise type of Definition 4.1.
]

#theorem("9.1", name: "Renderer independence")[
  Under Definitions 4.1, 4.2, and 9.1, a change of renderer --- hex grid to
  list, keyboard to selection, screen to audio --- requires no change to
  $cal(K)$, $rho$, $delta$, $U$, or $pi$.
]

#proof[
  Each of those objects is defined over concepts, observations, and exercises;
  none mentions presentation. The renderer consumes an exercise and produces
  observations of the type Definition 3.1 fixes. Substituting a renderer
  therefore substitutes one producer of that type for another, leaving all
  consumers well-typed.
]

#definition("9.2", name: "Nuisance parameters")[
  The *nuisance parameters* $nu$ of a renderer are the components of a
  response that depend on the presentation rather than on the learner's
  competence: input-device latency, layout scan time, keystroke count per
  answer token, audio playback duration, and the learner's familiarity with
  the interface itself.
]

#proposition("9.1", name: "Raw latency is not a belief field")[
  Response latency may not be stored in the belief without correction for
  $nu$, because $nu$ varies across renderers by more than the competence
  differences the estimator exists to detect.
]

#proof[
  Compare two surfaces in this repository. In `honeycomb`, a response is one
  or a few keystrokes located on a hex grid, and the measured interval
  includes visual search over the grid. In `leetype`, a response is a
  continuous stream of hundreds of keystrokes against visible code, and the
  reported quantity is words-per-minute over a whole chunk. A latency in the
  first is not commensurable with a rate in the second, and neither is
  commensurable with the same learner's latency on the same concept in a
  quiz-selection UI. If both wrote to a shared field, the belief would move on
  interface changes and on nothing else. The correction is renderer-supplied
  calibration: each renderer reports latency relative to its own baseline for
  a trivial item, and the estimator consumes only the standardized residual.
]

#proposition("9.2", name: "The renderer may not own pedagogical state")[
  Any pedagogical decision held in renderer-local state is (i) lost at
  unmount, (ii) invisible to the estimator, and (iii) unavailable to any other
  renderer.
]

#proof[
  Immediate for component-local state under any component lifecycle;
  exhibited concretely by `adaptiveHidden` (Prop. 6.1) and by the entire
  learner state of `honeycomb`, which lives inside a WASM instance constructed
  on mount and dropped on unmount, so that `CompletionMode.completed` --- the
  only mastery-shaped object in the Hangul surface --- has a lifetime strictly
  shorter than one visit.
]

#remark("9.1", name: "What the renderer is for")[
  Nothing in this section diminishes the renderer's importance; the hex grid,
  the code display, and the recording UI are what make the exercises worth
  doing, and by Axiom 6.1 that is a term in the objective, not a decoration.
  The claim is narrower: the renderer's contribution to $J$ runs entirely
  through the continuation probability, and it must not run through the belief.
]

#definition("9.3", name: "Capability set")[
  A renderer's *capability set* $C_r$ is the subset of the valuations of
  Definition 4.2 it can realise faithfully: the values of $p_"response"$ its
  input surface supports without the response channel dominating the outcome,
  the values of $p_"modality"$ it can present, and an upper bound on the
  session budget of Definition 4.4. $C_r$ is declared by the renderer, fixed
  for the lifetime of a mount, and contains no belief and no history.
]

#proposition("9.3", name: "Capability restricts the policy's codomain, not its domain")[
  Under a renderer with capability set $C$, the policy is
  $pi_C : hat(B) -> e$ with $p(e) in C$. Definition 6.1 and Theorem 9.1 are
  both preserved.
]

#proof[
  $pi_C$ reads $hat(B)$ and nothing else; $C$ indexes a family of policies in
  the same way $alpha$ and $beta$ do (Def. 6.2), and is not an input read at
  decision time, so Definition 6.1 holds. A change of renderer changes which
  member of the family is used and no definition of $cal(K)$, $rho$,
  $delta$, $U$, or of the family itself, so Theorem 9.1 holds. What does
  change is the *valuation* delivered, which is data (Thm. 4.1) and is
  recorded on every observation (Def. 3.1) --- so an estimator reading those
  observations can tell a handheld outcome from a desktop one, which is
  precisely what Proposition 9.1 requires it to be able to do.
]

#proposition("9.4", name: "A reflow is a valuation change")[
  A layout change that alters which material is co-visible with an exercise,
  or which input device realises its response, changes that exercise's
  $p_"hint"$ or $p_"response"$ --- whether or not any pedagogical code
  changed.
]

#proof[
  By exhibition in `packages/ui/topik` as of this amendment. At or above the
  `md` breakpoint `KoreanStudySession` lays the transcript beside the quiz:
  the conversation a question is about stays on screen while it is answered,
  i.e. $p_"hint" = "on-demand"$. Below `md` the same components stack, the
  transcript scrolls out of view above the quiz, and the identical question is
  answered with $p_"hint" = "none"$. Likewise a free-text item answered on a
  hardware keyboard and the same item answered through a touch keyboard's
  Hangul IME share $p_"response" = "free text"$ nominally and differ in $nu$
  (Def. 9.2) by more than the competence differences in question. In both
  cases the score's meaning depends on the viewport width, and nothing
  recorded that it does.
]

#corollary("9.1", name: "Squeezing is the wrong operation")[
  Fitting a surface to a smaller capability set by reflowing its components
  yields an *undeclared* valuation. The admissible operation is to choose a
  declared valuation inside $C$ (Prop. 9.3) and render that. A small screen
  therefore gets a different exercise *by declaration* and a renderer built to
  present it --- and Theorem 9.1 is what makes the second renderer cheap: it
  shares every object of §§1--8 with the first.
]

#remark("9.2", name: "The feeling anchor is a rendition kind")[
  The drama unit's renderer wraps each scene in one *feeling*, drawn from a
  closed vocabulary: a caption, a symbol, colour, edge and motion, and, when
  the learner turns sound on, a tone and a voiced cry, the same kit wherever
  the feeling recurs. By Proposition 9.4's argument this is a rendition kind,
  and a valuation change. A scene's feeling is on screen while that scene's
  own choice is open, so it is co-visible with the item, and it changes that
  choice's $p_"hint"$ and nothing else. It names the scene's mood, the same
  for every candidate, which the scene's own lines already carry, so it can
  stand in for reading the scene but cannot single out a candidate. That is
  acceptable for the reason Corollary 4.5 (i)'s highlighting is: it renders
  what the item is about, not whether a candidate holds. Two constraints keep
  it there. The feeling is never shown on a choice or on the chosen
  candidate, and a child scene's feeling first shows after the choice that
  opens it is answered, so it adds nothing about that choice that the child
  scene itself does not show. Each further rendition kind (option art, a
  portrait, a face on video) lands with its own line here saying what it
  reveals and why that is acceptable.
]

#remark("9.3", name: "The cast figure and the voice's part are rendition kinds")[
  The drama unit's renderer draws each character as a *cast figure*, one of a
  closed set of drawings made at build time, beside their name on every line
  they speak. The figure talks while that line is heard, and otherwise only
  blinks, on its own beat, the same whatever the line. It also reads each
  character's lines in a woman's or a man's *part*, as the cast gives their
  gender: a voice of that gender where the platform can name one, else the
  learner's chosen voice at a pitch for the part. Each is a rendition kind,
  and a valuation change (Proposition 9.4). What both reveal is who is
  speaking. The speaker's name, beside every line at every rung, already
  reveals that, so neither changes a choice's $p_"hint"$ by more than the
  name does. Neither can single out a candidate. A figure and its part are
  fixed per character for the whole unit: the same drawing and expression
  whatever the scene's feeling, the line or the choice. The chosen
  candidate, whichever it is, is shown with the point of view's figure, and
  that figure never moves, since a chosen line is not voiced. That is
  acceptable for the reason Remark 9.2's anchor is: it renders what the
  scene is (who is in it), not whether a candidate holds. A figure whose
  expression changed with the line, or a part chosen per line rather than
  per character, would be a further rendition kind, and needs its own line
  here.
]

// ═══════════════════════════════════════════════════════════════════════════
= Grounding Against the Present Source
// ═══════════════════════════════════════════════════════════════════════════

Every claim in this section is checked against source at the version this
canon is filed. The purpose is not to enumerate defects but to demonstrate
that the theory is *contentful*: it predicts, in advance, where each surface
will fail, and it predicts non-obviously that three shipped behaviours which
look like arbitrary choices are in fact required.

#heading(level: 2)[What the theory retrospectively vindicates]

#table(
  columns: (4.4cm, 1fr),
  stroke: 0.4pt,
  inset: 6pt,
  [*Shipped behaviour*], [*Now derived*],
  [The `!show_romanization` gate on every `on_match` in
   `crates/hangul-game-core`],
  [Corollary 3.2. A hinted response has zero evidential yield; crediting it
   writes a posterior the likelihood does not support. Previously justified
   only by product intuition, and once removed in analysis before being
   restored (*The Single-Glyph Ceiling*, Rem. 6.2).],
  [Silent swallow of storage-quota errors in `leetype` and `interview`],
  [Proposition 7.2, *conditional* on Theorem 7.2. Correct for `interview`;
   correct for `leetype` only once Prop. 7.1's unbounded `solves` array is
   bounded.],
  [Schema-validated read returning `null` on mismatch in `interview`],
  [Theorem 7.3's terminal discard case, implemented. It is missing only the
   version field that would let it migrate instead of discard.],
  [Uniform random draw in all three game modes],
  [Proposition 6.2. Optimal for the uniform belief those modes hold. The
   defect is the belief, not the sampler.],
  [Framework-agnostic pure reducer plus effect list in `packages/ui/topik`],
  [Anticipates Theorem 9.1 and Definition 6.1's separation, at the session
   layer. The architecture is already the right shape; it is simply
   parametrized over content position rather than over learner belief.],
)

#heading(level: 2)[What the theory predicts will fail, and where]

#table(
  columns: (3.3cm, 3.5cm, 1fr),
  stroke: 0.4pt,
  inset: 6pt,
  [*Surface*], [*Present learner model*], [*Predicted failure, and the result predicting it*],

  [`crates/hangul-game-core` + `packages/ui/honeycomb`],
  [`HashSet<String>` of completed identities, plus a shared scalar
   `current_lifetime_ms`; both in-memory, both destroyed at unmount],
  [Cannot represent partial competence, uncertainty, or decay (Prop. 2.2);
   cannot distinguish concepts with one dial (Thm. 6.1); collects
   streak-biased evidence (Prop. 3.3); loses everything per visit (Prop. 9.2).
   The reported symptom --- clearing the jamo game yet being unable to type a
   word --- is Remark 1.1: recognition and production were one concept.],

  [`packages/ui/leetype`],
  [`{ xp, level, solves: SolveRecord[] }` in one `localStorage` key, plus an
   in-component `adaptiveHidden` latch],
  [Scalar cannot support a policy (Prop. 2.1); unbounded log breaches the
   quota, worst learners-first (Prop. 7.1); latch is not a policy (Prop. 6.1);
   `levelRequired` gating is an unlock DAG with the objections of P.2.],

  [`packages/ui/topik`],
  [`score: number` and a `{batch, message, question}` cursor; no persistence
   of either],
  [Positional identity orphans on every content revision (Thm. 1.1);
   batch-level pass/fail discards the per-item distribution and replays
   identically (Rem. 4.3); `BATCH_PASSED` is emitted by a UI action with no
   threshold, so the evaluation is learner self-report and the score is
   decorative.],

  [`packages/ui/interview`],
  [A persisted session snapshot; no cross-session competence model],
  [Class III evidence (spoken/free-text answers) is collected and then
   discarded rather than folded (Prop. 8.2); the richest observation channel in
   the repository currently updates nothing.],

  [`pedagogy/`],
  [A markdown checklist of four levels],
  [An ordered syllabus (P.2, row 1) with heading-derived identity (Thm. 1.1)
   and boolean gates (Prop. 2.2); the strongest domain content in the
   repository sits on the weakest learner model.],

  [Tutor skills (`lc-tutor`, `korean-jit-reader`, `rust-jit-tutor`,
   `clrs-jit-tutor`, `dsa-jit-tutor`)],
  [Dreyfus/Bloom levels per concept, held in conversation context; carried
   between sessions by asking the human to paste a summary, or re-derived by a
   fresh diagnostic],
  [The state is correct in *shape* --- per-concept, graded, with an explicit
   progression --- and has no artifact to live in (Rem. 7.2). Re-running a
   diagnostic each session is Prop. 2.3's window failure at $N = 5$.],
)

#heading(level: 2)[Update --- LTY-SEAM (v1.2): `packages/ui/leetype` re-grounded]

The row above records the model audited at v1.0's filing and is retained
rather than edited (§13): renumbering or silently rewriting a grounding row
would break exactly the citation stability the Amendment Protocol exists to
protect. Two epics have since landed against it. LTY-ROUTE replaced the
`adaptiveHidden` latch with the reveal loop as engine state plus a total
routing function; LTY-SEAM (Cor. 4.3) declares the valuation that row could
previously only gesture at as absent.

#table(
  columns: (3.3cm, 3.5cm, 1fr),
  stroke: 0.4pt,
  inset: 6pt,
  [*Surface*], [*Current learner model*], [*What changed, and what did not*],

  [`packages/ui/leetype`, as of LTY-SEAM],
  [Reveal is a policy over `Snapshot`, not a latch (Prop. 6.1 satisfied);
   routing over `attempt`/`assisted` is total by construction (Thm. 6.3);
   the surface is uncredited *by declaration* (Cor. 4.3), not by omission],
  [What changed is the $p_"credited"$ column and the mechanism above it.
   What did not: Prop. 2.1's objection to a scalar and Prop. 7.1's objection
   to an unbounded log still apply in full to any competence claim this
   surface might persist --- LTY-SEAM S2 (#1016) is the corresponding
   prohibition, not this amendment, and O3 still does not exist for this
   surface to write into.],
)

#heading(level: 2)[Update --- TPK-HANDHELD (v1.3): `packages/ui/topik` re-grounded]

As with LTY-SEAM above, the original row is retained and this one is added.

#table(
  columns: (3.3cm, 3.5cm, 1fr),
  stroke: 0.4pt,
  inset: 6pt,
  [*Surface*], [*Current learner model*], [*What changed, and what did not*],

  [`packages/ui/topik`, handheld renderer],
  [Unchanged: no belief, no persistence of competence. A per-conversation
   first-try tally and a resume point keyed by message identity],
  [Below its capability threshold the applet no longer reflows the desktop
   surface (Cor. 9.1) but mounts a second renderer at a declared valuation
   (Cor. 4.4): line-paced, checks anchored to lines, free-text items realised
   as assembly (Def. 4.5), missed checks re-presented once instead of the
   batch replaying (Rem. 4.3). The desktop surface, its batch pass/fail, and
   every §10 prediction about it are unchanged; Thm. 1.1 still applies to its
   positional cursor, and O3 still does not exist for either renderer to
   write into.],
)

#heading(level: 2)[Update --- TPK-READ (v1.9): `packages/ui/topik` read-aloud renderer]

As above, earlier rows are retained and this one is added. It is filed ahead
of the source it describes.

#table(
  columns: (3.3cm, 3.5cm, 1fr),
  stroke: 0.4pt,
  inset: 6pt,
  [*Surface*], [*Current learner model*], [*What changed, and what did not*],

  [`packages/ui/topik`, read-aloud renderer],
  [No belief and no persistence of competence. A per-word pace factor keyed
   by authored word identity, and a bounded practice record (Def. 6.6,
   Rem. 7.5)],
  [A new exercise on the surface, declared rather than derived from the
   lesson (Cor. 4.6): glyphs before audio, the spoken response unobserved,
   stuck reports steering repeat and pace only (Rem. 3.6), and an objective
   that is continuation alone (Cor. 6.4). O3 still does not exist, and if it
   did this exercise would have nothing to write into it.],
)

The row is retained as filed. Its "continuation alone" is read as
Remark 6.7 states it (v1.10): continuation is the lever the exercise aims
at, and the objective keeps its intervention term.

#heading(level: 2)[Update --- MKJ-S6, MKJ-S7 (v1.14): `packages/ui/topik` handheld drama]

As above, earlier rows are retained, the TPK-HANDHELD row (v1.3) among
them, and this one is added.

#table(
  columns: (3.3cm, 3.5cm, 1fr),
  stroke: 0.4pt,
  inset: 6pt,
  [*Surface*], [*Current learner model*], [*What changed, and what did not*],

  [`packages/ui/topik`, handheld renderer],
  [Unchanged: no belief, no persistence of competence. A resume point that
   is a route (Rem. 4.13), and one record of the last unit played to an end
   (Rem. 4.14)],
  [The renderer plays scene trees only. The conversation valuation of
   Corollaries 4.4 and 4.5 has no surface on the phone, a conversation file
   carries no probes, and Corollary 3.4's survey and Remark 3.5's ordering
   by reports no longer run there: the reports' store is gone. In their
   place is Remark 4.14's record, with its optional review. Proposition 4.2
   and Definitions 4.6--4.8 still govern every choice, through the tree's
   teaching audit. The desktop surface and its §10 predictions are
   unchanged.],
)

#heading(level: 2)[Update --- TPK-LENS (v1.18): `packages/ui/topik` grammar-lens renderer]

As above, earlier rows are retained, TPK-READ (v1.9) among them, and this one
is added. It is filed ahead of the source it describes.

#table(
  columns: (3.3cm, 3.5cm, 1fr),
  stroke: 0.4pt,
  inset: 6pt,
  [*Surface*], [*Current learner model*], [*What changed, and what did not*],

  [`packages/ui/topik`, grammar-lens renderer],
  [No belief and no persistence of competence. A bounded record of
   grammar-lens outcomes, read by nothing on the device (Rem. 4.18), and the
   learner's own takes (Rem. 4.16)],
  [A second session beside read-aloud, started on its own (Cor. 4.8): pairs
   of authored lines, misforms drawn from an authored mistake catalogue
   (Def. 4.9), outcomes shown and never credited, sealed checks after them
   (Rem. 4.15). The read-aloud renderer is to lose the question it carries
   on a sentence, and its toggle (Rem. 4.19), and is otherwise as TPK-READ
   describes it. O3 still does not exist for either to write into.],
)

#heading(level: 2)[Update --- TALK7 (v1.22): `packages/ui/topik` spoken turn]

As above, earlier rows are retained and this one is added. It is filed ahead
of the source it describes.

#table(
  columns: (3.3cm, 3.5cm, 1fr),
  stroke: 0.4pt,
  inset: 6pt,
  [*Surface*], [*Current learner model*], [*What changed, and what did not*],

  [`packages/ui/topik`, spoken turn],
  [No belief and no persistence of competence. The learner's takes, the
   words home heard of each, and their confirmations, kept on the device
   and home (Cor. 4.9 (ii))],
  [A new exercise on the surface (Def. 4.10, Cor. 4.9): a prime in Hangul,
   one take, the words home heard of it shown back, and the learner's own
   word on whether that is what they meant. Nothing is picked, graded or
   scored, and home's hearing is a sensor nothing waits on (Prop. 8.5). The
   reply between turns is authored content until a later amendment says
   otherwise. O3 still does not exist for it to write into.],
)

#heading(level: 2)[The unreconciled duplication]

The most consequential finding of the audit is not in the table. Two
independent adaptive systems already exist in this repository, over
*overlapping subject matter*: the in-application surfaces above, and the tutor
skills, which cover Korean, LeetCode/DSA, CLRS, and Rust --- the same domains
the applications address. They share no concept space, no belief
representation, no evidence format, and no artifact. A learner may demonstrate
mastery of union-find to `lc-tutor` on Monday and be offered a beginner
union-find drill by `leetype` on Tuesday, and neither component is
mis-implemented. Definition 1.1 plus Definition 7.2 is the smallest thing that
would reconcile them, and the reconciliation is *asymmetric and cheap*: the
skills need only be able to read and write $delta$, which is a document, not a
service.

// ═══════════════════════════════════════════════════════════════════════════
= The Minimal Sufficient Implementation
// ═══════════════════════════════════════════════════════════════════════════

Stated as obligations in dependency order, not as code. Nothing here
prescribes a language, a package layout, or a crate boundary; those are
derived decisions and belong in ADRs filed against this section.

#rule("O1 · Concept space")[
  A finite, versioned, shipped $cal(K)$ per subject matter with stable
  identifiers (Def. 1.3), a prerequisite relation, and a confusion relation.
  Authored as content, reviewed as content. *This is the first obligation and
  nothing else can be built before it.* For the Hangul domain it must
  distinguish recognition from production per glyph (Rem. 1.1). A sink
  (Def. 6.5) is an instance of the confusion relation this obligation
  already names, not a fourth relation --- the taxonomy O1 requires has room
  for it without amendment to this rule.
]

#rule("O2 · Reference profiles")[
  At least one $rho_v$ per subject matter, versioned, drawn from published
  acquisition orders, frequency data, and known confusion families (Rem. 5.2).
  A profile is a shipped file, not a computation.
]

#rule("O3 · Belief envelope")[
  One persisted document per learner, spanning all surfaces: schema version,
  profile version, sparse $delta$ keyed by concept id, bounded evidence ring,
  and nothing else (Def. 7.1). Read-time decay (Thm. 5.3), total migration
  (Thm. 7.3), export/import (Def. 7.2), and correct-but-degraded behaviour
  when absent (Thm. 7.2).
]

#rule("O4 · Estimator")[
  A pure, replayable, timestamp-ordered fold $U$ (Def. 5.1, Axiom 5.1) with
  graph propagation (Prop. 5.2), presentation correction (Cor. 3.3), and
  nuisance standardization (Prop. 9.1). No knowledge of the objective
  (Thm. 6.2).
]

#rule("O5 · Exercise algebra")[
  The tuple of Definition 4.1 and the policy vector of Definition 4.2, as
  data. `create_game_mode(&str)` is superseded (Prop. 4.1). Named modes become
  shipped valuations. $p_"credited"$ is distinct from $p_"scored"$ (Rem. 4.1).
]

#rule("O6 · Policy")[
  One handwritten $pi$ satisfying (P1)--(P5) of Definition 6.4, with $alpha$
  and $beta$ named and configurable rather than implicit (Cor. 4.2), and with
  the continuation term present in the objective (Axiom 6.1) rather than
  handled as a separate engagement feature.
]

#rule("O7 · Renderers")[
  Existing surfaces are retained and become renderers (Def. 9.1) plus
  observation producers. They hold no pedagogical state (Prop. 9.2) and each
  supplies its own latency baseline (Prop. 9.1). *No renderer is rewritten as
  part of this work.*
]

#rule("O8 · Semantic boundary")[
  Content generation moves to an authoring-time pipeline producing versioned
  artifacts (Prop. 8.1). Any runtime oracle use is a sensor emitting
  confidence-weighted observations off the critical path (Prop. 8.2), and the
  offline build is a strict subset (Thm. 8.2).
]

#heading(level: 2)[Sequencing, and what is deliberately deferred]

O1--O3 are prerequisites for everything and are the whole of the first
increment; they are also, deliberately, the increment with no visible product
change. O4--O6 are the adaptive core. O7 is a migration, not a rewrite. O8 is
independent of all of the above and may proceed in parallel.

Deferred with reasons, so that their absence is not read as oversight:
*multi-device sync* (Axiom 7.1(iii); the export document of Def. 7.2 is the
accepted substitute); *learned policies* (Cor. 6.2 keeps the seam open;
the sample budget does not exist yet); *affect modelling* (P.5); *content
authoring itself* (P.5); *calibration of $rho$ against real learners* (§12
names it a falsifier rather than a task, because it requires learners).

// ═══════════════════════════════════════════════════════════════════════════
= Falsifiers
// ═══════════════════════════════════════════════════════════════════════════

A live document must say in advance what would refute it. Each item below is
an observation that would force an amendment under §13, together with what it
would cost.

+ *A subject matter of genuine interest has no finite concept space.* If a
  target competence --- "explains a design trade-off well", "writes idiomatic
  prose" --- resists enumeration, Axiom 1.1 fails for it. Cost: the domain
  moves outside this canon, or Def. 1.1 is weakened to admit an open-ended
  residual concept with a different estimator. This is the most likely
  falsifier.

+ *Reference profiles turn out not to be sparse.* If observed learners deviate
  from $rho_v$ at most concepts rather than few, $|"dom"(delta)|$ approaches
  $|cal(K)|$ and Theorem 5.1's economy claim fails, though its structure
  survives. Cost: profiles per bucket rather than per domain, or a compressed
  deviation encoding. Detectable as soon as any real $delta$ exists.

+ *Decay parameters prove unidentifiable at this observation density.* If
  $lambda$ cannot be estimated from the volume of evidence a hobby-scale
  application collects, Definition 5.4 has a free parameter it cannot fit.
  Cost: fix $lambda$ from published forgetting curves per concept class and
  stop pretending it is learned. Cheap; probably the right default from the
  start.

+ *The instrument--intervention allocation has no stable setting.* If no
  $(alpha, beta)$ produces sessions that are both informative and tolerable,
  Theorem 4.2's tension is not merely real but binding, and the objective
  needs a third term or a constraint formulation. Cost: §6 is rewritten;
  §§1--5 survive.

+ *Continuation is not predictable from anything observable.* Axiom 6.1's
  hazard term requires that the probability of return depend measurably on
  what was delivered. If it does not --- if returning is driven entirely by
  factors outside the application --- the objective's most distinctive feature
  is inert. Cost: $J$ collapses to the unweighted sum; Remark 6.1 is withdrawn.

+ *A deterministic grader is found for a class III task, or an oracle proves
  necessary for a class I--II one.* Either would move the §8 boundary. The
  first is welcome and cheap; the second would falsify Theorem 8.1 and is the
  outcome this canon would most want to know about early.

+ *Cross-surface concept sharing proves illusory.* If "typing fluency" in
  `honeycomb` and in `leetype` turn out to be genuinely different competences
  after nuisance correction (Prop. 9.1), then the single shared $cal(K)$ of O1
  is wrong and the surfaces need disjoint concept spaces with an explicit
  mapping. Cost: moderate; O3's single envelope survives, O1 splits.

+ *The observed blocker distribution has no finite cover at any useful
  granularity.* If attempts at unclassified blockage never cluster into a
  small, reusable set of sinks --- if every stall is its own cause --- then
  Definition 6.5's $Sigma$ cannot be authored at a size a small team can
  maintain, and Theorem 6.3's totality holds only through $"route"(bot)$
  alone. Cost: the sink taxonomy is kept deliberately sparse or abandoned,
  and the fully worked fallback route is promoted from optimization to
  primary mechanism --- survivable, since by construction it is already
  correct and already non-blocking, but it forfeits whatever efficiency a
  matched bridge would have bought over it.

+ *Learners' models cannot author within the audit.* If replies to the
  generation prompt routinely fail the schema, or pass it only by dropping
  most probes, then Definition 8.3's grammar is not enough to steer a model
  the learner happens to have, and Corollary 8.2 delivers listening with few
  checks. Cost: the grammar is tightened, or the loop is restricted to models
  known to follow it. Proposition 8.4 is untouched, since a failed reply
  breaks nothing, but the supply of content it promises is not delivered.
  Detectable from the audit's own findings, which the learner already sees.

+ *Honest repetition does not carry over to reading.* Axiom 6.2 is an
  assumption the read-aloud exercise cannot check from inside, so the check
  comes from outside it: a learner who has practised many honest sets at a
  level should read unseen text of that level aloud --- a handheld lesson's
  lines, read before they are heard --- at about that level's rate. If they
  cannot, and in particular if they read the drill's own items fluently and
  unseen text no better than before, or read only while the blocks are
  marked for them, the gain was fitted to the drill (Rem. 4.9) or was never
  there. Cost: the exercise acquires a measurement of reading itself
  ($beta > 0$) --- the spoken response captured as a class III sensor
  (Prop. 8.2) --- and Corollary 6.4 is withdrawn for it. Detectable only by
  the learner's own notice; a system-side signal is drafted in issue \#1568
  and is not part of this amendment.

+ *The record grows without practice.* Proposition 6.4 closes the gaps the
  surface can see, and it cannot see whether a rep was read aloud: a set run
  hands-free and watched in silence counts the same as one read aloud. If
  the learner finds the record growing on sets they did not practise, or the
  exercise inviting them to watch rather than read, the record is counting
  attendance. Cost: a signal that the turn was used --- the microphone
  detecting speech, not grading it --- becomes a condition of
  Proposition 6.4 (i).

+ *An account turns out to carry what Remark 7.6 says it does not.* If a
  request the application sends under an account holds a unit, a belief, an
  evaluation report, a practice record or any per-unit outcome --- or reporting
  is found to send before the learner turned it on, or to carry from one
  account to the next --- then Remark 7.6 is false of the source and Remark
  7.3's bound on what may leave the device is in force again. Cost: the
  offending record is removed from the request, not admitted by amending the
  remark. Detectable mechanically: `apps/www/tests/local-mode` records what the
  built application sends with and without an account and without the opt-in.

+ *Following the drama does not carry over to reading.* Axiom 6.3 cannot be
  checked from inside the drama, which sees the rung each line reached and
  nothing about reading. A learner who has followed many routes at a level
  should read unseen text of that level --- another unit's lines, before
  their gloss --- reaching for the gloss less often than when they began. If
  they do not, and in particular if they reach the gloss on nearly every
  line, the drama is being followed in the learner's own language ($pi$
  near zero) or the gain was never there. Cost: the gloss rung moves further
  from the line, or the drama acquires a measurement of reading
  ($beta > 0$), and Axiom 6.3 is withdrawn for the surface. Detectable from
  the rung reached on each line, which the handheld teaching state records
  (Cor. 4.4) and never credits.

+ *The catalogue is not the learner's.* Definition 4.9's misforms are drawn
  from mistakes learners are known to make, and the catalogue that names
  them is authored, not observed in this learner. The surface sees only
  recognition: which authored forms the learner chose. If the record shows a
  misform almost never chosen, its item asks the learner to recognise a form
  they already recognise, and its outcome measures attention rather than
  form; whether they would write that misform is not something selection can
  show. Cost: misforms are weighted toward those this learner chooses, or
  drawn from a production observation of their own writing that this surface
  does not make, and Definition 4.9's "known to make" is narrowed
  accordingly. Detectable from Remark 4.18's record, by whoever reads the
  export.

+ *The items sit above the learner.* If the step-down reaches its lowest rung
  on most misses, every miss says the same thing: the line was out of reach,
  and which misform was chosen carries nothing. Cost: grammar-lens items are
  drawn from lines below the learner's level, or the ladder gains lower
  rungs. Detectable from the step-down's last rung in Remark 4.18's record.

+ *The prime speaks for the learner.* The prime goes with the take as the
  hearing's context (Prop. 8.5), so a take said badly can come back as the
  phrase the prime suggests rather than the one said, and the learner,
  hearing what they hoped to say, confirms it. If takes heard again without
  the prime come back as something else on turns the learner confirmed as
  meant, the confirmation is not observing the speech, and Corollary 4.9's
  words heard measure the prime. Cost: the prime is withheld from the
  hearing, or each take is heard both ways and both are shown, and
  Proposition 8.5's admission of the prime is withdrawn. Detectable from
  the record, since every hearing of a take is kept beside it.

// ═══════════════════════════════════════════════════════════════════════════
= Amendment Protocol
// ═══════════════════════════════════════════════════════════════════════════

This canon is a live document and expects to be amended far more often than
its two siblings, because it is filed *ahead* of the source it governs rather
than after it. The discipline:

+ *Triage before source.* A new user story touching a governed workspace is
  first located in this canon. If it is derivable from an existing result,
  cite the result in the change and proceed. If it is not, the story is
  proposing an amendment, and the amendment lands first --- in the same change
  or an earlier one, never later.

+ *Amendments add; they do not rewrite.* A superseded result is retained and a
  new numbered item records the revision and its reason, in the manner of
  *The Single-Glyph Ceiling*'s Remark 6.2. Hand-assigned numbers exist so that
  a citation in a three-year-old source comment still resolves. Renumbering is
  prohibited.

+ *Falsifiers are promoted, not deleted.* When an observation in §12 occurs,
  it becomes a numbered result recording what was observed, what it refuted,
  and what replaced it. §12 is then extended with the new theory's falsifiers.

+ *Evidence is cited.* An amendment motivated by observed learner behaviour
  cites the observation. An amendment motivated by an implementation
  difficulty cites the code. An amendment motivated by neither is a change of
  taste and should be argued as one.

+ *The version line moves on every amendment*, and the change is summarized in
  a dated entry below.

#heading(level: 2)[Amendment log]

*v1.0 --- 2026-07-25.* Initial filing. Establishes the object (P.2), the
five-transformation factorization (Thm. P.2), the instrument--intervention
duality (Thm. 4.2) as the discipline's distinguishing feature, the
prior-plus-deviation-plus-ring decomposition (Thm. 5.1), lazy decay
(Thm. 5.3), eviction tolerance (Thm. 7.2), and the semantic boundary
(Thm. 8.1, Thm. 8.2). Grounded against `crates/hangul-game-core`,
`packages/ui/{honeycomb,leetype,topik,interview}`, `pedagogy/`, and the tutor
skills as of this date. No source change accompanies this filing, by design:
§11 sequences the work, and O1 is the first increment.

*v1.1 --- 2026-08-16.* Formalizes the confusion relation O1 has required
since v1.0 but left undefined: sink and bridge (Def. 6.5),
sink-is-not-a-learner-identity (Rem. 6.4), bridge losslessness (Prop. 6.3),
sinks-do-not-become-modes as a corollary of Theorem 4.1 (Cor. 6.3), and
routing totality (Thm. 6.3) --- the routing function over declared sinks
plus an unclassified state is total by construction, independent of whether
the declared sinks cover every latent cause of blockage. Falsifier added to
§12: no finite cover at any useful granularity. Filed against O1 and §6 per
this section's own triage rule, ahead of the source it governs in
`packages/ui/leetype`, per the discipline stated at v1.0's filing.

*v1.2 --- 2026-08-16.* Declares LeetType M20's valuation (Cor. 4.3): the
*Tutorial* row of Theorem 4.1 with two named deviations
($p_"retry" = "bounded"$, $p_"reveal"$ as the witness itself), and records
the vacuous satisfaction of Prop. 3.1 / Cor. 3.2 it carries. Remark 4.5
states the condition under which the valuation changes --- a belief
envelope (O3) existing for this surface to write into --- so a future
amendment has a named trigger rather than an implicit one. §10's
`packages/ui/leetype` row is updated as a new item, not a rewrite: the
`adaptiveHidden` latch's removal and the reveal loop's promotion to policy
(both LTY-ROUTE) are recorded alongside the declared valuation. Filed ahead
of `packages/ui/leetype` source (LTY-SEAM S2--S5), per the discipline
stated at v1.0's filing.

*v1.3 --- 2026-09-26.* Admits the renderer's *capability set* (Def. 9.3)
as an index on the policy family rather than an input to it
(Prop. 9.3), preserving Def. 6.1 and Thm. 9.1; records that a reflow which
changes co-visibility or input device is a valuation change (Prop. 9.4),
grounded in `packages/ui/topik`'s stacked layout below `md`, and that
squeezing a surface is therefore the wrong operation (Cor. 9.1). Extends
$p_"response"$ with *assembly* (Def. 4.5, Rem. 4.6) and declares the handheld
Topik valuation (Cor. 4.4): line-paced listening with a progressive
audio--Hangul--gloss ladder, anchored uncredited checks, repeat-on-error in
place of batch replay. §10 gains a TPK-HANDHELD row as a new item. Filed
ahead of the `packages/ui/topik` handheld renderer, in the same change.

*v1.4 --- 2026-09-26.* Defines the utterance relation and the morphism probe
(Def. 4.6) and orders comprehension into first, second and third order
(Def. 4.7); shows first-order selection confounded by content-word matching
(Prop. 4.2), grounded in an item the v1.3 handheld surface actually shipped;
places candidate validity at authoring time with lookup grading (Rem. 4.7);
and amends the handheld valuation so its checks are second- and third-order
probes and first-order checks are withheld (Cor. 4.5). Filed ahead of the
`packages/ui/topik` probe renderer, in the same change.

*v1.5 --- 2026-09-26.* Defines the evaluation report (Def. 3.3): the
learner's own verdict on the teaching --- was it worthwhile, how keen they
are for the next unit, how difficult it felt, what was blocking, what they
feel it is making them into. Records that the system claims no unit taught
anything, only that persistence is how learning happens, so the report
measures fit rather than learning (Rem. 3.3). Shows
it is not evidence of mastery and may enter no belief update (Prop. 3.4),
distinguishes it from Corollary 3.1 (c)'s self-report on competence, and
places it as input to authoring-time generation (Rem. 3.3). The handheld
valuation gains a skippable report at the end of each unit (Cor. 3.4).
Filed ahead of the `packages/ui/topik` survey step, in the same change.

*v1.6 --- 2026-09-26.* Opens the relation set (Rem. 4.8): a probe's relation
is authored and named with it, and Definition 4.6's enumeration becomes
illustrative. The invariant that remains is order two or three, authored
validity, and a transformation commensurate with the content's level; order
is authored per probe. Records why: a closed set left most TOPIK-2 grammar
(clause-linking connectives) unprobeable, and dropped silently any probe that
named it. Filed ahead of the `packages/ui/topik` schema change, in the same
change.

*v1.7 --- 2026-09-26.* Defines learner-side authoring (Def. 8.3). The
learner's own model generates a unit from a grammar the application supplies
(the prompt, the schema, the probe invariants and a digest of recent
evaluation reports). The learner carries the prompt out and the reply back.
Shows this is authoring time: Theorems 8.1 and 8.2 stand, and review is
replaced by a deterministic audit plus the learner's dispute (Prop. 8.4).
Extends the evaluation report with the disputed key $f$ (Rem. 3.4). Amends
Axiom 7.1 (i) to admit served content, and bounds what else may leave the
device: learner state and reports never do; a learner's own units may, only
on request, capped per claimed identity, and as content alone (Rem. 7.3).
The handheld valuation gains the generation loop (Cor. 8.2). Adds a falsifier
to §12. Filed with `packages/ui/topik`'s generation loop, which lands on
the same branch one commit earlier and cites it, rather than ahead of it.
Rem. 7.3 is filed ahead of the file host's lesson storage, which predates
it and does not yet satisfy it.

*v1.8 --- 2026-09-27.* Moves the learner's default path from generating to
selecting. The evaluation report orders a small served batch on the device
(Rem. 3.5): blocking relations return, length follows the verdict, and
recent units come later, all within the level the report does not set. The
default content is an operator-generated, reviewed batch rotated weekly
(Cor. 8.3). The generation loop stays as the learner's option, through the
clipboard only. Learner records on the device are made brief (Rem. 7.4): a
pasted unit lasts the session, and reports are capped at ten, expire after
thirty days and lose their free text once used. Motivated by the loop's cost
to engagement (the learner did the plumbing for every unit) and by
measurement: a kept unit is ~9k characters, and the store validated all of
them on every synchronous read, within an origin-wide quota. Filed ahead of
the `packages/ui/topik` change that implements it, on the same branch.

*v1.9 --- 2026-09-28.* Declares a read-aloud exercise whose only objective is
engagement. Defines the read-aloud rep (Def. 4.8): glyphs before audio, a
ladder of turn, audio, echo and gloss advanced by the clock, the spoken
response unobserved, its direction a new value, *decoding* (written form to
spoken form), and as its concepts the set of words it presents, by authored
identifier, extending Definition 4.1's $k$ to a set. Declares its
valuation (Cor. 4.6), offered only where audio is: mixed sets, a sentence's turn fixed by level, a word's
turn adapting as pacing, glyphs that follow the sound, and a word reported
stuck on first sight introduced before it returns. Records why the sets vary
(Rem. 4.9) and what a stuck report is and is not (Rem. 3.6). States as an
axiom what Remark 3.3 held as a claim, that honest repetition teaches, with
the gain conditioned on honest practice and saturating at mastery
(Axiom 6.2), and derives a lower bound on its objective in the discounted,
survival-weighted expected count of honest reps on words not yet mastered,
which the surface aims at but does not observe, showing only a proxy for
its continuation factor; design choices that act on the gain itself are
argued, not measured (Cor. 6.4). Defines the practice record that shows it
(Def. 6.6), constrains it so that nothing it shows is higher for a less
honest way through a given set than for the honest way through the same
set, naming the time an honest report costs in a clock-bounded sitting as
outside that guarantee, stuck reports included in
both directions and practice credited at a nominal duration rather than by
the clock, while naming the case it cannot tell apart (Prop. 6.4), and
amends Definition 7.1 to name and bound the records kept outside the
envelope (Rem. 7.5). Adds two falsifiers to §12 and a TPK-READ row to §10.
Motivated by a learner's report: they decode a word too slowly to recognise
it, then know it the moment they hear it, and new vocabulary in a line
compounds the stall. Corollary 4.4's audio-first ladder never asks them to
read before they hear. Also motivated by a prototype of the exercise, whose
end-of-set pace summary is the exhibit in Proposition 6.4's proof. A sealed
end-of-set story check and exposure-driven story selection were drafted in
review and split out to issue \#1568, which records what review settled and
what remains open. Moves the front-matter version line, which had stayed at
1.2 through v1.3--v1.8. Filed ahead of the `packages/ui/topik` read-aloud
renderer.

*v1.10 --- 2026-09-28.* Corrects two statements filed at v1.9, as new items
rather than rewrites. Remark 4.10 replaces Corollary 4.6's unbounded session
with a sitting of at most thirty-two minutes (nothing new begins after
thirty, and every screen the renderer shows is bounded at two), since Definition 9.3 requires a
capability set to bound the session and Definition 4.4 bounds it by the
clock. Remark 6.7 records how the v1.9 phrases "only objective is
engagement" and "continuation alone" are to be read: the objective keeps its
intervention term, and continuation is the lever the exercise aims at, so a
ladder that trades teaching for engagement is not preferred on engagement
alone. A note under the TPK-READ row points to it. Motivated by the final
review of the v1.9 change (issue \#1569). The sealed story check planned as
the next amendment (issue \#1568) now follows this one.

*v1.11 --- 2026-10-02.* States what an account may hold, as a new item
(Remark 7.6) rather than a rewrite of Remark 7.3, which gains one pointer
sentence. A learner who keeps an account may have the file host hold their
sessions (a schedule with times, not an observation), their shelf, and, only
if they turn on reporting, session-grain signals, which session is open and a
push address. Reporting is its own opt-in, off by default and forgotten at
every sign-in and sign-out; the device keeps what it had; moving its sessions
into an account is the learner's explicit, confirmed, per-account act. Adds a
falsifier to §12. Motivated by the privacy review of the file host and the
web tier (paulgsc/some-ui and paulgsc/server, stage A--C), which found that
the application's account feature had been sending behaviour to the server,
and uploading a browser's sessions to whichever account signed in first,
without this canon admitting either. Filed with `apps/www/src/lib/authority`
and `docs/learner-data-authority.md`, which implement and declare it.

*v1.12 --- 2026-10-03.* Defines the margin note (Remark 3.7): a report the
learner can raise on whichever artifact of a unit is showing, in one of four
kinds (*unclear*, *gap*, *wrong*, *thought*) with optional typed or spoken
free text. It is neither an observation nor an evaluation report, enters no
belief update and no draw, and reaches the learner's own model through the
generation prompt. Kept on the device, at most thirty for thirty days; a
spoken note is kept as its transcript only, and the platform recognizer that
makes the transcript is disclosed before the first use. Motivated by play on
the phone round surface, where every artifact was a place to get stuck and
the canon could not tell "I do not know this" from "I cannot tell what this
asks". Filed with `packages/ui/leetype`'s `lib/leetype/notes`, which
implements it.

*v1.13 --- 2026-10-08.* Admits the drama unit on the handheld surface: a
lesson that is one scene tree the learner follows in Korean, whose choices
are morphism probes. Five amendments and one declaration, each a new item. A
consequence is a value of $p_"reveal"$ (Remark 4.11). A drama unit is a
bounded tree: a miss leads to its consequence and a repair rather than a
repeat, a choice off the route is no outcome, and an outcome is the first
choice (Corollary 4.7). A choice is about its scene, with $p_"hint"$ on
demand over the route and candidates that carry no gloss (Remark 4.12). The
budget is one unit and the resume point a route, resolved by identity
(Remark 4.13). Honest exposure teaches, for the drama, as an assumption with
a falsifier added to §12 (Axiom 6.3). And the webtoon's feeling anchor is a
rendition kind that changes a choice's $p_"hint"$ only (Remark 9.2).
Motivated by the user story in `docs/makjang/README.md`: the handheld
lesson kept a drama's lines and threw away its cast, its choices and their
consequences, so the learner could say which exercise they had done but not
what happened. Filed with `packages/makjang` (the scene-tree schema, its
story audit and the engine, whose resume and first-choice rules are
Remark 4.13 and Corollary 4.7 (iv), held by a property test over every route
of a synthetic tree) and `packages/ui/topik`'s tree teaching audit, which
implement the shape; the renderer that plays a tree follows them, and
Remark 9.2 is filed ahead of it. Adds `@some-ui/makjang` to the governed
workspaces, and moves the front-matter version line, which had stayed at
1.11 through v1.12.

*v1.14 --- 2026-10-09.* Admits one record across drama units on the handheld
surface, as a new item (Remark 4.14) amending the last sentence of
Remark 4.13: the last unit played to an end, with its scenes, its first
choices as text and an optional drama review, an evaluation report of
another shape. The first choices reach only the learner's own model, inside
the prompt the learner copies; nothing consumes them on the device. Adds a
§10 row for the handheld drama recording MKJ-S6 (the conversation valuation
of Corollaries 4.4 and 4.5 has no phone surface; conversation files carry no
probes) and MKJ-S7 (the reports' store and Corollary 3.4's survey leave the
phone). Motivated by the code: `packages/ui/topik` retired the survey's
store, which nothing wrote after MKJ-S5, and its `core/last-drama` and
`adapter/last-drama-store` implement the record. Moves the front-matter
version line.

*v1.15 --- 2026-10-09.* Admits the platform's share sheet and file picker
beside the clipboard on the handheld surface's Android app, as a new item
(Remark 8.3) amending Corollary 8.3's "clipboard only". Filed with the share
(MKJ-S8) and ahead of the picker (MKJ-S10). Moves the front-matter version
line.

*v1.16 --- 2026-10-11.* Admits the cast figure and the voice's part on the
handheld surface's drama unit, as a new item (Remark 9.3): each character
drawn as a fixed figure that moves while their line is heard, and their
lines read in a woman's or a man's part. Both reveal the speaker, which the
name beside each line already shows. Motivated by play on the phone: with
one voice and a letter in a ring for every character, the learner could not
tell who was talking without reading. Filed with `packages/ui/topik`'s
`core/cast` and `cast-figure`, `@some-ui/makjang`'s `gender` and `figure`,
and `@some-ui/speech`'s `lib/part`, which implement it. Moves the
front-matter version line.

*v1.17 --- 2026-10-11.* Retires the margin note, as a new item (Remark 3.8)
rather than a rewrite of Remark 3.7. Motivated by play on the phone: the
round surface showed a Note beside the session's own Reflect, and the note's
speech failed where the phone's recognizer would not listen. Filed with
`packages/ui/leetype`, which drops `lib/leetype/notes`, and `apps/www`, which
drops the phone's recognizer and its plugin. Moves the front-matter version
line.

*v1.18 --- 2026-10-17.* Admits a grammar-lens session beside read-aloud on
the same start screen, as new items: the grammar-lens item, whose wrong
candidates are authored misforms naming a mistake catalogue, with
$p_"direction"$ gaining *judgement* (Def. 4.9); its valuation, with a soft
two-minute deadline and nothing counting down, shown, never credited, with no gloss and no voiced misform (Cor. 4.8); a
sealed step-down after a miss and a situation check after alternate right
answers (Rem. 4.15); the learner's own take (Rem. 4.16); time to answer with
rushed and racing flags nothing acts on (Rem. 4.17); and a bounded record
that reaches only the learner's own agent, extending Remark 4.14 (ii) to
per-item outcomes (Rem. 4.18). Withdraws the question \#1791 put on a
read-aloud rep without an amendment, restoring Corollary 4.6 (Rem. 4.19).
Adds a TPK-LENS row to §10 and two falsifiers to §12. Motivated by the
owner's report that the question on a clocked rep was hard to use, and
their request for the two practices as separate starts (\#1839). Filed
ahead of `packages/ui/topik`'s deck schema (the cue, misforms and
situations), the read-aloud renderer's removal of the question and its
toggle, and the grammar-lens session. Moves the front-matter version line.

*v1.19 --- 2026-10-17.* Amends Remark 4.18's bound: the grammar-lens
record keeps at most a thousand items, none expiring and none evicted, and
an item leaves the device only once the learner says an export carrying it
arrived, unchanged since; at the bound a new item is not kept, and the
summary says so. Motivated by the owner's direction that the learner's
history is never lost unseen, and their choice to free it only after a
confirmed copy (\#1839), as the phone's session archive and reflections
already do. Filed with `packages/ui/topik`'s record store and `apps/www`'s
study-context export. Moves the front-matter version line.

*v1.20 --- 2026-10-17.* Amends Remark 4.16's bound as v1.19 amended
Remark 4.18's: at most forty takes, none expiring and none evicted, each
leaving the device only once the learner says an export carrying it arrived;
at the bound a new take is refused. Motivated by the same direction of the
owner's (\#1839). Filed with `packages/ui/topik`'s take row and `apps/www`'s
take store and study-context export. Moves the front-matter version line.

*v1.21 --- 2026-10-21.* Admits the read-aloud sentence tally in Remark 7.5:
one row per sentence the device has been given (first and last shown, times
shown, times read to the end), bounded by the distinct sentences given, on the
device only, and cleared only by the learner. The screen reads it for the New and Seen before
mark and a sheet of its facts. Remark 4.9's sitting list, which landed with
\#1976 without an entry here, is recorded with it. Motivated by the owner's
wish to see which sentences they have been shown (\#1965, \#1977). Filed
with `packages/ui/topik`'s tally. Moves the front-matter version line.

*v1.22 --- 2026-11-03.* Admits the spoken turn on the handheld surface, as
new items: an exercise of production whose spoken response is observed, in
five steps --- a prime in Hangul, one take, the words home heard of it, the
learner's confirmation (meant, again, or fixed), and a reply --- with an
empty answer sequence (Def. 4.10); its valuation, extending Corollary 4.4's
capability set by an observed spoken response for this exercise alone, with
$p_"reveal"$ gaining *heard*, nothing scored or credited, and every take,
hearing and confirmation kept (Cor. 4.9); home's hearing as a class III
sensor inside the turn, amending Proposition 8.2 (iii) because nothing waits
on it (Prop. 8.5); and a spoken reflection heard at home, amending
Remark 3.8's "nothing transcribes it" for the owner's deployment
(Rem. 3.9). A reply a model writes while the learner waits is not admitted:
it waits on the owner's decision D1 (\#2545). Remark 7.7, which landed with
\#2184 without an entry here, is recorded with it. Adds a TALK7 row to §10
and a falsifier to §12. Motivated by the owner's direction that a session is
a conversation, spoken, heard in context and confirmed, with no choices and
no right or wrong (\#2545), and by home's Whisper, which already hears
the voice notes sent to it where it is turned on (paulgsc/server\#460). Filed ahead of `packages/ui/topik`'s
spoken turn (TALK8, \#2553) and the turn pattern it runs on (TALK1,
\#2546). Moves the front-matter version line.

*v1.23 --- 2026-12-23.* Says in Remark 7.7 that home is the store of the
owner's record and the source of truth, which the device shows. The remark
already let anything be kept there; it did not say which copy is the record.
Motivated by the owner's direction that the database is the true store and a
phone's own storage is not (\#4278). Filed with the rules in
`docs/learner-data-authority.md` that still limited what may be sent to home
retired. Moves the front-matter version line.

#pagebreak()

// ═══════════════════════════════════════════════════════════════════════════
#heading(level: 1, numbering: none)[Appendix --- Notation Index]
// ═══════════════════════════════════════════════════════════════════════════

#table(
  columns: (auto, auto),
  stroke: 0.4pt,
  [*Symbol*], [*Meaning*],
  [$cal(K)$, $k$], [Concept space and a concept (Def. 1.1)],
  [$prec$], [Prerequisite relation; curriculum graph $(cal(K), prec)$ (Def. 1.2)],
  [$"id"(k)$], [Stable concept identifier, content-independent (Def. 1.3)],
  [$S_t = ((mu_t (k))_k, z_t)$], [Latent learner state: per-concept mastery and global traits (Def. 2.1)],
  [$mu_t (k)$], [True success probability at $k$ under reference conditions (Def. 2.1)],
  [$z_t$], [Learner-global latent traits: fatigue, engagement, input fluency (Def. 2.1)],
  [$hat(B)_t$], [Belief: per concept $(hat(mu), hat(sigma), tau, lambda)$ (Def. 2.4)],
  [$hat(sigma)$], [Dispersion; load-bearing for the information term (Thm. 2.1)],
  [$tau$], [Time the entry was last supported by evidence (Def. 2.4, Thm. 5.3)],
  [$lambda$], [Stability; governs decay rate (Def. 5.4)],
  [$o = (k, e, r, Delta t, p, t)$], [Observation (Def. 3.1)],
  [$epsilon = (c, w, n, d, s, a, t)$], [Evaluation report: the learner's verdict on the teaching (Def. 3.3)],
  [$Y(e, hat(B))$], [Evidential yield: expected uncertainty reduction (Def. 3.2)],
  [$G(e, S)$], [Intervention gain: expected improvement in true state (Def. 4.3)],
  [$e = (k, "obj", c, p, "term")$], [Exercise (Def. 4.1)],
  [$p$], [Policy vector: hint, pressure, scored, credited, retry, modality, ... (Def. 4.2)],
  [$U : hat(B) times o -> hat(B)$], [Estimator fold (Def. 5.1)],
  [$rho_v$], [Reference profile at content version $v$ (Def. 5.2)],
  [$delta$], [Sparse per-learner deviation from $rho_v$ (Def. 5.3)],
  [$Lambda_(Delta t)$], [Decay operator, applied at read time (Def. 5.4, Thm. 5.3)],
  [$W$], [Bounded evidence ring (Def. 5.5)],
  [$pi : hat(B) -> e$], [Policy (Def. 6.1)],
  [$J(pi)$], [Pedagogical objective, survival-weighted (Def. 6.2)],
  [$alpha, beta$], [Explicit allocation between intervention and measurement (Def. 6.2, Cor. 4.2)],
  [$g$], [Lower bound on the gain of an honest read-aloud rep, relative to what remains to learn (Axiom 6.2)],
  [$G_h, G_(not h), pi$], [Gain given honest practice, gain otherwise, and the probability of honest practice (Axiom 6.2)],
  [$K_e$], [The set of concepts a read-aloud rep examines: the words it presents (Def. 4.8)],
  [$overline(mu)_t (e)$], [Mean mastery over the words a read-aloud rep presents (Axiom 6.2)],
  [$N_gamma$], [Expected discounted, survival- and mastery-weighted count of honest read-aloud reps (Cor. 6.4)],
  [$K_w$, $overline(mu)_t (w)$], [The concepts a route through a drama unit presents, and mean mastery over them (Axiom 6.3)],
  [$g_D$], [Lower bound on the gain of any drama route followed honestly, relative to what remains to learn (Axiom 6.3)],
  [$nu$], [Renderer nuisance parameters (Def. 9.2)],
)

// ═══════════════════════════════════════════════════════════════════════════
#heading(level: 1, numbering: none)[References]
// ═══════════════════════════════════════════════════════════════════════════

- Sibling canon, "The Unsettled Surface," `docs/canon/dom-state-estimation-canon.typ`
  --- the estimation-then-control factorization inherited in §P.4, and the
  format, minimal-sufficient-state-space objective, and Amendment Protocol
  discipline this document mirrors.
- Sibling canon, "The Single-Glyph Ceiling," `docs/canon/hangul-progression-canon.typ`
  --- the content-model algebra (stimulus, answer sequence, content domain)
  from which the exercises of §4 draw their material; its Remark 6.2 is the
  behaviour Corollary 3.2 derives.
- ADR 0001, "Multimodal word testing," `crates/hangul-game-core/docs/adr/0001-multimodal-word-testing.md`.
- ADR 0002, "Content-domain genericity and crate boundary," `crates/hangul-game-core/docs/adr/0002-content-domain-genericity-and-crate-boundary.md`.
- ADR 0003, "Word challenge board and overlay architecture," `crates/hangul-game-core/docs/adr/0003-word-challenge-board-and-overlay-architecture.md`.
- ADR 0004, "Mutation isolation," `crates/hangul-game-core/docs/adr/0004-mutation-isolation.md`.
- Engine source audited: `crates/hangul-game-core/src/internal/{difficulty,engine,types,stimulus,game_modes,content_domain}.rs`
  and `src/internal/game_modes/{completion,endless,vocabulary}.rs`.
- Host source audited: `packages/ui/honeycomb/src/lib/hangul/{difficulty-presets,wasm-game-bridge}`,
  `packages/ui/leetype/src/{lib/leetype/player-store,components/typing-game/leetype,types}`,
  `packages/ui/topik/src/lib/topik/core/{session-types,session-reducer}`,
  `packages/ui/interview/src/lib/interview/{session-storage,core}`.
- Curriculum source audited: `pedagogy/{README.md,docs/CONCEPTS.md,challenges}`.
- Tutor skills audited: `lc-tutor`, `korean-jit-reader`, `rust-jit-tutor`,
  `clrs-jit-tutor`, `dsa-jit-tutor` --- the parallel, unreconciled adaptive
  system identified in §10.
