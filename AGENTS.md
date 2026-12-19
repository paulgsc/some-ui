# AGENTS.md

Conventions for this repository live in `CLAUDE.md`, and review rules in `REVIEW.md`. Both
apply to any agent working here, not only Claude.

## Review guidelines

- **Declared invariants: check the falsifier, then stop.** Some rules here cannot be
  enforced by lint, types or tests, so they are declared as invariants with an ID (e.g.
  `L3`) and four parts: Claim, Falsified by, Scope, Why not enforced (format:
  `CLAUDE.md`, "Gray-area invariants: declare them falsifiable"). The sets: L1–L8 in
  `extensions/common/GOOD_CITIZEN.md`, A1–A4 in `packages/some-vite-config/AUDIENCES.md`,
  LP1–LP3 in `extensions/some-drama/README.md`, R1, F1 and FT2 in `docs/monorepo-boundaries.md`.
  For a hunk inside an invariant's Scope, evaluate only its **Falsified by** line, against
  the hunk, the file it changes (after the diff), and any files that line names:
  - **nothing matches:** no comment, and no search of other states or call paths for a
    violation elsewhere;
  - **it matches:** one finding citing the ID and the lines. Invariants marked "not
    reviewable" are never flagged.
- **Reviewing a change that declares or edits an invariant:** `pnpm check:policy-docs` already fails a
  missing part, a reused ID and a dropped one; do not re-check those. Flag it if it has a part
  that is there in name only, a falsifier that can't be decided from the hunk and the file it
  changes, or that covers only additions (missing a deletion, rename or move that also breaks
  the claim), covers something a lint rule, type or test could enforce without saying why that
  fails, is false on the code in the same change, or gives an ID already in use a different claim.
- **Second implementations and code left behind are blocking findings.** Flag two
  copies of the same code added in one diff; an added module, component, hook or helper
  whose job existing code already does (search `packages/ui/shared`, `packages/core-utils`,
  `packages/react-hooks` and sibling workspaces first, and cite the existing path); and old code or tests a change
  replaced but kept. No finding when the PR body's **Superseded** section names the
  existing code and says why both must exist.
- **Change kind: a defect PR proves its claim.** Every commit but a merge or revert
  carries `Change-Kind: story` or `Change-Kind: defect`; the commit that declares or amends
  a promise adds `Promise:`, a defect adds `Relates:` where it applies, and a defect's
  promise commit adds `Siblings:`, the family it checked.
  Blocking when a `story` PR's purpose is a failure its story already covered (or a
  `defect` sits inside a promise's Tolerance); a `defect` PR declares no promise (ID,
  Claim, Family, Proof, and a `Promise:` trailer) or names only the reported case as its
  family; its proof misses a
  dimension of the family it names; its failing state lies in a declared promise's family
  or scope, or turns on a dimension that family names, with no `Relates:` naming it; or it
  does not say which check could have caught the failure; or its `Siblings:` line leaves
  out, or says `none` past, a place that shares the failing mechanism. Ask a `story` PR to prove nothing. Issues are labelled `kind:story` or
  `kind:defect` the same way.
- **The phone is Android only.** No finding that reproduces only on iOS, iPadOS or
  Safari. A hunk that adds code, a test, a fallback or a comment for them is blocking.
  `pnpm check:android-only` already fails the tokens `CLAUDE.md` lists; what stays is anything
  they do not reach (another spelling, a prose file, any other line that exists for them).
- **The assurance ledger says what the code does.** `pnpm check:assurance` already holds
  the ledger's shape, proofs, issues, route coverage, the registry's names and its ratchet.
  Blocking: a `holds` whose proof does not reach its requirement, or a conclusion that drops its evidence's boundary; a
  hunk that removes or renames what a proof or watch names, or changes what a requirement
  describes, with the ledger unchanged; an amendment whose decision is not the owner's; a
  route module listed as synchronous whose caller does not see the outcome in the answer; a
  registry entry that no longer says what runs (a new async process inside a crosscutting
  family, a new ownership boundary with no segment, a live signal or check whose ref no
  longer does what it claims).
- **New machinery comes after a reach.** A PR that starts machinery of its own (the
  list under "When a reach is owed" in `CLAUDE.md`) with no reach call named
  by it or its epic, and no reason given that none was owed, gets a non-blocking finding
  naming the machinery, as does a reach call that chose to build with no part of its own named
  or no evidence of a pain point linked. Changes to an existing surface never do.
- **One job per file, one job per process.** A hunk that gives an existing process,
  service, file or module a second job (work with a lifetime, schedule or failure mode of its
  own in another's start, request path or loop, or an unrelated concern in a file) is a
  finding: blocking when the PR does not name the job and give, as a call, why it cannot run on
  its own; non-blocking otherwise, naming the job. A change that adds to a file already holding
  several jobs, without splitting it or saying why not, is non-blocking. A change that splits a
  job out never draws it.

Full text: `REVIEW.md`.
