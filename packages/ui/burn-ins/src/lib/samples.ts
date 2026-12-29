/**
 * Sample data for each kind, for the preview page and the tests: what a
 * video's cut list would carry. Captions' sample lines are in
 * `./captions/sample`; the Build Journal kinds' are a made-up episode. The
 * authorship sample has a scene for each of the five ways an idea comes
 * about, each with different hands, between its intro and its end card,
 * timed into the preview's six seconds. The game cards have one sample per
 * template, made up around a 49ers game late in a season.
 */

import type { BurnInData, Kind } from "./burn-in"
import { SAMPLE, SIDELINE_SAMPLE } from "./captions/sample"
import type { GameCardParams, GameCardTemplate } from "./game-card"
import type { HostParams } from "./host"

/** How long the preview plays a kind whose text holds still. */
export const STILL_SAMPLE_MS = 6000

/** A game card for each template, as the shot writer would fill one. */
export const GAME_CARD_SAMPLES: Readonly<
  Record<GameCardTemplate, GameCardParams>
> = {
  stat: {
    template: "stat",
    team: "SF",
    down: 3,
    toGo: 8,
    margin: -4,
    quarter: 4,
    left: "1:52",
  },
  score: {
    template: "score",
    away: { team: "SF", points: 17 },
    home: { team: "SEA", points: 21 },
    when: { quarter: 4, left: "1:52" },
  },
  scenario: {
    template: "scenario",
    scenario: "in.third-long",
    outcome: "converted",
  },
  chain: {
    template: "chain",
    kicker: "One drive, start to finish",
    steps: [
      { scenario: "in.third-long", outcome: "converted" },
      { scenario: "in.red-zone", outcome: "touchdown" },
      { text: "SF lead the division with two weeks left" },
    ],
  },
  path: {
    template: "path",
    team: "SF",
    week: 15,
    paths: [null, 7, 6, 5, 2],
  },
}

/** The sample card. */
const CARD = {
  kicker: "BUILD JOURNAL · SHORT 7",
  headline: "What the video draws, and what it films",
  body: "Takes, footage and a background picked for one video stay in Drive. Subtitles, cards and the mark of who made what are drawn the same way into every one.",
  note: "So changing how a card looks changes it for the next video, and never for one already up.",
}

/** The sample card without its note, which the 16:9 video's shorter body has no room for. */
export const CARD_WITHOUT_NOTE = { ...CARD, note: "" }

/** What the sample cards are stamped with: the commit CARDS1 landed in. */
const SAMPLE_STAMP = {
  sources: ["paulgsc/some-ui@5f3dd29"],
  date: "2026-11-14",
}

/** The host's sample: both characters, a beat each way (HOST1). */
const HOST_SAMPLE = {
  seed: 7,
  beats: [
    {
      atMs: 0,
      character: "mochi",
      emotion: "question",
      shot: "medium",
      placement: "bottom-left",
      speaking: true,
      words: [
        { startMs: 200, endMs: 460, stress: 0.8 },
        { startMs: 530, endMs: 790 },
        { startMs: 860, endMs: 1120 },
        { startMs: 1190, endMs: 1450 },
        { startMs: 1520, endMs: 1780, stress: 0.8 },
      ],
    },
    {
      atMs: 2000,
      character: "tin-owlet",
      emotion: "curious",
      shot: "long",
      placement: "bottom-right",
      speaking: true,
      lookAt: { x: 0.3, y: 0.3 },
      target: { x: 0.3, y: 0.3 },
      words: [
        { startMs: 2200, endMs: 2460, stress: 0.8 },
        { startMs: 2530, endMs: 2790, cue: true },
        { startMs: 2860, endMs: 3120 },
        { startMs: 3190, endMs: 3450 },
        { startMs: 3520, endMs: 3780, stress: 0.8 },
      ],
    },
    {
      atMs: 4000,
      character: "tin-owlet",
      emotion: "happy",
      shot: "close-up",
      placement: "center",
      speaking: true,
      opacity: 0.85,
      words: [
        { startMs: 4200, endMs: 4460, stress: 0.8 },
        { startMs: 4530, endMs: 4790 },
        {
          startMs: 4860,
          endMs: 5120,
          notes: [{ emotion: "curious", weight: 0.9 }],
        },
        { startMs: 5190, endMs: 5450 },
        { startMs: 5520, endMs: 5780, stress: 0.8 },
      ],
    },
  ],
} satisfies HostParams

/** One sample for each kind but a game card, which has one per template. */
export const SAMPLES: Readonly<
  Record<Exclude<Kind, "game-card">, BurnInData["params"]>
