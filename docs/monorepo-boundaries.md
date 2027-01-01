# The package/adapter boundary

The rule, in one line: **`packages/` holds logic that would still make sense
if the framework changed; `apps/` holds the wiring that makes it run in this
one.**

This is the third of three standing documents about shared code, and the one
that answers "where does this module live?":

| Document                                                                            | Answers                                                       |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| [`packages/README.md`](../packages/README.md)                                       | _How_ do I scaffold a leaf workspace?                         |
| [`packages/SHARED_WORKSPACE_DOCTRINE.md`](../packages/SHARED_WORKSPACE_DOCTRINE.md) | _Should_ this export be shared at all? (blast radius)         |
| this one                                                                            | Is this module app glue, or is it a package hiding in an app? |

It exists because there was no such document, and that absence is why the
drift in #754 went unnoticed rather than being caught at review: two modules
under `apps/www/src/lib/` were already framework-agnostic, already fanned out
to six or more consumers each, and already packages in every way except the
boundary.

## What each side is

**A package** is framework-agnostic, composable business logic. Zero React
imports, zero router imports, zero `@/` path aliases. It is testable in a
`node` vitest environment - and that is a checkable property, not a vibe: if
the tests need `jsdom`, it is probably not one.

**An adapter** is thin framework wiring: the hook that subscribes a component
to a store, the provider that mounts a session, the route file that reads a
search param and hands it to a composer. Adapters are allowed to be
app-specific, allowed to know about `@tanstack/react-router`, and allowed to
be the only consumer of what they wrap.

Positive examples already in the repo, all of which predate this document:

- `packages/ui/wireframes/src/lib/` owns the layout-tree engine (`LayoutNode`,
  `applyIntent`), pure and property-tested; `apps/www`'s
  `use-live-layout-editor.ts` imports the type and one function.
- `packages/ui/honeycomb` is a thin React shell over the separately-published
  `@some-ui/hangul-game-core` wasm crate.

## The threshold: when a module under `apps/` should be hoisted

Hoist when **all four** hold. Fewer than four is a note in review, not a
migration.

1. **It is already pure.** No React, no router, no `@/` imports. If it is not,
   the work is to separate the pure part first - and that separation is often
   the whole win, with no hoist needed after it.
2. **It has real fan-out.** Three or more independent consumers, or one
   consumer in a different feature folder. One consumer in its own folder is
   not shared code; it is a file.
3. **It is big enough to be worth a boundary.** Roughly 150 lines or more
   including tests. Below that, the package's own config outweighs it.
4. **Its concern has a name.** "The activity catalogue", "the tenant
   repository layer". If naming the package means listing what is in it, the
   grouping is not real yet.

The counter-principle matters just as much: **do not hoist app glue.**
`use-live-layout-editor.ts` (173 lines) fails test 1 - it genuinely mixes
pure tree logic with session-mutation orchestration - and hoisting it would
move app decisions into a package where they do not belong. `live-player.tsx`
and `session-viewport.tsx` are the same. Over-hoisting is a real failure
mode, and the Doctrine's blast-radius argument is the reason: a shared export
is a promise to every consumer, paid on every future edit.

## The rule that has no threshold

**A feature folder must not import from a sibling feature folder's internal
modules.** `components/player/*` importing from `components/composer/utils`
is not a size question; it is a wrong edge, whatever the LOC. Either the
thing is shared - in which case it belongs in a package or a shared module,
and the fix is to move it - or it is not, in which case the reach is a bug.

This one is worth stating separately because it is the failure that _looks_
harmless. It costs nothing at the moment it is written and shows up later as
"why does deleting a composer file break the player?".

## Worked example: `@some-ui/activity-catalog` (#754, #852)

`apps/www/src/lib/activity-catalog/` scored the threshold cleanly: pure (no
React), fanned out to the composer, the player, the tenant repository and six
route files, ~450 lines with tests, and a nameable concern. It is now
`packages/activity-catalog`.

The hoist was done alongside #852, which needed to add ranking, fuzzy search
and fixtures to the same module - which is the useful signal to take from it.
The moment a module starts growing _new pure logic_ is the cheapest moment to
draw its boundary, and the most expensive moment to keep putting it off.

Three edges moved with it, each one an instance of a rule above:

- `summarizeConfig` moved out of `components/composer/utils` because the
  player and the sessions route were importing it from there - the wrong-edge
  rule, not the threshold.
- `AudioChannelId` moved _into_ the catalogue, because activities are where
  channels are declared and `lib/audio-preferences` is where they are
  consumed. Two modules cannot both own a vocabulary.
- `useEditModeHotkey` went to the shared utils workspace instead of a new
  package: 42 lines of `useState` plus a window listener is a hook, not a
  concern, and test 3 says so. With one consumer, it has since moved back to
  `apps/www/src/hooks`.

## Inside a React package: the component is not the coordinator

The same line runs through a `packages/ui/*` workspace, which is React by
definition. Its purity test above runs in `jsdom` and so cannot fail, and that
is how the line got crossed without anything noticing.

**React projects state and turns gestures into intents. It does not
coordinate the application.** Owning an external resource (a microphone, an
`Audio`, a socket, a database handle), sequencing I/O, and deciding which of
two racing results wins all belong to a module that would survive deleting
React. If proving the feature correct needs reasoning about renders,
dependency arrays, refs or unmount, React has become the coordination
substrate. The litmus: delete the component, and the orchestration should
still be there.

The shape, for a feature that holds anything external with an async
lifetime:

- **One state union** in `lib/`, with a pure `step(state, event)` returning
  the next state and the effects to run. Tested in `node`. States that must
  not coexist (recording and playing, say) are arms of one union, so the
  combination cannot be written down.
- **A runtime** beside it, plain TypeScript over ports (the store, the
  recorder, the clock). It owns the handles, runs the effects, decides which
  late result is stale, and has a `dispose()`.
