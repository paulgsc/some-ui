# AMO Compliance & Extension Publishing Guide

> Applies to all extension workspaces under `extensions/`. Last updated: 2026-06.

This document is the authoritative reference for building, linting, signing, and publishing
extensions through the Mozilla Add-ons (AMO) pipeline. It exists because AMO review is
iterative and unforgiving: each sign cycle can surface a new policy violation, and fixing
one without understanding the others wastes cycles. The goal is **~99% first-pass confidence**
before any `sign:firefox` invocation.

---

## Table of Contents

1. [How AMO Reviews Unlisted Add-ons](#1-how-amo-reviews-unlisted-add-ons)
2. [The Footgun Taxonomy](#2-the-footgun-taxonomy)
3. [A — Blocking: Will Fail Review](#a--blocking-will-fail-review)
4. [B — Likely: Probable Flag on Next Cycle](#b--likely-probable-flag-on-next-cycle)
5. [C — Hygiene: Best Practice / Eventual Flag](#c--hygiene-best-practice--eventual-flag)
6. [Source Code Submission Requirements](#6-source-code-submission-requirements)
7. [Manifest Requirements by Version](#7-manifest-requirements-by-version)
8. [Permission Justification Reference](#8-permission-justification-reference)
9. [Content Security Policy](#9-content-security-policy)
10. [CI/CD Pipeline](#10-cicd-pipeline)
11. [Pre-Sign Checklist](#11-pre-sign-checklist)
12. [Appeal Process](#12-appeal-process)

---

## 1. How AMO Reviews Unlisted Add-ons

**"Unlisted" does not mean "unreviewed."**

When you call `web-ext sign --channel=unlisted`, your `.xpi` is uploaded to Mozilla's
infrastructure and an AMO add-on record is created. Mozilla can — and does — sweep uploaded
content at any time, listed or not. The two review scenarios you will encounter:

| Scenario       | Trigger            | Timeline                | Outcome if violation found        |
| -------------- | ------------------ | ----------------------- | --------------------------------- |
| Automated scan | Every upload       | Minutes                 | Instant disable or 30-day warning |
| Manual sweep   | Mozilla initiative | Days–weeks after upload | Immediate permanent disable       |

The 30-day warning (as in the source-missing email) gives you time to resubmit a compliant
version. A permanent disable (as in the deceptive-content email) requires an appeal. You can
receive both for the same version: the first email may be from a scan, the second from a human
reviewing the same build.

**Unlisted vs. listed differences relevant to compliance:**

- Source code upload is required for _both_ channels.
- Unlisted skips the public review queue but not policy enforcement.
- Unlisted add-ons can continue to be used by installed users even after disable (unlike listed).
- You have 6 months to appeal any enforcement action.

---

## 2. The Footgun Taxonomy

Issues are classified on the **ABC model**:

| Class | Meaning                                     | When it fires                                      |
| ----- | ------------------------------------------- | -------------------------------------------------- |
| **A** | Blocking — will fail AMO review             | Before or at submission; immediate action required |
| **B** | Likely — probable flag on next manual sweep | After submission; caught in 1–2 cycles             |
| **C** | Hygiene — best practice; eventual flag risk | Long-term; caught as policies tighten              |

Each footgun below includes: the AMO policy it maps to, a weight (1–5 severity), and the
affected extensions.

---

## A — Blocking: Will Fail Review

### A1 · Source Code Not Uploaded _(weight: 5)_

**Policy:** [Sources](https://extensionworkshop.com/documentation/publish/add-on-policies/#sources)

AMO requires that any extension containing compiled, minified, concatenated, or machine-generated
code be accompanied by a source archive and build instructions. A Vite + TypeScript build always
produces machine-generated output — every extension in this workspace is affected.

**What is required:**

- A `.zip` of the source tree (excluding `node_modules`, `dist`, `.env*`)
- A top-level `README` (or `README.build.md`) that describes, step by step, how to reproduce the
  exact `dist/` output from the source archive using only public package registries
- The archive must be uploaded via the AMO developer hub _source code upload field_ at sign time;
  `web-ext sign` does not do this automatically

**Affected:** All extensions (every workspace produces compiled output)

**See also:** [§6 Source Code Submission Requirements](#6-source-code-submission-requirements)

---

### A2 · Localhost Permissions in Production Manifest _(weight: 5)_

**Policy:** [Permissions](https://extensionworkshop.com/documentation/develop/request-the-right-permissions/)

Some manifests hardcode `http://localhost:3000/*` (or similar) as a host permission or
content-script match. AMO rejects these unconditionally: production add-ons must not request
access to `localhost`.

**Affected:** none. The only offender was `some-streak` (`http://localhost:3000/*` in
`permissions`), removed along with the rest of the graveyard workspaces. Retained as a rule to
check new manifests against, not an open finding.

**Fix:** Remove localhost entries entirely from production manifests. If needed for development,
gate them behind a separate `manifest.dev.json` that is never submitted.

---

### A3 · Manifest V2 (Deprecated) _(weight: 4)_

**Policy:** [MV2 Deprecation Timeline](https://extensionworkshop.com/documentation/develop/manifest-v3-migration-guide/)

Mozilla has deprecated MV2. New MV2 submissions are unlikely to pass review beyond 2025,
and existing MV2 add-ons will eventually be forced to migrate. Starting MV3 migration now
prevents a forced, rushed migration later.

**Affected:** `some-drama` — the last remaining MV2 manifest in the tree.

**Key MV3 changes required:**

- `background.scripts` → `background.scripts` (array form, Firefox) or service worker (Chrome)
- `browser_action` → `action`
- `web_accessible_resources` gains required `matches` array
- `host_permissions` moved out of `permissions`
- No `eval()`, no remote code (already required in MV2 but enforced more strictly)

---

### A4 · CI Auto-Sign on Main Merge _(weight: 4)_

This is a process control, not a code issue. Auto-signing on every push to `main` risks creating
a non-compliant AMO version that then triggers a disable or 30-day warning before a human ever
looks at the diff.

**Fix:** Gate signing behind either a manual `workflow_dispatch` trigger (extension-sign-manual.yml)
or a reviewed, human-merged release PR (extension-release.yml — see §10). Only reinstate either
path for an extension once a compliance audit confirms the build is clean.

**Status:** `suspender-ledger` has passed AMO review twice: 0.2.1 (approved 2026-08-26) and
0.3.0 (submitted 2026-10-11 by `extension-release.yml`, approved by Mozilla's add-on reviewers;
the signed 0.3.0 is the build in daily use). It is the one extension currently opted into
`extension-release.yml`'s automated release PR — see §10. Merging
that PR does not submit it: the run it starts waits for the owner to approve the `amo-release`
deployment (AMO1, §10 "Who approves a submission"). Before AMO1 the merge was the
approval, and an agent merging under the owner's login submitted 0.3.1 with no approval from
the owner (#1788). Every other extension in
this workspace remains manual-only (`extension-sign-manual.yml`, gated by the
`compliance_confirmed` checkbox) until its own A+B footguns are resolved and it's added to that
workflow's extension allowlist.

---

## B — Likely: Probable Flag on Next Cycle

### B1 · Overly Broad Host Permissions _(weight: 4)_

**Policy:** [Request only what you need](https://extensionworkshop.com/documentation/develop/request-the-right-permissions/#request-permissions-at-runtime)

`<all_urls>` and `*://*/*` are the broadest possible host permission. AMO reviewers scrutinize
these closely and may request narrowing or a written justification.

**Affected (MV2 `<all_urls>`):** `some-drama`
**Affected (MV3 `*://*/*` host_permissions):** `suspender-ledger`

For tab suspenders and content scripts that genuinely need all-URL access, a written justification
in "Notes to Reviewers" at sign time is required. For extensions that only need access to
specific sites, narrow the match pattern.

---

### B2 · Overly Broad web*accessible_resources *(weight: 3)\_

**Policy:** [web_accessible_resources security note](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/web_accessible_resources)

Resources declared in `web_accessible_resources` are accessible to any web page that matches
the declared patterns. Exposing `./*` (all assets) turns the extension's entire file system
into a fingerprinting surface and may raise a policy flag.

**Affected:** none. The only offender was `some-cycle` (`["./*", "icons/*"]`), removed along
with the rest of the graveyard workspaces, so this entry is retained as a rule to check new
extensions against, not an open finding.

**Fix:** List only the specific files actually embedded in page content (e.g. the suspend page,
a specific injected CSS), with narrowed `matches` arrays.

---

### B3 · Suspend Page Title/Favicon Reflection _(weight: 3)_

**Policy:** [Acceptable Use — Deceptive/misleading](https://www.mozilla.org/about/legal/acceptable-use/)

`suspender-ledger`'s `suspend.html` reflects the suspended tab's original title and favicon
verbatim onto the tab strip. To an AMO reviewer or classifier, a page at
`moz-extension://…/suspend.html` that presents another origin's identity is structurally
indistinguishable from phishing scaffolding. (This was the original block; the appeal succeeded,
but a future sweep could re-flag it.)

**Fix:**

- Prefix the document title: `[Suspended] ${originalTitle}` instead of `${originalTitle}`
- Overlay a small badge on the favicon rather than serving the site's exact icon verbatim

This keeps recognizability while making the suspended state visually unambiguous.

---

### B4 · Missing CSP in Extension HTML Surfaces _(weight: 3)_

**Policy:** [Content Security Policy](https://extensionworkshop.com/documentation/develop/content-security-policy/)

MV3 enforces a strict default CSP (`script-src 'self'`) for extension pages, but several
MV2 extensions and popup/options pages do not declare an explicit CSP. Without one, AMO
reviewers must infer what is permitted. Declaring an explicit, restrictive CSP signals
intentional security design.

**Required for all extension HTML pages (popup, options, suspend):**

```json
"content_security_policy": {
  "extension_pages": "script-src 'self'; object-src 'self'"
}
```

If WebAssembly is needed, add `'wasm-unsafe-eval'` and document the
justification in "Notes to Reviewers".

**Affected:** All extensions with HTML surfaces that lack explicit CSP declarations.

---

### B5 · lint:ext Not Uniformly Applied _(weight: 3)_

`web-ext lint` is the official validator that checks manifests, permissions, and packaging
against AMO's own rules. Currently only `suspender-ledger` has an explicit `lint:ext` script.
Other extensions rely on the CI verify step running `web-ext lint` against the built `dist/`,
but this is not enforced in local development.

**Fix:** Add `"lint:ext": "web-ext lint --source-dir dist --self-hosted"` to every extension's
`package.json`. Add it to the turbo pipeline so it runs before sign.

---

### B6 · wasm-unsafe-eval Without Documented Justification _(weight: 2)_

An extension that loads WebAssembly needs `script-src 'self' 'wasm-unsafe-eval'` in its CSP.
This keyword is an automatic red flag for AMO automated scanners. It is _permitted_ for
legitimate WASM use, but must be accompanied by a reviewer note explaining the necessity.

**Affected:** none. No extension loads WebAssembly today, so this entry is retained as a rule
to check new extensions against, not an open finding.

**Fix:** Add a `README.reviewer.md` or populate "Notes to Reviewers" in the AMO developer hub
explaining which WASM module is loaded and why it cannot use a pre-compiled binary.

---

## C — Hygiene: Best Practice / Eventual Flag

### C1 · data*collection_permissions Not Declared in All Manifests *(weight: 2)\_

Firefox MV3 supports `browser_specific_settings.gecko.data_collection_permissions`. Declaring
`"required": ["none"]` proactively signals that the extension collects nothing and suppresses
automated data-collection review flags. Currently only `suspender-ledger` declares this.

**Affected:** All MV3 extensions (after MV3 migration).

---

### C2 · No Security-Focused Lint Rules for Extensions _(weight: 2)_

General lint configs do not cover extension-specific attack surfaces. Security rules that
should be enforced across all extension workspaces:

| Rule                                               | Rationale                                  |
| -------------------------------------------------- | ------------------------------------------ |
| No `eval()` / `new Function()`                     | Remote code execution; immediate AMO block |
| No `document.write()`                              | XSS vector in content scripts              |
| No hardcoded `http://` URLs in source              | Plaintext network requests                 |
| No `chrome.tabs.executeScript` with inline strings | Code injection                             |
| Require `browser.*` not `chrome.*`                 | Cross-browser compatibility                |

---

### C3 · No Explicit gecko.id in Some Manifests _(weight: 2)_

AMO requires a stable `browser_specific_settings.gecko.id` across versions. If this changes,
AMO treats the upload as a new extension and loses update history. Verify that every extension
declares a stable, unique ID and that it is never auto-generated by the build.

---

### C4 · MPL-2.0 License Header Coverage _(weight: 1)_

`suspender-ledger` enforces MPL-2.0 headers on ported files via `check:headers`. No other
extension enforces license header consistency. For OSS compliance, this should be workspace-wide.

---

### C5 · AMO Submission Checklist Not Templated Across Extensions _(weight: 1)_

`suspender-ledger` has an AMO checklist in its README. Other extensions do not. A shared
checklist (as a GitHub PR template or turbo task) would catch compliance regressions before
sign.

---

## 6. Source Code Submission Requirements

This is the most common AMO block for compile-to-JS extensions. The requirements:

### What AMO needs

1. **Source archive** — a `.zip` containing the complete source tree, reproducible to the
   exact same `dist/` output when built on a clean machine
2. **Build instructions** — either in a top-level `README` inside the archive or in the
   "Notes to Reviewers" field in the AMO developer hub
3. **All dependencies resolvable** — either bundled in the archive or downloadable via
   `npm`/`pnpm`/`yarn` from public registries (no private registries, no local paths)

### What the archive must contain

```
source.zip
├── extensions/<name>/     ← the extension workspace
│   ├── src/
│   ├── public/
│   ├── package.json
│   ├── vite.config.firefox.ts
│   └── tsconfig.json
├── extensions/common/     ← shared Vite config (required dependency)
├── packages/              ← any workspace packages consumed at build time
├── package.json           ← root workspace manifest
├── pnpm-lock.yaml         ← exact lockfile (required for reproducibility)
├── pnpm-workspace.yaml
└── README.build.md        ← build instructions (see below)
```

### README.build.md template

````markdown
# Build Instructions for AMO Review

## Prerequisites

- Node.js 20+
- pnpm 9+

## Steps

```sh
pnpm install --frozen-lockfile
pnpm -F @some-extension/<name> build:firefox
```

The compiled extension will be in `extensions/<name>/dist/`.
The submitted `.xpi` was built from commit `<git-sha>` on <date>.

## Verification

The `dist/manifest.json` version must match the submitted add-on version.
All JS files in `dist/` are produced by Vite from TypeScript sources in `src/`.
No remote code is fetched at runtime.
````

### How to generate the archive in CI

Add a `package:source` script to each extension's `package.json`:

```json
"package:source": "bash ../scripts/package-source.sh"
```

[`package-source.sh`](../scripts/package-source.sh) says what the archive holds, and
`check-source-archive.sh` beside it builds the extension from that archive by its README's steps.
This produces a deterministic archive from the git tree (no node_modules, no dist).

---

## 7. Manifest Requirements by Version

### MV3 Manifest Checklist

```json
{
  "manifest_version": 3,
  "name": "...",
  "version": "x.y.z",
  "description": "Clear, accurate description of what the extension does.",

  "permissions": ["storage", "tabs"],
  "host_permissions": ["*://*/*"],

  "background": {
    "scripts": ["worker.js"]
  },

  "content_security_policy": {
    "extension_pages": "script-src 'self'; object-src 'self'"
  },

  "web_accessible_resources": [
    {
      "resources": ["specific-file.html"],
      "matches": ["*://*/*"]
    }
  ],

  "browser_specific_settings": {
    "gecko": {
      "id": "extension-name@yourdomain.com",
      "strict_min_version": "115.0",
      "data_collection_permissions": {
        "required": ["none"]
      }
    }
  }
}
```

**Non-negotiable MV3 rules:**

- No `eval()` anywhere in extension pages or background scripts
- No remotely-hosted scripts (no CDN URLs in `<script src>`)
- `web_accessible_resources` must include `matches` array
- Background is `scripts` array (Firefox) not `service_worker` (Chrome)

### MV2 → MV3 Migration Quick Reference

| MV2                                       | MV3                                                                              |
| ----------------------------------------- | -------------------------------------------------------------------------------- |
| `manifest_version: 2`                     | `manifest_version: 3`                                                            |
| `background.scripts`                      | `background.scripts` (Firefox)                                                   |
| `browser_action`                          | `action`                                                                         |
| `permissions: ["<all_urls>"]`             | `host_permissions: ["*://*/*"]`                                                  |
| `web_accessible_resources: ["file.js"]`   | `web_accessible_resources: [{"resources": ["file.js"], "matches": ["*://*/*"]}]` |
| `content_security_policy: "..."` (string) | `content_security_policy: {"extension_pages": "..."}` (object)                   |

---

## 8. Permission Justification Reference

When broad permissions are unavoidable, include this in "Notes to Reviewers" at AMO sign time:

| Permission               | Required justification                                                                                                                          |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `<all_urls>` / `*://*/*` | Extension must operate on every URL the user visits (e.g. tab manager, content filter). Cannot be narrowed without breaking core functionality. |
| `tabs`                   | Required to read tab URLs/titles for suspension/tracking logic. Not used to send tab data off-device.                                           |
| `scripting`              | Required to inject content scripts dynamically (MV3). Only injects to tabs matching declared host permissions.                                  |
| `storage`                | Stores user preferences locally. No sync to external servers.                                                                                   |
| `notifications`          | Notifies user of suspension events. User-initiated; no remote triggers.                                                                         |

---

## 9. Content Security Policy

### Extension pages (popup, options, suspend page)

Minimum safe CSP for all extension HTML pages:

```
script-src 'self'; object-src 'self'
```

Do not use:

- `'unsafe-inline'` — allows inline `<script>` tags (XSS risk; AMO flag)
- `'unsafe-eval'` — allows `eval()` (code injection; immediate AMO block)
- External origins (e.g. `https://cdn.example.com`) — remote code; immediate AMO block

### WebAssembly (no extension today)

```
script-src 'self' 'wasm-unsafe-eval'; object-src 'self'
```

Must be documented in "Notes to Reviewers" with the specific WASM module named and its
provenance explained.

### Content scripts

Content scripts run in the page's CSP, not the extension's. They cannot load additional
scripts from AMO-managed resources without declaring them in `web_accessible_resources`.

---

## 10. CI/CD Pipeline

### Verification (every extension, every push/PR)

```
push to main / PR
└── extension-detect (discovers changed extensions)
    └── extension-verify (per changed extension)
        ├── typecheck
        ├── lint (Oxlint + check:headers)
        ├── test
        ├── build:firefox
        └── web-ext lint (extensions/scripts/web-ext-lint-gate.mjs: warnings as errors,
            less the data_collection_permissions min-version pair)
```

### Signing — two paths, both behind the owner's approval

**Manual (`extension-sign-manual.yml`)** — any extension, `workflow_dispatch` only, hard-gated by
the `compliance_confirmed` checkbox confirming §11's pre-sign checklist, then the owner's
`amo-release` approval like every other run that signs (AMO1).

**Automated release PR (`extension-release.yml`)** — opted-in extensions only (currently just
`suspender-ledger`; see A4's Status note above for what "opted in" requires):

```
push to main that can change the extension's build
└── detect: not a release commit -> release-pr
    └── rebuild the extension from main, as the sign job will
        amo-release.mjs prepare: compare with release/release.json at the newest
        <name>@<version> tag (the last release AMO took)
        ├── same content digest (lint/types/lockfile only) -> close any release PR, stop
        └── different -> release/evidence.md + a release PR with:
              the manifest surface table, built-file changes, commits since the release
              ├── release/notes.md names this build's digest and an allowed version
              │     -> bump package.json + manifest + CHANGELOG.md, rebuild,
              │        write release.json (every dist/ file's SHA-256 + the exact AMO payload),
              │        PR ready for review, its body showing both AMO fields verbatim
              └── no notes, or stale ones -> PR stays a draft saying why;
                    /amo-release-notes (a Claude Code skill) writes notes.md and
                    pushes it to the branch, which re-runs this job
squash-merge of the release PR
└── detect: release commit on main -> build-workspace, then _extension-sign.yml
      ├── approve: waits for the owner to approve the `amo-release` deployment (AMO1)
      ├── amo-release.mjs sign: refuse unless every dist/ file matches release.json,
      │   then write amo-metadata.json from release.json's payload (nothing regenerated)
      ├── _extension-sign.yml: web-ext sign --amo-metadata ... --upload-source-code ...
      └── tag: <name>@<version> on the release commit, the next release's baseline
```

"Notes for reviewers" is the agent's prose plus a generated tail: the comparison of every
permission, the host list, content scripts, CSP, web-accessible resources, data collection and
built files against the last release. Every "unchanged" in it is computed from the two builds,
never asserted. The stable reviewer facts (what the extension does, why each permission) live in
the extension's `amo-notes.md`, which the source archive carries and the notes point to.

### Who approves a submission

The owner, and nobody else: "Extension releases to Mozilla … must only be approved by me"
(owner, 2026-11-11). Merging a release PR is not that approval. Agents merge PRs under the
owner's GitHub login, so a merge cannot say who decided; the 0.3.1 submission on 2026-11-04
went out that way.

**AMO1** (promise, held by `pnpm check:workflows`, rule `findAmoViolations` in
`packages/eslint/src/workflow-guards.ts`):

- _Claim:_ a run reaches addons.mozilla.org only after the owner approves its `amo-release`
  deployment.
- _Family:_ every trigger that can start a submission: a push of a release commit to `main`
  (a merged release PR), a `publish_only` dispatch, `extension-sign-manual.yml`, and any
  workflow or composite action added later that names the AMO credentials, `web-ext sign` or
  every secret at once; inside `_extension-sign.yml`, every job that reaches a secret, with the
  approval job missing, aimed at another environment, or not needed, with an `if:` that would
  run it after a refusal, or written in a shape the check can't read; and a secret named outside
  its jobs, where all of them could read it.
- _Proof:_ `_extension-sign.yml` is the only file that may name `AMO_JWT_*`, `AMO_UPLOAD_*`,
  `web-ext sign` or `toJSON(secrets)`, and each of its jobs that names a secret or `web-ext`
  needs the job that calls `_environment-approval.yml` with `environment: amo-release` and has no
  `if:` of its own. That job
  fails when the environment has no required reviewer, so a deleted or unprotected environment
  stops the run instead of letting it through. The check's tests enumerate the family.
- _Tolerance:_ a run uses the workflow files of the commit it is dispatched on, and the credentials
  are the repository's. So a dispatch on a branch cut before AMO1 (a `publish_only` of an older
  release commit, or the manual workflow) still signs with no approval: never dispatch either on
  one. The check doesn't read `_environment-approval.yml` itself, so a change that weakens that
  file is review's to catch. And who the required reviewer is lives in Settings → Environments → `amo-release`, a
  repo setting no check here reads beyond "at least one". It must be the owner alone. The gate
  also assumes no agent can approve a deployment. The GitHub tools agents have here cannot, but
  the owner's token in another tool could; an agent never approves `amo-release`.

A `publish_only` retry is dispatched on a branch at the release commit (never a tag) and refuses any other
commit on `main`.

Extending the automated path to another extension once its own A+B footguns are resolved: add it
to `extension-release.yml`'s `EXTENSION_NAME`/allowlist (currently hardcoded to one extension —
see the workflow's header comment for why it isn't a matrix yet), and bootstrap its
`release/release.json` from a rebuild of its currently-published version (`amo-release.mjs sign`
skips any extension without one, so this is opt-in per extension, not a workspace-wide switch).

### Secrets required

| Secret           | Description          |
| ---------------- | -------------------- |
| `AMO_JWT_ISSUER` | AMO API key (issuer) |
| `AMO_JWT_SECRET` | AMO API secret       |

Never commit these to the repository. Rotate if leaked. Keep them as secrets of the repository,
where they are: `_extension-sign.yml` takes them from its caller, and its `sign` job runs in no
Environment, so it could not read them as secrets of `amo-release`. The approval holds the job that
uses them, not the secrets themselves.

---

## 11. Pre-Sign Checklist

Run through this before every `sign:firefox` invocation. All items must pass.

### Build integrity

- [ ] `pnpm -F @some-extension/<name> build:firefox` exits 0
- [ ] `dist/worker.js` is a single flat file — no `import`/`import()` statements
- [ ] `dist/manifest.json` version matches the intended AMO version
- [ ] `dist/manifest.json` has a stable `gecko.id` (unchanged from previous versions)

### Lint

- [ ] `pnpm -F @some-extension/<name> lint:js` exits 0
- [ ] `pnpm -F @some-extension/<name> typecheck` exits 0
- [ ] `pnpm -F @some-extension/<name> lint:ext` reports 0 errors AND 0 warnings
- [ ] `pnpm -F @some-extension/<name> test` exits 0

### Source archive

- [ ] `artifacts/source-<version>.zip` generated from `git archive`
- [ ] `README.build.md` inside archive describes exact build steps
- [ ] Build is reproducible: clean machine can produce byte-identical `dist/` from archive

### Manifest

- [ ] No `localhost` in host_permissions or content_script matches
- [ ] No externally-hosted script URLs
- [ ] Explicit `content_security_policy` declared for all HTML surfaces
- [ ] `data_collection_permissions: {"required": ["none"]}` present (MV3)
- [ ] `web_accessible_resources` entries are minimal and specific

### AMO developer hub

- [ ] Source archive uploaded to the version page before or at sign time
- [ ] "Notes to Reviewers" populated (explain broad permissions, WASM if applicable)

---

## 12. Appeal Process

If an enforcement action is received:

1. **Read the email carefully** — the "Sources missing" 30-day warning and the "Deceptive content"
   permanent disable have different remediation paths.
2. **For 30-day warnings:** fix the violation and resubmit within 30 days. A new version
   supersedes the blocked one; no appeal required.
3. **For permanent disables:** use the appeal link in the email (valid for 6 months). State:
   - What the extension does (plainly, one paragraph)
   - Why the flagged behavior is not actually a violation
   - What you are willing to change if given guidance
4. **Keep appeals factual and specific.** Mention the actual code (file names, functions).
   Generic template appeals receive slower, less useful responses.
5. **Reference:** `[ref:xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx]` in subject line of every reply.

### Our history

| Date    | Event                                                                        | Ref                                    |
| ------- | ---------------------------------------------------------------------------- | -------------------------------------- |
| 2026-06 | Permanent disable — "Deceptive/misleading" (title/favicon reflection)        | `34e3f4df-3042-4672-9502-9096e9095ef6` |
| 2026-06 | Appeal succeeded — reinstated v0.1.0                                         | `c05f4fe5-f16d-433d-8e15-f39dead5c4f3` |
| 2026-06 | 30-day warning — "Sources missing" (no source archive uploaded at sign time) | pending                                |

The source-missing warning is the current live item. A compliant resubmission with a source
archive resolves it without an appeal.