> = {
  captions: { lines: SAMPLE },
  headline: {
    kicker: "BUILD JOURNAL · SHORT 7",
    headline: "Every word on screen comes from one place",
    line: "Phone build, recorded in a browser · sound off  ·  Studio",
  },
  card: CARD,
  authorship: {
    scenes: [
      { startMs: 0, origin: "agent", wording: "agent", hands: ["code"] },
      { startMs: 1800, origin: "you", wording: "you", hands: ["you", "code"] },
      {
        startMs: 2500,
        origin: "you",
        wording: "agent",
        hands: ["you", "agent", "code"],
      },
      { startMs: 3200, origin: "agent", wording: "agent", hands: ["code"] },
      {
        startMs: 3900,
        origin: "agent",
        wording: "you",
        hands: ["you", "code"],
      },
      {
        startMs: 4600,
        origin: "source",
        wording: "agent",
        hands: ["agent", "code"],
      },
      { startMs: 5300, origin: "agent", wording: "agent", hands: ["code"] },
    ],
    endMs: STILL_SAMPLE_MS,
  },
  "preview-mark": {},
  // An open PR, shown first in its video, so it spells itself out.
  "status-badge": { badge: "pr" },
  terminal: {
    kicker: "TERMINAL · THE SCRATCHPAD",
    title: "What the binding runs",
    stamp: SAMPLE_STAMP,
    bar: "scratchpad",
    lines: [
      { comment: "# a sample: the commands are made up", badge: "next" },
      // Each line after a command comes once it is typed (terminal-v2), and
      // all of them within the preview's six seconds.
      {
        prompt: "$",
        keyword: "scratch run foo.rs",
        comment: "  # compile, lint, run",
        badge: "main",
        atMs: 1300,
      },
      {
        prompt: "$",
        keyword: "scratch watch foo.rs",
        comment: "  # on every save",
        badge: "pr",
        atMs: 2900,
      },
      { comment: "# std only: no crates", badge: "gap", atMs: 4550 },
      {
        prompt: "$",
        text: "export API_KEY=<vault>",
        badge: "you",
        atMs: 4600,
      },
    ],
  },
  "cheat-sheet": {
    kicker: "CHEAT SHEET · A SAMPLE",
    title: "When you want it now",
    stamp: SAMPLE_STAMP,
    rows: [
      {
        badge: "you",
        task: "Upgrade now",
        command: "sudo upgrade --now",
        note: "The same path the nightly run takes.",
      },
      { badge: "main", task: "Watch it", command: "journalctl -fu upgrade" },
      { badge: "pr", task: "Read the verdict", command: "cat report.md" },
      {
        badge: "gap",
        task: "Reload after a change",
        command: "reload --config <file>",
        note: "The made-up binding reads the old path.",
      },
    ],
  },
  flow: {
    kicker: "FLOW · A SAMPLE",
    title: "Merging one PR is the whole upgrade",
    stamp: SAMPLE_STAMP,
    steps: [
      {
        badge: "pr",
        label: "Monday morning",
        command: "nix flake update",
        note: "CI opens one lockfile PR with the diff.",
      },
      {
        badge: "you",
        label: "Review and merge",
        note: "The only step by hand.",
      },
      {
        badge: "main",
        label: "Nightly",
        note: "The box pulls main and switches.",
      },
    ],
  },
  legend: {
    kicker: "LEGEND · A SAMPLE",
    title: "Reading the badges",
    stamp: SAMPLE_STAMP,
  },
  bars: {
    kicker: "CHART · A SAMPLE",
    title: "Where a week's runner-minutes went",
    stamp: SAMPLE_STAMP,
    series: ["could fail", "couldn't fail"],
    unit: "min",
    rows: [
      { label: "Unit tests", values: [180, 4], note: "4 of 184" },
      { label: "Rust audits", values: [12, 140], note: "140 of 152" },
      { label: "End to end", values: [210, 30], note: "30 of 240" },
    ],
  },
  "stat-pair": {
    kicker: "STAT PAIR · A SAMPLE",
    title: "Touches in a hundred-yard game",
    stamp: SAMPLE_STAMP,
    stats: [
      { value: "13", label: "HARBOR OWLS", highlight: true },
      { value: "17", label: "THE LEAGUE" },
    ],
    line: "Their big games come on fewer touches.",
  },
  scatter: {
    kicker: "SCATTER · A SAMPLE",
    title: "Off script against on it",
    stamp: SAMPLE_STAMP,
    x: { name: "OFF SCRIPT MORE →", from: 0, to: 0.2 },
    y: { name: "MORE FROM THE PLAY AS DRAWN →", from: -0.1, to: 0.4 },
    points: [
      { x: 0.04, y: 0.31, label: "Harbor Owls", highlight: true },
      { x: 0.02, y: 0.12, label: "Mesa Foxes" },
      { x: 0.11, y: 0.05 },
      { x: 0.15, y: 0.18 },
      { x: 0.08, y: -0.02 },
      { x: 0.12, y: 0.22, label: "Delta Herons" },
    ],
  },
  quiz: {
    kicker: "QUIZ · A SAMPLE",
    title: "Does forEach wait for each await? What does this print?",
    stamp: SAMPLE_STAMP,
    code: [
      "const list = [300, 100, 200]",
      "list.forEach(async (ms) => {",
      "  await wait(ms)",
      "  console.log(ms)",
      "})",
      'console.log("done")',
    ].join("\n"),
    choices: [
      {
        id: "A",
        text: "300, 100, 200, done",
        note: "A for...of loop does this",
      },
      {
        id: "B",
        text: "done, 100, 200, 300",
        note: "forEach drops each promise, so all three wait at once",
      },
      { id: "C", text: "100, 200, 300, done", note: "That needs Promise.all" },
    ],
    right: "B",
    picked: "A",
    proof: "Run with node 22.24.0: done, 100, 200, 300",
  },
  rule: {
    kicker: "RULE · A SAMPLE",
    title: "How stale is this card?",
    stamp: SAMPLE_STAMP,
    sources: ["make help", "the README"],
    wins: "the README",
  },
  // Mochi asks, Tin Bird answers from the corner, pointing at the card, then comes in close.
  host: HOST_SAMPLE,
  // A made-up conversation essay's bar: three tallies, counting up.
  "title-bar": {
    title: "Does a fan's hunch beat the numbers?",
    chips: [
      { label: "TD", tone: "green" },
      { label: "FLAG", tone: "yellow" },
      { label: "OFFSET", tone: "violet" },
    ],
    states: [
      { fromMs: 0, section: "The hunch", counts: [0, 0, 0] },
      { fromMs: 2000, section: "Bet 1 of 3", counts: [1, 0, 0] },
      { fromMs: 4000, section: "Bet 2 of 3", counts: [1, 1, 0] },
    ],
  },
  disclosure: {
    lines: [
      { text: "The hunch: Mochi, the owner", tone: "owner" },
      { text: "The numbers and Tin Bird: an agent", tone: "agent" },
    ],
  },
  reaction: {
    fromMs: 0,
    stepMs: 250,
    // Absorbing, as the listener model is (C2511): it only falls.
    retention: Array.from({ length: 24 }, (_, i) => 1 - i * 0.03),
    house: 24,
    comments: [
      { atMs: 1000, holdMs: 3000, text: "A sample call-out", by: "measured" },
    ],
  },
}