- **A port translates.** What crosses it is ours: an adapter turns the
  platform's values (its tags, ids, booleans, errors) into this package's
  closed types, and nothing past it branches on a raw platform string or a
  collapsed flag. A translation that collapses states (to a boolean, to
  `null`) says so where it happens. `@some-ui/speech` is the example: a
  line's language is `"korean" | "english"`, a platform's tag is read only by
  `spokenLanguageOf` in an adapter or its transport, and voice availability
  is four states, not a boolean, so "still loading" never reads as "missing".
  A port whose platform answers asynchronously (a native plugin, a
  permission prompt) waits through `callForeign`: see F1 below.
- **The component** reads a snapshot (`useSyncExternalStore`) and dispatches
  events. A hook that subscribes, or an effect that forwards
  `visibilitychange` as an event, is wiring. What the event _means_ is the
  machine's.

Topik is the model: `core/session-machine` and `core/effect-executor`, with
`adapter/hooks/use-session` as the wiring. The symptoms of the other shape
are recognisable: a request or turn counter in a `useRef`, a resource handle
in a `useRef`, a `mountedRef`, several `useState`s that only make sense
together, and a comment explaining which continuation still owns what.
`packages/ui/lesson-crm` has them, and so did the soundbites page in #1636,
where 8 of 11 review findings across 7 rounds were races in exactly that
coordination, each fixed by one more local guard.

> **R1: A React module that coordinates async work says why, in the
> allowlist.**
>
> - _Claim:_ every entry in `scripts/react-coordination.allowlist` outside
>   its `Grandfathered:` group sits under a `Coordination:` line that names
>   the external work the module awaits and why that sequencing cannot live in
>   a runtime outside React; and no count in the `Grandfathered:` group is
>   higher than on `main`.
> - _Falsified by_ an allowlist hunk that adds an entry, or raises a count,
>   inside the `Grandfathered:` group; that adds an entry or raises a count
>   under a `Coordination:` line naming no external work or no reason it stays
>   in React ("needs await" and "async handler" are not reasons); or that
>   deletes or rewords a `Coordination:` line, or splits a group, so an entry
>   loses its reason. Also by a hunk to
>   `packages/eslint/src/react-coordination.ts`,
>   `packages/eslint/src/site-count.ts` (its scope and allowlist parsing),
>   `scripts/check-react-coordination.ts`, the root `lint` script or pr.yml's
>   `guards` job (and its entry in CI Gate's `needs`, which
>   `allowed-skips` must not list) that narrows what is counted or stops it
>   running: a path excluded, a kind of site dropped, a step removed, the
>   `--base` comparison or the full-history checkout that brings the base
>   dropped, a file deleted or renamed.
> - _Scope:_ `scripts/react-coordination.allowlist` and the files named
>   above.
> - _Why not enforced:_ the count is. `pnpm check:react-coordination` fails
>   any React module whose `await`, `for await`, `.then`, `.catch` and
>   `.finally` sites are not listed at exactly that number, in either
>   direction. A React module is a `.jsx`/`.tsx` file, a module whose ES
>   `import` or `export … from` names a React library (`react`, `react-dom`,
>   or a binding such as `@tanstack/react-query`), or one that declares or
>   calls a hook by the `use` + capital convention (`function useX`, a
>   variable declared `useX` with `const`, `let` or `var`, `useX()`,
>   `Namespace.useX()`), so a custom hook counts too. That syntax is the whole
>   classification. A hook renamed away from the convention, or called through
>   a lowercase object, is not counted, and is a rules-of-hooks naming problem
>   for review, not a gap in R1. Nor is CommonJS `require("react")`, which
>   nothing in scope uses. Whether those sites make the component the
>   coordinator is not decidable. Lint sees one awaited submit and nine
>   interleaved awaits over a microphone, a store and an `Audio` as the same
>   construct. Types do not help, because the problem is how hooks compose,
>   not any one signature. Tests pass either way, because behaviour is the
>   same and only the race surface differs. So the check never judges. It
>   turns every change in how much a React module coordinates into a line in
>   the diff, and that line is where this falsifier is applied, as with RS1's
>   fingerprint and the Rust side's `scripts/check-mutation-boundary.sh`.
>   "Grandfathered counts never rise" is checked too: the same run compares
>   the `Grandfathered:` group with the base branch's allowlist
>   (`findGrandfatherGrowth` in `site-count.ts`; pr.yml passes `--base`), and
>   fails an entry that joins it or a count that rises.
>
> True when declared: all 56 entries are in the `Grandfathered:` group, and
> the check passes on the tree that declares R1.

What the count does not see, so a reviewer should not expect it to: a
fire-and-forget call (`void save()`), which looks the same as a `void
navigate(...)`, and state that is coordination without awaiting anything,
such as a ref that holds a handle. Those surface as review findings instead,
and `.claude/skills/steward/SKILL.md` says what a cluster of them means.

