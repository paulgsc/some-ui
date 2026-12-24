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
import { linkAfterClose } from "@/lib/home-link/live-model"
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

it("does with each close what it asks: wait for an update, a pairing, or try again", () => {
  expect(
    Object.fromEntries(
      messages.closes.map(({ code, reason }) => [reason, linkAfterClose(code)])
    )
  ).toEqual({
    unreadable: "update",
    version: "update",
    unpaired: "unpaired",
    quiet: "away",
    "going away": "away",
  })
})

it("sends what home reads", async () => {
  const world = movedWorld()
  world.phone("one").moved.watch("clock", () => undefined)
  await world.advance(PING_MS + 1)
  const sent = world.sockets.flatMap((socket) => socket.sent)
  expect(sent).not.toEqual([])
  expect([...new Set(sent)]).toEqual(
    messages.phone.map((said) => JSON.stringify(said))
  )
})