/** A conversation's captions, each line naming its speaker (PDIP2). */
export const SIDELINE_CAPTIONS = { lines: SIDELINE_SAMPLE }

/**
 * The samples a design is shown with in place of its kind's, where the
 * kind's would hide what the design adds: the pause card (`sheet-v2`) on
 * the car-and-clock essay's steps, and the key phrase with no card's parts
 * around it. Only the preview page reads it; each
 * kind's sample is still drawn in every design by the tests.
 */
export const DESIGN_SAMPLES: Readonly<Record<string, BurnInData["params"]>> = {
  "key-v1": { headline: "Healthy is not the same as working" },
  "sheet-v2": {
    kicker: "PAUSE HERE · A SAMPLE",
    title: "Save the phone's log",
    stamp: SAMPLE_STAMP,
    assumes: "adb on the laptop, USB debugging on, the phone plugged in",
    rows: [
      {
        on: "laptop",
        task: "Empty the log",
        command: "adb logcat -c",
        does: "empties the phone's running log",
        doesnt: "touch the app or its data",
      },
      {
        on: "laptop",
        task: "Start saving",
        command: "adb logcat -s SomeUI > choose.log",
        does: "saves the app's own lines until Ctrl-C",
        doesnt: "send anything anywhere",
      },
      { on: "phone", task: "Try it again", command: "Choose" },
    ],
  },
}

/**
 * The host's sample cut to one character each, as a conversation essay's
 * sideline draws it (PDIP2): Mochi on the left, Tin Bird on the right.
 */
export const SIDELINE_HOSTS: ReadonlyArray<BurnInData["params"]> = (
  ["mochi", "tin-owlet"] as const
).map((character) => ({
  ...HOST_SAMPLE,
  beats: HOST_SAMPLE.beats.filter((b) => b.character === character),
}))

export const samplesOf = (kind: Kind): ReadonlyArray<BurnInData["params"]> =>
  kind === "game-card"
    ? Object.values(GAME_CARD_SAMPLES)
    : kind === "captions"
      ? [SAMPLES.captions, SIDELINE_CAPTIONS]
      : kind === "host"
        ? [SAMPLES.host, ...SIDELINE_HOSTS]
        : [SAMPLES[kind]]
