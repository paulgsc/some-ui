/**
 * Promise HS1, for www's phone screens and the shared parts they draw
 * (`./stays-put.spec.ts` holds the claim).
 * - Family: every tap and every answer each walk below takes, at each of
 *   `PHONE_VIEWPORTS` (the phone held sideways among them): the phone-full
 *   prompt brought up by a refused save, with nothing to offer and with a
 *   session offered; with nothing to offer, closed and its key to the page
 *   that makes room pressed (KEY1, the prompt goes); with a session, put by
 *   with Not now, its Remove it working,
 *   answered by a session that stays and by a failure; a take item recorded
 *   and stopped (its clock running, its ending said), whose take reaches
 *   home, and whose
 *   phone fills up and frees again; "Keep on this account" refused (failed,
 *   invalid, a full shelf, whose list opens below it) and kept; Settings →
 *   Home's address and pairing form typed into, paired with no answer, and
 *   closed; Jobs → Scout's form typed, a scout added, one refused, and the
 *   refusal closed; a job's request answered each way on its last slide, and
 *   answered again. What each says is on the notice plane, never in the
 *   screen. A tap that declares `reflows` is outside it, and says why; one
 *   that `grows` holds what is at and above it.
 * - Proof: this spec, over `../layout-invariants/stays-put.ts`.
 * - Tolerance: a screen this spec does not walk.
 */

import {
  button,
  putAway,
  refuseWrites,
  type Tap,
} from "@tests/layout-invariants/stays-put"

import { happens, INBOX_CLOCK, tap, walkEachPhone } from "./harness"

const DAY_MS = 86_400_000

/** The phone-full prompt: nothing to offer, then a session offered. */
const STORAGE: ReadonlyArray<Tap> = [
  happens("refuse", "a save is refused, nothing to offer"),
  button("Dismiss", "closes it"),
  happens("refuse", "a save is refused again, nothing to offer"),
  // ROOM_PAGE_WORDS.phoneStorage.label (@some-ui/shared, which this
  // Node-side spec can't load whole).
  button("Open what fills this phone", "taps its key, and it goes"),
  happens("refuseOffering", "a save is refused, a session offered"),
  button("Not now", "taps Not now"),
  happens("refuseOffering", "a save is refused again"),
  button("Remove it", "taps Remove it"),
  happens("stays", "home can't take it, so it stays"),
  button("Remove it", "taps Remove it again"),
  happens("fails", "the let-go fails"),
  button("Try again", "taps Try again"),
  happens("fails", "it fails again"),
  button("Not now", "taps Not now"),
]

/** The take button, tapped, and what it is once the tap has landed. */
const takes = (does: string, then: string): Tap => ({
  does,
  target: (page) => page.locator("[data-take]"),
  act: async (page): Promise<void> => {
    await page.locator("[data-take]").click()
    await page.locator(`[data-take="${then}"]`).waitFor()
    // A second of the clock against the cap, as a thumb waits.
    await page.waitForTimeout(1_100)
  },
})

const TAKE_FULL: ReadonlyArray<Tap> = [
  takes("starts a take", "recording"),
  {
    ...takes("stops it, and it is kept", "ready"),
    grows:
      "the list below the button, by the take just made, the one it redoes folded under Earlier takes",
  },
  takes("starts another", "recording"),
  takes("stops it, and it is kept too", "ready"),
  happens("home", "home takes the take, and says since when"),
  happens("fill", "the phone fills up"),
  happens("free", "home takes some, so takes record again"),
]

/**
 * One tap on a request's last slide, measured from the three answers
 * (BRIEF_WORDS' `scheduled`, `done` and `noGo`): what I say goes below them.
 */
const answers = (does: string, name: string | RegExp): Tap => ({
  does,
  grows: "what I say of it, below the three answers",
  target: (page) => page.getByRole("button", { name: /Not interested$/ }),
  act: async (page): Promise<void> => {
    await page.getByRole("button", { name }).click()
  },
})

const WAY = /^(?:Write to|Open your reply|Do it on their page)/

/** Their page or my reply, opened, without leaving this one: nothing moves. */
const opens = (does: string, name: string | RegExp): Tap => ({
  does,
  act: async (page): Promise<void> => {
    const way = page.getByRole("link", { name })
    await way.evaluate((link) => {
      link.addEventListener("click", (e) => e.preventDefault(), { once: true })
    })
    await way.click()
    await page.getByText(/^You opened it/).waitFor()
  },
})

const REQUEST: ReadonlyArray<Tap> = [
  opens("opens the way to do it", WAY),
  button("Later", "puts it aside"),
  answers("opens the day it is set for", /I’ve scheduled it$/),
  answers("says there is none", "No set day"),
  answers("says it is done instead", /I’ve done it$/),
  answers("opens why not", /Not interested$/),
  answers("says why not", "The pay"),
  answers("opens the day again", /I’ve scheduled it$/),
]

/** The same, the way opened with a form under it that I began. */
const REQUEST_BEGUN: ReadonlyArray<Tap> = [
  answers("opens why not", /Not interested$/),
  opens("opens the way to do it", WAY),
]

/** Why not, said aloud below the reasons (C3095), then one of them. */
const REQUEST_SAID: ReadonlyArray<Tap> = [
  answers("opens why not", /Not interested$/),
  takes("starts saying why", "recording"),
  {
    ...takes("stops, and it is kept", "ready"),
    grows: "the take just made, below the button",
  },
  answers("says why not", "The pay"),
]

/** A booked call's own link, which a form opened below it never moves. */
const beside = (does: string, name: RegExp): Tap => ({
  ...answers(does, name),
  grows: "the form, below the call",
  target: (page) => page.getByRole("link", { name: "Join the call" }),
})

