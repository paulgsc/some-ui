# @some-ui/server-routes

The server's HTTP route surface and, once the server sends them, its app-side payload types (C1665), generated and checked in — nothing else.

## What's here

`src/generated/routes.ts` is produced verbatim by `paulgsc/server`'s
`cargo run --bin dump-routes -- --ts` (server#266) and never hand-edited —
the `@generated` banner at its top says so. `src/index.ts` re-exports it and
is the only hand-written source in this package. `src/generated/types.ts` is `paulgsc/server`'s `dump-types` output (ts-rs), written by the same script; `src/index.ts` re-exports its payload types, and www's `SessionRecord` (`apps/www/src/lib/tenant/types.ts`) is built on the server's. Contracts stay hand-written (server#254).

It arrives through `scripts/sync-server-routes.sh`, run by the server's CI:
checked against this repo on every server PR, and delivered as a PR on
`bot/server-route-snapshot` on every server merge (see
`packages/contract-harness/README.md`, "Refreshing the route snapshot", for
doing it by hand).

`packages/contract-harness/routes.server.json` is the JSON sibling of the
same run (`dump-routes` without `--ts`) — both come from one
`RouteInventory` on the server side, and the script always writes both. This
package's `src/routes.consistency.test.ts` fails the moment the two
checked-in files disagree, so a regeneration that only touched one of them
gets caught here rather than in a 404 later.

## Why this package exists, and why it depends on nothing

`some-ui#1040` needed this union consumed by `apiUrl` in `@some-ui/fetch-kit`
— a real runtime package, shipped to `apps/www`. The union already lived
alongside `packages/contract-harness/routes.server.json`, so folding the
generated `.ts` sibling into `contract-harness` looked like the path of
least resistance, until you trace what `contract-harness` actually is: a
test-time oracle whose only runtime dependency is `zod`; every workspace
package that already depends on it does so as a `devDependency`. Making
`fetch-kit` depend on it would be runtime code depending on test tooling —
backwards layering.

`@some-ui/types` was the other candidate: already dependency-free, already
widely consumed. Rejected for a forward-looking reason — `some-ui#1042`
(CT3) exists specifically to build a lint wall between generated types and
the hand-written contract schemas that live in `contract-harness`, and its
own text names `@some-ui/types` as the _future_ home for those hand-written
schemas once they move into a shared package. Seeding `@some-ui/types` with
the generated route union now would pre-empt the exact separation CT3 is
built to enforce.

So: a third package, holding only what `dump-routes -- --ts` emits.
`@some-ui/fetch-kit` (runtime) depends on `@some-ui/server-routes` today;
`@some-ui/contract-harness` (test-time) is expected to as well once CT3
wires its own generated-type lint rule against it. Neither of those two
depends on the other, and this package depends on nothing.
