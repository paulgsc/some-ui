/**
 * The watch for what moved reads every message home's socket sends, answers
 * each of its closes, and writes what home reads:
 * `moved-messages.snapshot.json` is paulgsc/server's `dump-moved-messages`,
 * kept here (the server's `check_client_fixtures.py` is to compare this copy
 * with a fresh dump). `open-screens.test.tsx` opens the page's own socket at
 * its path, by its protocol.
 */
import { movedWorld } from "@/test-support/moved-world"
import { expect, it } from "vitest"

import { kindsWrittenBy } from "@/lib/home-link/kinds-written"
import { readMoved } from "@/lib/home-link/moved-machine"
import { PING_MS } from "@/lib/home-link/socket-machine"

import messages from "./moved-messages.snapshot.json"

it("reads each message home sends", () => {
  expect(messages.home.map((said) => readMoved(JSON.stringify(said)))).toEqual([
    { kind: "moved", routes: ["PUT /clock/records/:id"] },
    {
      kind: "moved",
      routes: [
        "DELETE /korean/:kind/:key",
        "PUT /jobs/events/:id",
        "PUT /korean/:kind/:key",
      ],
    },
    { kind: "pong" },
  ])
})

it("knows the kinds behind the routes home names", () => {
  const kinds = messages.home.flatMap((said) => [
    ...kindsWrittenBy(said.routes ?? []),
  ])
  expect(new Set(kinds)).toEqual(new Set(["clock", "jobs", "korean"]))
})

it.each(messages.closes)(
  "closed by $code $reason, tries again only where that can help",
  async ({ code, reason }) => {
    const world = movedWorld()
    const phone = world.phone("one")
    phone.moved.watch("clock", () => undefined)
    await world.advance(1)
    world.closes(code)
    if (reason === "replaced") phone.back()
    await world.advance(10 * 60_000)
    const retries = reason === "quiet" || reason === "going away"
    expect(world.sockets).toHaveLength(retries ? 2 : 1)
    if (reason !== "replaced") return
    // Not for good: the next time the app comes to the front.
    phone.hide(true)
    phone.hide(false)
    await world.advance(1)
    expect(phone.open()).toHaveLength(1)
  }
)

it("sends what home reads, at once as the socket opens and then each PING_MS", async () => {
  const world = movedWorld()
  world.phone("one").moved.watch("clock", () => undefined)
  const ping = messages.phone.map((said) => JSON.stringify(said))
  const sent = (): ReadonlyArray<string> =>
    world.sockets.flatMap((socket) => socket.sent)
  // The first says this socket is the phone's: home then closes its others.
  await world.advance(1)
  expect(sent()).toEqual(ping)
  await world.advance(PING_MS)
  expect(sent()).toEqual([...ping, ...ping])
})