const BOOKED: ReadonlyArray<Tap> = [
  beside("opens the day", /I’ve scheduled it$/),
  beside("closes it", /I’ve scheduled it$/),
  beside("opens why not", /Not interested$/),
  answers("says it is done", /I’ve done it$/),
]

/** Each keep answered as the walk says, before Keep is tapped. */
const KEEP: ReadonlyArray<Tap> = [
  happens("answer", "the shelf will fail", "failed"),
  button("Keep on this account", "keeps, failed"),
  happens("answer", "the shelf will keep it", "kept"),
  button("Keep on this account", "keeps, kept"),
]

/** A keep the shelf refuses, and the button it leaves disabled. */
const KEEP_INVALID: ReadonlyArray<Tap> = [
  happens("answer", "the shelf will refuse it, invalid", "invalid"),
  button("Keep on this account", "keeps, refused invalid"),
]

/** A full shelf: the refusal, and the shelf to make room from below. */
const KEEP_FULL: ReadonlyArray<Tap> = [
  happens("answer", "the shelf will say it is full", "full"),
  {
    ...button("Keep on this account", "keeps, the shelf full"),
    grows: "the kept shelf, below the button, to make room from",
  },
]

/** Keys typed into the field `#id`, one at a time. */
const types = (id: string, text: string): Tap => ({
  does: `types "${text}" in #${id}`,
  act: (page) => page.locator(`#${id}`).pressSequentially(text),
})

/** Pair, and the answer: here, that home didn't answer. */
const pairs = (does: string): Tap => ({
  does,
  act: async (page): Promise<void> => {
    await tap(page, /^Pair with/)
    await page.getByText(/^Couldn.t reach/).waitFor()
  },
})

/** The first run's welcome (SIGNIN2): an address, a code, and Pair. */
const WELCOME: ReadonlyArray<Tap> = [
  types("pair-address", "home-server.example.com"),
  types("pair-code", "K7QF 2M9X"),
  pairs("pairs, and home doesn't answer"),
  pairs("pairs again"),
]

/** Settings → Home, unpaired: an address, then the pairing form. */
const HOME: ReadonlyArray<Tap> = [
  types("home-server", "h"),
  types("home-server", "ome-server.example.com:3000"),
  {
    ...button("Pair...", "opens the pairing form"),
    grows: "the pairing form, below the buttons",
  },
  // The form's own address, started from the sync's (SIGNIN2, C473).
  types("pair-address", "x"),
  {
    does: "makes the address an http one",
    act: (page) => page.locator("#pair-address").fill("http://home"),
  },
  {
    does: "makes it an https address",
    act: (page) =>
      page.locator("#pair-address").fill("https://home-server.example.com"),
  },
  types("pair-code", "K7QF 2M9X"),
  pairs("pairs, and home doesn't answer"),
  pairs("pairs again"),
  button("Cancel", "cancels: the form below the buttons closes"),
]

/**
 * A scout typed in: first a link the run can't open, which asks for its
 * posting, then one it can. The posting's field is not typed into: it sizes
 * to its text (`field-sizing: content`), as a field the person is filling.
 */
const SCOUT_TYPED: ReadonlyArray<Tap> = [
  types("scout-url", "https://careers.example.com/jobs/4521"),
  {
    does: "makes it a link the run opens",
    act: (page) =>
      page.locator("#scout-url").fill("https://jobs.lever.co/second-dinner/1"),
  },
  types("scout-title", "SDET · Second Dinner"),
]

/** Jobs → Scout: one added, then one the phone can't keep. */
const SCOUT: ReadonlyArray<Tap> = [
  ...SCOUT_TYPED,
  button("Add to my scouts", "adds it"),
  refuseWrites,
  ...SCOUT_TYPED,
  button("Add to my scouts", "adds it, refused"),
  putAway("closes the refusal"),
]

walkEachPhone("a tap moves nothing it leaves on www's phone screens (HS1)", [
  // Over the page, with nothing on it to move: only its own controls.
  {
    panel: "www-storage",
    taps: STORAGE,
    label: "phone-full prompt",
    ready: null,
  },
  { panel: "www-take-full", taps: TAKE_FULL, label: "take item, phone full" },
  { panel: "www-keep", taps: KEEP, label: "keep on this account" },
  { panel: "www-keep", taps: KEEP_INVALID, label: "keep, invalid" },
  { panel: "www-keep", taps: KEEP_FULL, label: "keep, shelf full" },
  { panel: "www-home", taps: HOME, label: "settings, home" },
  { panel: "www-welcome", taps: WELCOME, label: "first run, welcome" },
  { panel: "www-scout", taps: SCOUT, label: "jobs, scout" },
  // Last, since each holds the page's clock: on the real one their days go by.
  {
    panel: "ask-action",
    taps: REQUEST,
    label: "a job's request, answered",
    freshStorage: true,
    clock: INBOX_CLOCK,
  },
  {
    panel: "ask-action",
    taps: REQUEST_BEGUN,
    label: "a job's request, opened with a form begun",
    freshStorage: true,
    clock: INBOX_CLOCK,
  },
  {
    panel: "ask-action",
    taps: REQUEST_SAID,
    label: "a job's request, let go aloud",
    freshStorage: true,
    clock: INBOX_CLOCK,
  },
  {
    panel: "ask-booked",
    taps: BOOKED,
    label: "a job's request, its call booked",
    freshStorage: true,
    // The call's own day: it can't be done before (JT9).
    clock: INBOX_CLOCK + 2 * DAY_MS,
  },
])
