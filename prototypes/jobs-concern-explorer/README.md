# Jobs concern explorer — frozen UI reference

**Reference prototype only.** This is the exact accepted client-side design from the fictional Jobs design study, not application/server implementation and not a proposal to ship this JavaScript, CSS or localStorage as production code. No package, routes, CI, dependencies or application are changed by adding this directory. The site source revision is 811a32765624442b196ac31ad7095bca6a1c5d00; some-ui base is 488a8937b91961c53e114139e92d20817de4cb3d. All sample people, employers, requests and actions are fictional; no external network calls or actual email/portal effects.

Open locally in a browser (or serve this directory as a static site):

```sh
python3 -m http.server 4173 --directory prototypes/jobs-concern-explorer
```

Then http://localhost:4173/ displays the accepted concern-first flow: progressive grouping, minimal job picker, four slides, stable pivot buckets, deadline cues, quiet expiry, saved drafts, and simulated cleanup/receipt states. The test controls are prototype scaffolding, not part of the final APK. Old A/B controls are removed. The production navigation remains Today, Scout, Record, Interview.

**Known deficits deliberately preserved:** static cross-assessment action template mistakenly shows an API coding task for the Larch design exercise; direct source links and attachments not wired; generic agent-ready states without a result artifact; incomplete source-specific scheduling, timing, reply target, and receipt data. The separate focus-group review in the owner's Drive is authoritative for these fix requirements. Do not mistake this frozen prototype for a finished implementation or copy its placeholder fixture logic wholesale. Reuse production modules and enforce the actual typed domain contracts. See DESIGN_HISTORY.md for the iterative design notes, with the *last* revision superseding prior prototypes.

`index.html`, `app.js`, and `styles.css` are byte-identical to the three published prototype assets. No reference asset contains real application records or API keys.