The runtime's snapshot tells its readers of a change through one owner,
`createListeners()` (`@some-ui/core-utils`, `packages/core-utils/src/lib/listeners.ts`):
`subscribe: listeners.add`, and `listeners.notify()` after each change. It
tells every listener even when one throws, and reads the set once per change.
A store that writes its own `new Set<() => void>()` is a second
implementation of that: 109 of them, by SN1's count, had accumulated by
2026-11-29 (#2112 counted 43 a month before). Three moved onto the owner as
SN1 landed; 106 are left as debt.

> **SN1: a hand-written listener set says why it is not `createListeners`.**
>
> - _Claim:_ every entry in `scripts/listener-sets.allowlist` outside its
>   `Owner:` and `Grandfathered:` groups sits under an `Apart:` line that
>   gives a reason its file cannot depend on `@some-ui/core-utils` (it bundles
>   on its own, or sits below core-utils in the build graph), and its
>   workspace's own `package.json` does not declare `@some-ui/core-utils`;
>   the `Owner:` group
>   lists only `packages/core-utils/src/lib/listeners.ts`; and no count in
>   the `Grandfathered:` group is higher than on `main`.
> - _Falsified by_ an allowlist hunk that adds an entry, or raises a count,
>   inside the `Grandfathered:` group; that adds an entry, or raises a count,
>   under an `Apart:` line that names no reason, or one whose file's
>   workspace `package.json` (the nearest one above the file, which this
>   falsifier names) declares `@some-ui/core-utils` in any of its dependency fields
>   (`dependencies`, `devDependencies`, `peerDependencies` or
>   `optionalDependencies`); that puts any path but
>   `packages/core-utils/src/lib/listeners.ts` in any group headed `Owner:`; or
>   that rewords or deletes an `Apart:` line, or splits a group, so an entry
>   loses its reason. Also by a `package.json` hunk that gives the workspace
>   of a file listed under `Apart:` a dependency on `@some-ui/core-utils`
>   while the entry stays, or that adds, removes or moves a `package.json`
>   so that the nearest one above such a file becomes one that declares it. Also by a
>   hunk to `packages/eslint/src/listener-sets.ts`,
>   `packages/eslint/src/site-count.ts` (its scope and allowlist parsing),
>   `scripts/check-listener-sets.ts`, the root `lint` script or pr.yml's
>   `guards` job (and its entry in CI Gate's `needs`, which `allowed-skips`
>   must not list) that narrows what is counted or stops it running: a path
>   excluded, a kind of site dropped, a reason label added, the allowlist
>   moved, a step removed, the `--base` comparison or the full-history
>   checkout that brings the base dropped, a file deleted or renamed.
> - _Scope:_ `scripts/listener-sets.allowlist` and the files named above.
> - _Why not enforced:_ the count is. `pnpm check:listener-sets` fails any
>   file whose `new Set<() => void>()` sites are not listed at exactly that
>   number, and a `Grandfathered:` entry that joins or rises
>   (`findGrandfatherGrowth`, as for R1). Whether an `Apart:` reason is true,
>   such as a workspace that could take the dependency, directly or through
>   another workspace, is a reading of the whole build graph that no hunk
>   decides, so it is outside this claim and stays with review of the
>   `Apart:` line. A lint rule was ruled out: 106 existing sites would each
>   need a disable, and a disable says nothing a count line does not.
>
> True when declared: the owner is the only `Owner:` entry, the other 98
> files (106 sets) are all `Grandfathered:`, no entry is `Apart:`, and the
> check passes on the tree that declares SN1.

What the count does not see (a set typed through an alias, an untyped
`new Set()`, an array or `Map` of listeners, a listener that takes an
argument) is in `listener-sets.ts`'s header, and stays with review.

## Patterns: whole flows, one closed set of options

A design system has three tiers: **tokens** (colour, type, spacing, radius:
`@some-ui/styles`), **components** (a button, a sheet: `packages/ui/shared`'s
`components/ui`), and **patterns**, whole flows a person goes through. shadcn
gives the component tier a closed, typed set of options (`cva` variants): a
screen picks `variant: "outline"` and never restyles a copy. A pattern does the
same for a flow, and is four things:

1. **A pure machine**: a state union and a step, with a runtime over ports, in
   a package with no React (the shape in the section above).
2. **Its parts**: the components the flow needs, in
   `packages/ui/shared/src/components/patterns/<name>`. They render a pure
   projection of the machine's snapshot and dispatch its intents, as a Zag.js
   `connect` maps a machine onto markup; they decide nothing.
3. **Its words**: one pure table in the person's terms, tested for them
   (CLAUDE.md, "State in the person's terms"). A screen adds its item's words
   around the parts, never its own copy of a line the pattern says.
4. **A closed options type**: the only way a screen may make it differ.

A screen chooses options; it never redraws a part. A need outside the options
becomes a new option in the pattern, added in the pull request that needs it
with the case it serves, never a fork in the screen. An option no part honours
yet is not added ahead of its case.

| Pattern                                                                                          | Machine and words                                                                                                                           | Parts                                                                                                                                                                                                                                                                                                                                          | Options                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Take**: record, see where it's kept, hear it, redo it, let it go                               | `@some-ui/voice-capture`: `takePattern`, `takeItemView`, `TAKE_WORDS` (on the take kit)                                                     | `TakeButton`, `TakeRow` (with an `extra` slot for a screen's own action on a take), `TakeRows` (an item's rows, for a screen whose button sits apart from its list), `TakeItem` (a view and taps, for a screen whose machine stands between), `TakeList`; tests on `@some-ui/voice-capture/testing`'s simulated microphone and scenario family | `TakePatternOptions`: `takes` (one, or many up to a max that refuses the next or makes room for it), `limits`, `redo: "supersede"` (D2), `letGo: "set-aside"` (D3), `play` (each or latest), `clock` (the time run, or the time left), `send` (at once, or `on-confirm`: each take waits on the phone until the screen sends its item, and Delete of one that never left is for good; Studio's idea, ST26) |
| **Turn**: say something, see the words that came back, say whether that's what you meant (TALK1) | `@some-ui/voice-capture`: `stepTurn`, `turnListening` (over a `TurnListener`: home hearing a take, or the phone's recognizer), `TURN_WORDS` | None yet: Studio's idea screen draws it (`packages/ui/soundbites/src/components/idea`), and its parts move here with the second screen that needs them (Rust Rounds, TALK5)                                                                                                                                                                    | None yet. The screen gives each turn its prime and keeps what is confirmed (`keep`), and the reply is the next turn it opens (`nextTurn`)                                                                                                                                                                                                                                                                  |

The take pattern's kit, `@some-ui/voice-capture`, is the microphone's one
owner. Outside it, `one-owner/no-local-microphone`,
`one-owner/no-hand-written-microphone` and `one-owner/no-local-take-words`
(MIC7, #2377) flag the other ways in that ordinary code takes: opening the
browser's microphone, running a take of its own, a microphone written by hand
in a test, and a copy of how a take ended. Each exemption is an
`oxlint-disable` that says why, and
`packages/eslint/tests/microphone-exemptions.test.ts` counts them by file,
with each lint disable that names no rule and each `patternEmbedder`, so a new
one is a change to its list. Studio's Record is on it, whose own take is older
than the kit's (C3040), and three tests that put only the shelf in memory.
Code written to get past them (`Reflect.get`, an alias of a namespace or of
`vi`) is out of their scope. A runtime whose own machine embeds
`stepTakePattern` (Game Week's) runs the pattern's effects
through `takeRecording` and `takePlayback`; the first is machinery elsewhere,
so its workspace names that runtime with `patternEmbedder` (MIC7b, #2446).

## A port translates: the foreign boundary

A port to an API this codebase does not own has to answer what can go wrong,
how long to wait, what the person is told, and where the real error goes.
Answered per port, one gets skipped (#1671's phone dictation skipped all
four), so the answers are shared, in `@some-ui/intent-kit`:

- **The vocabulary** is `IntentError`: `unreachable`, `rejected`,
  `unavailable` (no retry can help, so the feature withdraws the affordance)
  and `unknown`, each with a summary for the person and the foreign `cause`
  for a developer.
- **The rules** are `callForeign({ port, deadlineMs, start })` and its five
  laws (`foreign.ts`'s header), checked once as a property over every way a
  foreign side can behave (`src/__tests__/foreign.test.ts`), so a port does
  not re-test them. Its usual `report`, `reportFailure`, still reaches the
  console and the phone's own log in a release build
  (`apps/www/src/lib/intent/__tests__/release-console.test.ts`;
  `apps/mobile/README.md`, "Diagnostics").
- **What stays per port** is `classify`: only the adapter knows that a
  Capacitor `code: "UNAVAILABLE"` means `unavailable`, or that a Web Speech
  `"not-allowed"` means the person said no. That mapping is finite and
  documented by the platform, which is where a port's own tests belong.

`@some-ui/speech` has its own settlement contract for speech output, which
came first and stays: its four laws are the same idea inside one package.

> **F1: A wait on a foreign API goes through `callForeign`, or says why
> not, in the allowlist.**
>
> - _Claim:_ every wait on a foreign API outside a `callForeign` (both as
>   `packages/eslint/src/foreign-boundary.ts`'s header defines them) is
>   listed in `scripts/foreign-boundary.allowlist` at its exact count; every
>   entry outside the `Grandfathered:` group sits under an `Unbounded:` line
>   that says why that wait needs no deadline, no classified failure and no
>   report; and no count in the `Grandfathered:` group is higher than on
>   `main`.
> - _Falsified by_ an allowlist hunk that adds an entry, or raises a count,
>   inside the `Grandfathered:` group; that adds an entry or raises a count
>   under an `Unbounded:` line giving no reason a person could check ("it is
>   async" and "the plugin has no timeout" are not reasons; "best effort,
>   nobody waits on the answer, and its failure changes nothing a person
>   sees" is); or that deletes or rewords an `Unbounded:` line, or splits a
>   group, so an entry loses its reason. Also by a hunk to
>   `packages/eslint/src/foreign-boundary.ts`, `packages/eslint/src/site-count.ts`,
>   `scripts/check-foreign-boundary.ts`, the root `lint` script or the
>   "Check the foreign boundary" step of pr.yml's `guards` job
>   that narrows what is counted or stops it running: a foreign module or
>   global dropped, a kind of site dropped, the `callForeign` exemption
>   widened past its inline `start` function, a path excluded, a step
>   removed, the `--base` comparison dropped, a file deleted or renamed.
> - _Scope:_ `scripts/foreign-boundary.allowlist` and the files named above.
> - _Why not enforced:_ the count is: `pnpm check:foreign-boundary` fails any
>   file whose count differs from its entry, in either direction. Whether a
>   given wait can hang, or fail in words a person never hears, is not
>   decidable from syntax, and `Promise<T>` says nothing about whether it
>   settles, so the check never judges: it makes every new unbounded wait a
>   line in the diff, where this falsifier is applied. What it cannot see is
>   in `foreign-boundary.ts`'s header, for review. The laws themselves are a
>   test, not this invariant. "Grandfathered counts never rise" is checked
>   against the base branch's allowlist, as for R1.
>
> True when declared: 12 entries (28 waits) are in the `Grandfathered:`
> group and one is `Unbounded:` (the native log's own fire-and-forget
> write), and the check passes. Through the boundary so far: the phone's
> database (`apps/www/src/lib/device-backend/capacitor-sqlite`) and its share
> sheet (`apps/www/src/lib/share-files`).

## A tap that waits says so

`callForeign` holds the port's half of the intent contract: a call settles
once, by a deadline, in our words. The screen's half is the owner's
(2026-12-15, #3973, close paraphrase): wherever a tap crosses into something
we don't control, the screen shows that it took the tap, and the wait always
ends in a state the person can see: waiting, failed or succeeded. A long wait
also has a way out.

- **The shape** is `Waiting` in `@some-ui/intent-kit` (`waiting.ts`): what is
  said while the tap waits, in the person's terms, and `letGo`, which
  abandons the call. `waiting(said, letGo)` makes one for any wait;
  `briefWait(said, deadlineMs)` is the only way to make one with no way out,
  and refuses a deadline over `BRIEF_WAIT_MS` (10 s).
- **The surface** is `<WaitingNotice waiting={…}>` in `@some-ui/shared`: a
  `Notice` over the screen with "Not now" (or the surface's own label)
  whenever the wait has a way out. It is the Notice family's member for a
  wait, so a surface never hand-rolls one.
- **The Intent family's way out** (C2456): `useAsyncIntent`
  (`apps/www/src/lib/intent/use-async-intent.ts`) hands its call an
  `AbortSignal` and offers `letGo`, which aborts it and returns to idle; a
  result that lands after, a failure included, is never shown or reported.
  `IntentButton` takes `wait`: `{ letGo }` for a call that can run long, or
  `{ briefMs }` for one held to 10 s or less, and while working renders the
  `<WaitingNotice>` saying its working words. A call site without `wait`
  renders as it did. What the abandoned call had already done is the
  callee's to settle and say, as the home link's pairing reads back what the
  phone kept.
- **The count** is `pnpm check:waits` (`packages/eslint/src/waits.ts`): in a
  phone source, every JSX `disabled` in a file that renders no
  `<WaitingNotice>` and no `<IntentButton>` with `wait`, and every
  `<IntentButton>` with no `wait` in any file (C2458), is listed in
  `scripts/waits.allowlist`, under `Input:` (the control waits on what the
  person enters), `Grandfathered:` (#3972's worklist) or `Unsaid:` (the
  files whose count rose when `<IntentButton>`s with no `wait` began to be
  counted). The last two only
  shrink, each held apart from the other.

> **WT1: A phone control that goes gray while a tap waits says the wait, with
> a way out when it can run long.**
>
> - _Claim:_ in the surfaces this declaration names, every control disabled
>   while a tap waits on a call we don't own is in a file that renders
>   `<WaitingNotice>` with a `Waiting` for that wait, from the tap until the
>   wait ends; and every phone source that disables a control and renders no
>   `<WaitingNotice>`, or renders an `<IntentButton>` with no `wait`, is
>   listed in `scripts/waits.allowlist` at its exact count, each entry
>   outside the `Grandfathered:` and `Unsaid:` groups under an `Input:` line,
>   and no `Grandfathered:` or `Unsaid:` count higher than on `main`, nor an
>   entry in either that `main` did not hold there. The surfaces:
>   Settings › Permissions (`apps/www/src/components/settings/phone-permissions.tsx`,
>   every Turn on and Open Android's settings) and Settings › This phone ›
>   My car's Bluetooth (`apps/www/src/components/settings/car-bluetooth.tsx`,
>   reading the choice, Choose and Change while asking and listing, and a
>   device or Stop sensing my car while the choice is kept, through
>   `carWaiting` in `apps/www/src/lib/car-link/choice-runtime.ts`);
>   Settings › This phone › My wake alarm
>   (`apps/www/src/components/settings/wake-alarm.tsx`, reading the switch and
>   turning it, through `alarmWaiting` in `apps/www/src/lib/clock/alarm-phone.ts`);
>   Settings › Home's sign out
>   (`apps/www/src/components/settings/device-sign-out.tsx`, Yes, sign out
>   with "Don't wait for home" while home is told, then a brief wait while
>   the phone forgets its key); and the pairing form
>   (`apps/www/src/components/settings/device-pair-form.tsx`, Pair with
>   "Stop pairing", and Cancel, which lets go too, then a brief wait while a
>   let go reads back what the phone kept), both through `homeLink()`'s
>   `pair` and `unpair` signal (`apps/www/src/lib/home-link/runtime.ts`).
>   In those two, a result that lands after a let go is never shown as the
>   intent's (`useAsyncIntent`), and a pairing let go ends in what the phone
>   holds: paired if it kept the pairing, otherwise "You stopped pairing"
>   with home's late session signed out. Also: every Copy button
>   (`apps/www/src/components/copy-button.tsx`, a brief wait held to the
>   clipboard's 5 s); the shares through Android's share sheet, Studio's
>   Share with Claude, an idea's Share and Soundbites' Share with an agent
>   (`useShareIntent`, `apps/www/src/lib/share-intent/index.tsx`, over
>   `apps/www/src/lib/share-files/index.ts`), whose "Not now" opens no sheet
>   and, once a sheet had opened, says the files may have gone, never
>   marking anything shared (C2459); and Let it go, in the study list's row
>   (`apps/www/src/components/sessions/device-let-go.tsx`) and the
>   phone-full offer (`apps/www/src/components/settings/device-storage.tsx`),
>   whose "Keep it here" is the link's Stop and keeps the session unless the
>   phone had begun to let its copy go
>   (`apps/www/src/lib/home-link/study-let-go.ts`). Also:
>   Settings' Jobs notices
>   (`apps/www/src/components/settings/device-jobs-notice.tsx`), whose
>   "Asking Android…" has "Not now", which turns the switch back off and
>   lets the ask go (`wantNotice` in `apps/www/src/lib/jobs/runtime.ts`);
>   Share to YouTube on a feed episode's page
>   (`apps/www/src/components/call-videos-share.tsx`, over
>   `apps/www/src/lib/call-videos/runtime.ts`), one share at a time, whose
>   "Not now" lets it go and, once its sheet had opened, says the video may
>   have gone (C2459); an episode's thumbnail Save
>   (`apps/www/src/components/episode-thumbnail.tsx`, through
>   `useShareIntent` and `saveThumbnail` in
>   `apps/www/src/lib/call-videos/index.ts`), whose "Not now" says in its own
>   words that the thumbnail may have gone once a sheet had opened;
>   Studio's Video notes' Download all
>   (`apps/www/src/components/studio/video-notes-sending.tsx`, over the
>   share and `letGoDownload` in
>   `apps/www/src/lib/episode-feedback/video-notes/runtime.ts`), whose "Not
>   now" marks no note downloaded and, once the sheet had opened, says the
>   zip may have gone. Also: a
>   video home holds coming to the phone, on a feed episode's page, a cards
>   essay's and a template's preview
>   (`apps/www/src/components/video-fetch.tsx`), whose "Not now" stops it
>   back to Watch (`stopWatch` in `apps/www/src/lib/call-videos/runtime.ts`,
>   `stop` in `apps/www/src/lib/cards-essay-video/runtime.ts` and
>   `apps/www/src/lib/template-preview/runtime.ts`), a later Watch starting
>   once the stopped one's last write is done; a pull down to check
>   again (`apps/www/src/components/pull-to-check.tsx`, over `letGo` in
>   `apps/www/src/lib/pull-refresh/runtime.ts`), whose "Not now" stops
>   waiting on a check that may run to its 20 s deadline, its late answer
>   dropped; a note said in Studio's Watch while it finishes
>   (`packages/ui/soundbites/src/components/studio/spoken-note.tsx`, over
>   `finishLetGo` in `packages/ui/soundbites/src/lib/studio/machine.ts`),
>   whose "Not now" takes the words heard so far, still to be confirmed;
>   and a file opened from storage, on TOPIK's "Open … from
>   storage" cards
>   (`packages/ui/topik/src/components/topik/handheld/material-list/index.tsx`)
>   and LeetType's "Add a session from storage"
>   (`packages/ui/leetype/src/components/session-file-picker/index.tsx`),
>   over `letGo` in `packages/intent-kit/src/picked-file.ts` and
>   `letGoPick` in
>   `packages/ui/leetype/src/lib/leetype/session-file-pick/index.ts`, whose
>   "Not now" lets the read go and keeps nothing.
> - _Falsified by_ a hunk to a named surface that disables a control on a
>   wait whose state no longer reaches its `<WaitingNotice>` (said in a plain
>   `Notice`, or not at all), that passes a `briefWait` for a wait that can
>   run past 10 s (a deadline summed over chained calls counts), or that
>   removes a wait's `letGo` while its deadline is longer; by an allowlist
>   hunk that adds an entry, or raises a count, inside the `Grandfathered:`
>   or `Unsaid:` group, or moves one between them, or that adds an entry under an `Input:` line naming no input the
>   person gives ("it is disabled" is not one; "Save stays gray until a name
>   is typed" is), or that rewords an `Input:` line, or splits a group, so an
>   entry loses its reason; by a hunk to a phone source that adds or keeps a
>   `<WaitingNotice>` that never says a wait in that file (a `waiting={null}`
>   that stays null), or one that is not `@some-ui/shared`'s (a local
>   component of that name, or another component imported under it), or
>   that adds a `disabled` in a file that renders `<WaitingNotice>`, on a
>   wait that notice never says; by a hunk that passes `wait` to an
>   `<IntentButton>` whose intent is not the wait its `letGo` abandons, or
>   that is not `apps/www/src/lib/intent/render/intent-button`'s; by a hunk
>   to `use-async-intent.ts` that lets a result settled after `letGo` reach
>   the state or the failure report, or that drops the signal; by a hunk to
>   `IntentButton` that stops rendering `<WaitingNotice>` for `wait` while
>   working, or renders one without `wait`; by a hunk to the home link's
>   `pair` or `unpair` that, after a let go, ends a pairing as paired or not
>   without reading back what the phone holds once its keeping began, keeps
>   a token or leaves home's late session unsigned-out, or reads or sends
>   under the key after a sign out was let go; by a hunk to `share-files`
>   that lets a share let go of open a sheet, write past its let go, mark
>   anything shared, or free its folder before its native work has ended
>   or passed its deadline, or to `useShareIntent` that says the files may
>   have gone when no sheet of that run opened, or stays silent when one
>   did; by a hunk to `study-let-go.ts` that lets a let go run the phone's
>   own delete, or stops pressing the link's Stop while home is asked; or
>   by a hunk to
>   `packages/intent-kit/src/waiting.ts`, `packages/intent-kit/src/index.ts`,
>   `packages/ui/shared/src/components/ui/waiting-notice/index.tsx`,
>   `apps/www/src/lib/intent/render/intent-button/index.tsx`,
>   `apps/www/src/lib/intent/unless-let-go.ts`,
>   `packages/eslint/src/waits.ts`, `packages/eslint/src/phone-sources.ts`,
>   `packages/eslint/src/site-count.ts`, `packages/eslint/src/syntax.ts`,
>   `packages/eslint/src/vestiges.ts` (which finds a file's workspace), a
>   workspace's `someUi.audience`, `scripts/check-waits.ts`, the root
>   `package.json`'s `check:waits` script, the root
>   `lint` script or the "Check that a tap that waits says so" step of
>   pr.yml's `guards` job that narrows what is counted or stops it running:
>   `BRIEF_WAIT_MS` raised, the brand made writable outside `waiting.ts`,
>   `WaitingNotice` no longer saying `said` or offering `letGo`, a kind of
>   site dropped (an `<IntentButton>` with no `wait` among them), the
>   `<WaitingNotice>` exemption widened (an `<IntentButton>` exempts its
>   file's plain `disabled` only with `wait`, and never another
>   `<IntentButton>`), a label added to or removed from the groups that only shrink, a
>   label treated as landing anew while the base carries its `#` line (or
>   that line deleted from `scripts/waits.allowlist`), a phone source
>   dropped from the scope (a desktop-only or gated path, an audience, a
>   test pattern), a path excluded, a step removed, the `--base` comparison dropped, a file deleted
>   or renamed. A `DESKTOP_ONLY` entry justified as HS3's falsifier
>   (`docs/ui-fit/README.md`, 2j) defines it is not a phone source dropped;
>   each hunk 2j names that routes around such an entry is.
> - _Scope:_ the surfaces named in the claim, `use-async-intent.ts`,
>   `scripts/waits.allowlist`, the files named in the falsifier, each file a
>   `DESKTOP_ONLY` reason names, and every phone source a hunk touches (a
>   bypass route, 2j). Widened as #3972's rows move.
> - _Why not enforced:_ the count is: `pnpm check:waits` fails any file
>   whose count differs from its entry, in either direction, and a `Waiting`
>   with no way out for a long deadline cannot be constructed. Whether a
>   given `disabled` waits on a call at all is a call graph from the handler
>   through a runtime to a `callForeign`, across packages, which no per-file
>   lint or source scan sees; and a file that renders `<WaitingNotice>` is
>   exempt as a whole, so whether each of its disabled controls is the one
>   it says is review's (sign out's question and its wait live in their own
>   file, `apps/www/src/components/settings/device-sign-out.tsx`, so
>   Settings › Home's other controls stay counted), as is whether an
>   `<IntentButton>` with no `wait` waits on a call at all; each is counted
>   where it is rendered, one site with its own `disabled`, so its disabled
>   while working, in its own file, is not. What the
>   check cannot see is in `waits.ts`'s header. That a let go leaves no
>   half-done write looking done or undone is held by tests over each
>   ordering (`apps/www/src/lib/home-link/__tests__/let-go.test.ts`; for
>   the shares `apps/www/src/lib/share-files/index.test.ts` and
>   `apps/www/src/lib/share-intent/index.test.tsx`, for Let it go
>   `apps/www/src/lib/home-link/__tests__/sessions.test.ts`); that a
>   new runtime does the same is review's.
>
> True when declared: every surface named renders `<WaitingNotice>` and their tests
> pass (the car's read and keep joined in #3972's row 3, with a way out of
> the keep, and the wake alarm in row 4, which left the grandfathered group); 110 files (217 sites) are in the `Grandfathered:` group and one
> (the pager's 2) is `Input:`, and the check passes. Amended with C2456:
> sign out and pairing render it and their tests pass, IntentButton's file
> left the group with them, and the check passes. Amended with C2458: each
> `<IntentButton>` with no `wait` is one site where it is rendered; the 9
> files whose count rose above `main`'s landed in the `Unsaid:` group (18
> sites), Settings › Home stays `Grandfathered:` at its 7, and with the wake
> alarm gone from it, 106 files (209 sites) are `Grandfathered:`; the check
> passes. Amended with C2459 and #3972's rows 6, 8–9 and 24: Copy, the three
> shares and Let it go say their wait and their tests pass; their files left
> the groups, 105 files (208 sites) are `Grandfathered:` and 5 (14)
> `Unsaid:`, and the check passes. Amended with #3972's row 5: the Jobs
> notices say their ask in a file of their own, so Settings' readout keeps
> its Send now counted, and 105 files (207 sites) are `Grandfathered:`; the
> check passes. Amended with #3972's row 10: Share to YouTube says its wait
> in a file of its own, so the episode page's link Save stays counted; the
> groups are unchanged. Amended with #3972's row 11: the thumbnail's Save
> says its wait in its own file and its test passes; `episode-files.tsx`
> falls from 2 to 1 in `Grandfathered:`, and with the job scout's posted
> date moved to `Input:` (SC2, #4039), 104 files (205 sites) are
> `Grandfathered:` and 2 (4) `Input:`; the check passes. Row 13 (Studio's video play) disables nothing: the play event
> turns its label to Pause at once, a second tap pauses, and a play that
> fails says so. Amended with #3972's row 12: Video notes' Download all
> says its wait from a file of its own, so the notes screen's other
> controls stay counted; the groups are unchanged. Amended with row 14: a
> video coming to the phone says how far it has got with a way out, from
> `video-fetch.tsx`, which disables nothing; the groups are unchanged.
> Amended with row 25: a pull's check says its wait with a way out, from
> `pull-to-check.tsx`, which disables nothing; the groups are unchanged.
> Amended with row 18: a said note's finishing says its wait with a way
> out, from `spoken-note.tsx`, which takes Watch's Say button with it, so
> `watch.tsx` falls from 7 to 6 in `Grandfathered:`, and 104 files (204
> sites) are `Grandfathered:`; the check passes.
> Amended with rows 16–17: a file opened from storage says its wait with a
> way out, on cards that disable nothing; the groups are unchanged.

## What is open says so

A note said from the phone's menu (Speak, #4724) is about what is on the
screen. Its address names most of that (`apps/www/src/lib/speak/subjects.ts`,
a table the compiler holds to every phone route). What opens without an
address, a sheet or one card of several, says it with `useSpeakAbout`
(`@some-ui/shared`) while it shows it; otherwise the note is about the page.

> **SAB1: what a phone screen opens without an address says what it is.**
>
> - _Claim:_ every phone source that opens a `SheetContent`, a
>   `DialogContent`, a `PagedDeck` or a `usePager` with no `useSpeakAbout`
>   call to answer for it is in `scripts/speak-about.allowlist` at its exact
>   count, each entry outside the `Grandfathered:` group under an `Its page is
>   enough:` line that gives a true reason, and no `Grandfathered:` count is
>   higher than on `main`.
> - _Falsified by_ an allowlist hunk that adds an entry, or raises a count, in
>   the `Grandfathered:` group, or under an `Its page is enough:` line whose
>   reason the file does not bear out; a hunk that changes what a listed file
>   opens so its reason is no longer true; a `useSpeakAbout` call that names
>   something other than what is open; or a hunk to
>   `packages/eslint/src/speak-about.ts`, `scripts/check-speak-about.ts`, the
>   root `lint` script or pr.yml's `guards` job that narrows what is counted
>   or stops it running.
> - _Scope:_ the phone's sources (`packages/eslint/src/phone-sources.ts`).
> - _Why not enforced:_ the count is. Whether a reason is true, and whether a
>   call names what is open, needs a person to read the screen.
>
> True when declared: Quickfire's card says what it is; 24 files (27 sites)
> are `Grandfathered:`; the other 17 are shared parts, screens with no Speak,
> and two whose address already names what is open.

## One translation per fact: every module receives it

The owner's direction (2026-11-17). Keep three things apart:

1. **What I/O hands back.** This is a promise's raw outcome from a service we
   don't control, home included. It can hang forever, come back corrupt, come
   twice (two mounts, two pages, a retry), or arrive after a newer answer.
2. **One translation.** The module at the edge owns it (`lib/home-link` for
   home, `device-backend` for the phone's store, each port of the foreign
   boundary above). It has two parts, as the component rule above splits
   them:

   - **a pure `step`**, which parses and checks the shape, turns an error into
     a named state, and, given the current state, recognises a duplicate or a
     stale answer and leaves the state as it is;
   - **its runtime, or `callForeign`**, which bounds the wait with a clock and
     feeds each outcome, the deadline's included, to `step`.

   "Not known yet" is one of those states. For a fact the whole app shares,
   it is never folded into "no". That is stricter than "A port translates"
   above, which allows a collapsing translation if it says so: a shared
   fact's translation may not collapse at all.

3. **The state.** A closed union with its valid transitions, fixed at compile
   time, is what every screen renders. It cannot hold an invalid value,
   because only the translation writes it.

**A fact the whole app shares is translated once, at the edge.** Studio,
Practice, Jobs and every other feature import the state, never the raw result.
None of them reads a status, checks a `null`, or classifies an error to work
out for itself whether the phone is paired. A module that gets that right on
its own still counts: a second interpreter is a second place to be wrong.

**So two modules can't disagree about a shared fact.** If Studio says
"paired" while Practice says "not paired", the fault is in the one
translation or in a module that reached past it. It is never in how each
screen "made sense of" the promise, because neither is meant to. Look in the
translation first.

This rule is wider than the component rule above, which is about React. It
holds for any module, React or not.

It is the direction, not yet a declared invariant, because the code does not
meet it yet everywhere. `lib/home-link` meets it for the pairing and for how a
run of the link ends (#3152, #3155): `./model`'s `Pairing` is the one answer,
with `reading` for not known yet; a run asked for while the record is read
waits as the link's own state (`parked`); and `./settle` is the one
translation of the record's read and of a run's end, which every ask of home
receives. Home's answers themselves are still read by status code in each
feature module (#3156), and the LAYERS audit (#3154) lists the other places
where a raw result reaches a module. Declare the rule, with a check, once
those land.

## A failure reaches the log

www's release build strips `console.*` (`apps/www/build.minify.ts`), and the
APK's console reaches nothing anyway, so a failure that only reaches
`console` leaves no trace on a shipped build. `reportFailure`
(`@some-ui/intent-kit`) survives both: its console line is kept, and on the
phone it also goes to the native log (`adb logcat -s SomeUI`). It writes a
log, not the screen: its `port` and `summary` say where and what for whoever
reads that log.

Promise FT1, held by lint: in every workspace's `src/` outside tests, a
failure is reported through `reportFailure`, never `console` alone.
`log-guard/console-reports-message-only`, set with `reportFailure` as its
reporter (`failureLogConfig` in `packages/eslint/src/configs/log-guard.config.ts`,
in every eslint-kit preset), reports every use of `console`, `globalThis.console`
included, and a `no-console` disable does not silence it. Two settings opt
out on purpose: an extension, which is not in www's bundle and records what
it decides in its own flight recorder, and apps/mailbox, whose own setting
(MB3) replaces it. An exemption is a `log-guard` disable on the line, with a
reason, as `reportFailure`'s own line has.

A catch can also drop a failure without writing anything. One that does
something with it (a fallback value, a `return false`) shows what it does;
one that does nothing says why that is right:

> **FT2: A catch that drops its error says why.**
>
> - _Claim:_ every `catch` clause with no statement, and every promise
>   `.catch` whose handler does nothing (an empty body, or `undefined`, `null`
>   or `void …`), carries a comment line starting `Ignored:` that says why
>   dropping that error loses nothing a person or a log needs: what recovers
>   the state (a sweep, a retry, the next read), or why there is nothing to
>   recover.
> - _Falsified by_ a hunk that writes or rewords an `Ignored:` line so it no
>   longer says why ("ignore", "best effort" or "expected" with no
>   consequence named); that changes what such a catch drops, or removes or
>   weakens the recovery its line names (a sweep it cites deleted, or made to
>   swallow its own failure), without updating the line; or that turns
>   `catch-guard/require-ignored-reason` off, narrows it, or disables it on a
>   line, in `packages/eslint/src/rules/require-ignored-reason.ts`,
>   `packages/eslint/src/configs/catch-guard.config.ts`, the presets in
>   `packages/eslint/src/index.ts`, or a workspace's `oxlint.config.ts`.
> - _Scope:_ every workspace whose `oxlint.config.ts` spreads an eslint-kit
>   preset, outside tests (`*.test.*`, `*.spec.*`, `__tests__/`, `tests/`,
>   `e2e/`) and the paths a preset ignores (`public/`, `dist/`).
> - _Why not enforced:_ that the line exists is a lint rule
>   (`catch-guard/require-ignored-reason`). Whether what it says is true,
>   that nothing a person or a log needed is lost, needs a person to read
>   the catch and what it cites: no rule can tell a recovery that exists
>   from one that is only named.
>
> True when declared: the rule passes on every workspace. Each of its 108
> sites (62 comment-only clauses, 46 no-op handlers) was read against the
> claim, and each sweep an `Ignored:` line cites as the recovery reports its
> own failure.

## How this is enforced

Partly. Be honest about which parts.

- **Purity** is enforced by the package's own vitest config running in the
  `node` environment. A React import fails the tests rather than the review.
- **Deep path-alias imports** of a hoisted module are gone by construction -
  the directory no longer exists.
- **Coordination in React** is counted, not judged: R1 above, by
  `pnpm check:react-coordination` (in root `pnpm lint` and a step of pr.yml's `guards`
  job, which CI Gate requires).
- **A failure reaches the log**: FT1 by `log-guard` in every preset; that
  a silent catch says why is `catch-guard/require-ignored-reason`, and
  whether it is true is FT2's, for review.
- **Waits on foreign APIs** are counted, not judged: F1 above, by
  `pnpm check:foreign-boundary` (in root `pnpm lint`, and a step of the
  pr.yml job that runs R1's count). The laws of the boundary itself are a property
  test in `@some-ui/intent-kit`.
- **The sibling-internals rule is not mechanized yet.** It is a review rule
  today. If it recurs, the place to put it is an `import/no-restricted-paths`
  zone in `packages/eslint`, and this paragraph is the note to that effect.
