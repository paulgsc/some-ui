/**
 * Every word the preview page shows, in one place, so it stays in the
 * person's terms: what each thing drawn into a video looks like and where it
 * goes, never the machinery that draws it (`__tests__/words.test.ts`).
 */

import { listed, ordinal } from "@some-ui/core-utils"

import type { Actor } from "./authorship"
import type { SceneRecord } from "./authorship-link"
import type { BadgeState } from "./badge"
import type { Kind } from "./burn-in"
import type { ThemeId } from "./captions/theme"
import type { GameCardTemplate, Quarter } from "./game-card"

const seconds = (ms: number): string => (Math.max(0, ms) / 1000).toFixed(1)

/** Whose something is, in the owner's voice: `my`, `Claude's`, `a source's`. */
const whose = {
  you: "my",
  agent: "Claude's",
  code: "code's",
  source: "a source's",
} satisfies Record<Actor, string>

/** Who, after "made by": `me`, `Claude`, `code`. */
const by = {
  you: "me",
  agent: "Claude",
  code: "code",
  source: "a source",
} satisfies Record<Actor, string>

const quarterName = (q: Quarter): string =>
  q === "OT" ? "Overtime" : `${ordinal(q)} quarter`

export const WORDS = {
  title: "What every video carries",
  intro:
    "The words and cards drawn into each video, the same way every time. Pick one and a look, then play or drag through the sample.",
  kindHeading: "What",
  kinds: {
    captions: {
      name: "Subtitles",
      about:
        "The words as they are said. The lines are a sample: a 49ers third-and-long. A real video's words, and when each one is said, come from its own voiceover.",
    },
    headline: {
      name: "Headline",
      about:
        "Above a recorded scene: what the scene is, and how the picture was recorded.",
    },
    card: {
      name: "Card",
      about:
        "A scene with no picture: a headline, then the point in large type and a note under it.",
    },
    "game-card": {
      name: "Game card",
      about:
        "A card over a game-week short's picture, under the headline and above the subtitles: the situation, the score, a scenario, a chain of outcomes, or the ways into the playoffs. Teams are named by their codes, as text.",
    },
    authorship: {
      name: "Who made it",
      about:
        "Whose idea each scene is, and whose hands made it: a short key at the start, a small mark beside the picture as each scene plays, and every scene's record at the end. The sample is five scenes, one for each way an idea can come about.",
    },
    "preview-mark": {
      name: "Preview mark",
      about:
        "On a template's preview: a plate under the picture saying the video is a preview of sample data.",
    },
    "status-badge": {
      name: "Status badge",
      about:
        "How fresh a claim on screen is: on main, an open PR, planned, a known gap, or a step only you do. The first time each one appears in a video it spells out what it means, then it shrinks to its sign.",
    },
    terminal: {
      name: "Terminal",
      about:
        "A card of commands as a terminal window shows them, a line at a time, each with a badge saying how fresh it is. It shows placeholders, never a value.",
    },
    "cheat-sheet": {
      name: "Cheat sheet",
      about:
        "A card that closes a part: a row per task, each with its command, a note and a badge saying how fresh it is, a row at a time.",
    },
    legend: {
      name: "Legend",
      about:
        "A card of the five status badges, each beside what it means, a row at a time.",
    },
    flow: {
      name: "Flow",
      about:
        "A card of two to five steps joined by arrows, a step at a time: side by side in the wide video, one above the next in the short.",
    },
    rule: {
      name: "Rule",
      about:
        "A card saying how far to trust a card as it ages, and what wins when it disagrees with the repo, as a small algebra, a line at a time.",
    },
    bars: {
      name: "Bars",
      about:
        "A chart card: a row per thing measured, each a bar stacked from up to four parts, a row at a time, with a legend and an axis.",
    },
    "stat-pair": {
      name: "Stat pair",
      about:
        "A card of two numbers side by side, each big over its label, the one it is about in full ink, then a line under both.",
    },
    scatter: {
      name: "Scatter",
      about:
        "A chart card of up to forty points on two named axes, the one it is about in colour and a few named beside them.",
    },
    quiz: {
      name: "Quiz",
      about:
        "A question with lettered choices, and its code beside them. Asking, the choices come in one at a time; answered, the right one is marked, and each says why.",
    },
    host: {
      name: "Host",
      about:
        "Tin Bird or Mochi over the card, in a corner or the center, close up or far off, feeling what the scene asks; it covers what it covers.",
    },
    "title-bar": {
      name: "Title bar",
      about:
        "Across the top of a conversation essay: its title, the section it is in, and a chip for each tally, which counts up as the video goes.",
    },
    reaction: {
      name: "Reaction",
      about:
        "Simulated listeners from the listener model: over the talk scenes an arena, a stream or a retention curve; on the Ember stage a queue or an auditorium whose leavers speak as they go. Quotes come from a listener panel; it is labelled as simulated.",
    },
    disclosure: {
      name: "Disclosure",
      about:
        "Who made what, in the lower third above the captions: a line for the owner's part and a line for the agent's, each in its own colour.",
    },
  } satisfies Record<Kind, { name: string; about: string }>,
  lookHeading: "Look",
  looks: {
    gridiron: {
      name: "Gridiron",
      about:
        "Heavy capitals with a dark outline; each word pops in as it is said and lights up yellow.",
    },
    broadcast: {
      name: "Broadcast",
      about:
        "A whole line at once on a navy plate, like a game's lower third; the word being said turns blue.",
    },
    chalk: {
      name: "Chalk",
      about: "Soft white words that pop in one by one, with no colour change.",
    },
    sideline: {
      name: "Sideline",
      about:
        "A dark plate with who says it on a chip above, in their colour; words still to come dim, the word being said bright, and a word carrying a feeling in that feeling's colour from the moment it is said.",
    },
    v1: {
      name: "Build Journal",
      about:
        "The look of every Build Journal short so far: pale words on slate, the kicker in teal.",
    },
    "cells-v1": {
      name: "Cells",
      about:
        "One square for each of us, always in the same place. Filled for whose idea, half filled for whose words, outlined for whose hands.",
    },
    "gridiron-v1": {
      name: "Game day",
      about:
        "White on a deep navy plate with a yellow stripe down its left edge; the line above, a scenario's icon and the leader's points in yellow.",
    },
    "plate-v1": {
      name: "Plate",
      about: "Amber capitals on a dark plate with an amber edge.",
    },
    "terminal-v1": {
      name: "Window",
      about:
        "A dark window with a title bar; commands in blue, comments muted, in a monospace.",
    },
    "terminal-v2": {
      name: "Typed window",
      about:
        "The same window; each command typed a character at a time behind a block cursor, and what it prints after it.",
    },
    "terminal-v3": {
      name: "Live log",
      about:
        "The same window over a real capture: its lines appear at the times the capture gives them, in a smaller monospace, wrapping rather than cut, and scroll once the window is full; the lines being pointed at in the key colour, the rest muted.",
    },
    "sheet-v1": {
      name: "Rows",
      about:
        "A dark panel per row: the task in plain type, its command in blue monospace, a muted note under it.",
    },
    "key-v1": {
      name: "Key phrase",
      about:
        "A key phrase or statement alone in the middle of the screen, as large as it fits.",
    },
    "sheet-v2": {
      name: "Pause card",
      about:
        "The rows as a pause to act on: what the steps assume over them, the device each step is on over its task, and under its command what it does in green and what it doesn't in amber, each said in words.",
    },
    "legend-v1": {
      name: "Key",
      about:
        "Each badge's sign in its colour, its meaning beside it in plain type.",
    },
    "flow-v1": {
      name: "Steps",
      about:
        "A dark panel per step: its label in plain type, a command in blue monospace, a muted note; drawn arrows between.",
    },
    "rule-v1": {
      name: "Algebra",
      about:
        "Three lines in a monospace; the signs for 'and' and 'so' drawn as shapes, the sources in blue.",
    },
    "bars-v1": {
      name: "Stacked bars",
      about:
        "Horizontal bars in the chart palette's fixed order, parted by a thin gap of ground, over a faint grid; every word in the card's ink.",
    },
    "bars-v2": {
      name: "Highlighted bars",
      about:
        "The same bars; the row the card is about keeps its colours, and every other row steps back to slate.",
    },
    "pair-v1": {
      name: "Two numbers",
      about:
        "Two numbers big in the card's ink over their labels; the other one muted when one is the card's point.",
    },
    "quiz-v1": {
      name: "Lettered choices",
      about:
        "A dark panel per choice beside a window of code; the answer edged in green and marked in words, the others stepped back.",
    },
    "scatter-v1": {
      name: "Dots",
      about:
        "Slate dots over two faint axes, a named dot in the card's ink, the one the card is about larger in the chart palette's first colour.",
    },
    "cast-v1": {
      name: "The cast",
      about:
        "Tin Bird and Mochi drawn from the cast, breathing, blinking and glancing on a seed, so the same moment always looks the same.",
    },
    "sideline-v1": {
      name: "Sideline",
      about:
        "A dark green bar with a red rule under it: the title in white, the section in steel, each chip a pill in its tone.",
    },
    "lower-third-v1": {
      name: "Lower third",
      about:
        "A dark plate as wide as its longest line: the owner's part in gold, the agent's in steel.",
    },
    "arena-v1": {
      name: "Arena",
      about:
        "A bowl of seats seen from the stage: seats empty as the listener model falls, and stay empty.",
    },
    "stream-v1": {
      name: "Stream",
      about:
        "A live-stream window: how many are still listening, the shares still here and gone, and now and then a chat bubble.",
    },
    "exit-queue-v1": {
      name: "Exit queue",
      about:
        "A small queue of listeners at the side of the fire; each one who leaves says why in a bubble that floats up and fades.",
    },
    "auditorium-v1": {
      name: "Auditorium",
      about:
        "A small hall of seats at the side of the fire; each listener who leaves walks out, leaving an empty seat, and a bubble floats up as they go.",
    },
    "curve-v1": {
      name: "Curve",
      about:
        "A retention curve drawn as the video plays, with a mark where it drops under half.",
    },
    "badge-v1": {
      name: "Badge",
      about:
        "A small sign in its own colour; the first time, a tinted pill opens from it with the words.",
    },
  } satisfies Record<
    | ThemeId
    | "v1"
    | "cells-v1"
    | "gridiron-v1"
    | "plate-v1"
    | "badge-v1"
    | "arena-v1"
    | "stream-v1"
    | "curve-v1"
    | "exit-queue-v1"
    | "auditorium-v1"
    | "terminal-v1"
    | "terminal-v2"
    | "terminal-v3"
    | "sheet-v1"
    | "key-v1"
    | "sheet-v2"
    | "legend-v1"
    | "rule-v1"
    | "flow-v1"
    | "bars-v1"
    | "bars-v2"
    | "pair-v1"
    | "scatter-v1"
    | "quiz-v1"
    | "cast-v1"
    | "sideline-v1"
    | "lower-third-v1",
    { name: string; about: string }
  >,
  templateHeading: "Which card",
  play: "Play",
  pause: "Pause",
  timeLabel: "Where in the sample",
  time: (atMs: number, totalMs: number): string =>
    `${seconds(atMs)} of ${seconds(totalMs)} seconds`,
  outline: "Show where YouTube draws over the video",
  outlineNote:
    "Inside the dashed box nothing of YouTube's covers the words: its buttons sit down the right and its title along the bottom. The Build Journal headline sits above it, where the shorts so far have had it.",
  fileHeading: "The plain subtitles that go up beside the video",
  fileNote:
    "YouTube shows these to anyone who turns captions on, and reads them for search. They carry the words and their times, without the look.",
  stageLabel: "The video, with what is drawn into it",
  /** What the authorship mark says inside the video. */
  authorship: {
    kicker: "WHO MADE THIS",
    introHeadline: "Each scene shows whose idea it is, and whose hands made it",
    endHeadline: "Who made each scene",
    actors: {
      you: { name: "Me", about: "My own thought, my own voice" },
      agent: { name: "Claude", about: "The AI agent I make these with" },
      code: { name: "Code", about: "My own code, the same every time it runs" },
      source: {
        name: "A source",
        about: "Someone else's work, named in the notes",
      },
    } satisfies Record<Actor, { name: string; about: string }>,
    grammar: {
      origin: "Filled: whose idea it is",
      wording: "Half filled: whose words say it",
      hand: "Outlined: whose hands made what you see",
    },
    grammarShort:
      "Filled: whose idea · half filled: whose words · outlined: whose hands",
    scene: (n: number): string => String(n),
    linkLabel: "Every scene, and how to read it:",
  },
  /** What the game cards say inside the video, and each one's name. */
  gameCard: {
    templates: {
      stat: {
        name: "Situation",
        about:
          "The down, the distance, the margin and the time left, for one team.",
      },
      score: {
        name: "Score",
        about:
          "The score at that moment, the visitors over the home team, the leader's points in yellow.",
      },
      scenario: {
        name: "Scenario",
        about:
          "One of the fixed game-week scenarios: its icon and its name as the catalog has them, and how it came out, when that is known.",
      },
      chain: {
        name: "Chain",
        about:
          "Two to four outcomes, one leading to the next: each a scenario and how it came out, or a few plain words.",
      },
      path: {
        name: "Ways in",
        about:
          "From Playoff Delta's week: how many more wins get the team in, and the best seed each can reach.",
      },
    } satisfies Record<GameCardTemplate, { name: string; about: string }>,
    quarter: quarterName,
    downAndDistance: (down: number, toGo: number | "goal"): string =>
      `${ordinal(down)} and ${toGo}`,
    margin: (points: number): string =>
      points === 0
        ? "Tied"
        : points > 0
          ? `Up ${points}`
          : `Down ${Math.abs(points)}`,
    left: (clock: string): string => `${clock} left`,
    halftime: "Halftime",
    final: "Final",
    pathKicker: (week: number): string => `Playoff Delta · week ${week}`,
    pathHeadline: (team: string): string => `How ${team} gets in`,
    wins: (more: number): string =>
      more === 0 ? "Lose out" : `Win ${more} more`,
    seed: (seed: number): string => `as high as the ${ordinal(seed)} seed`,
    noWayIn: "No way in is left",
  },
  /** What each status badge means, as it spells itself out. */
  badges: {
    main: "on main",
    pr: "open PR · may change",
    next: "planned, not built",
    gap: "known gap",
    you: "a step only you do",
  } satisfies Record<BadgeState, string>,
  /** A pause card's fixed words (`./cheat-sheet`'s sheet-v2). */
  pauseCard: {
    assumes: "Assumes:",
    does: "Does:",
    doesnt: "Doesn't:",
    /** A step's label: its number, and the device it happens on. */
    step: (n: number, on?: "laptop" | "phone"): string =>
      on === undefined
        ? `Step ${String(n)}`
        : `${String(n)} · ${on === "laptop" ? "On the laptop" : "On the phone"}`,
  },
  /** The rule card's fixed words, around its sources (`./rule`). */
  rule: {
    today: "what's true today = this card",
    age: "card age ↑",
    trust: "trust in",
    falls: "↓",
    slowest: "decays slowest",
    disagree: "if they disagree:",
    wins: "wins",
  },
  /** What the preview mark says inside a template's preview. */
  previewMark: "Preview, sample data",
  /** The page the end card links to. */
  record: {
    title: "Who made each scene",
    intro: [
      "I make these videos with Claude, an AI agent, and with code I wrote. Each one carries a small mark beside the picture that says, scene by scene, whose idea it is, whose words say it, and whose hands made what is on screen.",
      "The key below is the one each video opens with. The record beside it is the video's own, read from the link at its end, scene by scene in order.",
    ],
    keyHeading: "How to read the mark",
    keyLabel: "The key each video opens with",
    recordHeading: "This video's record",
    recordLabel: "The record of each scene, as the video's end card shows it",
    noRecord:
      "This link carries no record. The link at the end of a video names its scenes; open that one to see them here.",
    tooLong:
      "This link names more scenes than a video's record holds, so it isn't one a video printed. Check it against the end of the video.",
    listHeading: "Each scene, in words",
  },
} as const

/** One scene of a video's record, as the end card's cells say it. */
export function sceneLine(n: number, s: SceneRecord): string {
  const hands =
    s.hands.length === 0
      ? "no hands named"
      : `made by ${listed(s.hands.map((h) => by[h]))}`
  return `Scene ${n}: ${whose[s.origin]} idea, ${whose[s.wording]} words, ${hands}.`
}
