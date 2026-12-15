import type { ComicPanel, InvestigationId } from "./investigation-comic.ts"
import type { IsoDay } from "./stories.ts"

/**
 * The landing's words (PAGES, #3401): the public site's front page, a CV for
 * whoever is sent the link. One table, so a review reads every sentence the
 * page says in one place, in the owner's first-person voice (CLAUDE.md, "Say
 * what it is"). The person's facts (name, contact, roles, dates, education)
 * are not here: they come from the résumé's own data (`render.ts`).
 *
 * A clip or a picture is a build-time asset of the Pages build (C1055): each
 * slot names its asset by key, and until that asset exists the slot draws the
 * placeholder this table describes. The show's words (its episodes and
 * scenes) are `show.ts`'s, beside the script they belong to.
 */

/**
 * What a feature offers beside its claim (#3792, C1919), one case of one
 * family: the code that proves the claim, by a link to it on GitHub, or a
 * demo, the clip by key, played with explicit controls.
 */
type FeatureAction =
  | {
      readonly kind: "proof"
      readonly label: string
      /** A permalink to one commit's lines, so it reads the same forever. */
      readonly href: `https://github.com/paulgsc/${string}/blob/${string}`
    }
  | {
      readonly kind: "demo"
      /** The button's words, given the clip's length in whole seconds when the build read it. */
      readonly label: (seconds: number | null) => string
      readonly clip: `clips/${string}.mp4`
      /** What a screen reader hears of the clip once it plays in place. */
      readonly clipLabel: string
    }

/**
 * A project the landing leads with (#3792): one sharp picture, the claim it
 * makes in a few lines that stay put, and what a reader can open to check
 * it. The show below (`show.ts`) is the extra, not the way in.
 */
export type FeatureWords = {
  readonly id: "server" | "android"
  readonly kicker: string
  readonly title: string
  /** The claim, a line each, under the picture and always shown. */
  readonly lines: readonly [string, string]
  readonly picture: {
    readonly still: `stills/${string}.png`
    readonly alt: string
    /** Said under the picture: what it is, and that it is sample data. */
    readonly note: string
  }
  readonly actions: ReadonlyArray<FeatureAction>
}

export type GapWords = {
  readonly id: InvestigationId
  readonly title: string
  readonly status: string
  readonly summary: string
  readonly brief: string
  readonly panels: ReadonlyArray<ComicPanel>
  readonly writeup: `investigations/${InvestigationId}/`
}

/** Everything the landing says that is not a fact from the résumé. */
export type LandingWords = {
  readonly title: string
  readonly description: string
  readonly role: string
  readonly resume: string
  /** The HTML résumé's link, beside the PDF's (#3792). */
  readonly resumePage: string
  readonly lede: string
  readonly photoAlt: string
  /** The mochi's button, which sends it a hug (C1187). */
  readonly hug: string
  readonly projectsTitle: string
  readonly portfolio: {
    readonly nav: string
    readonly work: string
    readonly investigations: string
    readonly artifacts: string
    readonly pause: string
    readonly resume: string
    readonly stories: string
    readonly storyIntro: string
    readonly previousBeat: string
    readonly nextBeat: string
    /** The next control, when the next step is the story's recording. */
    readonly watchRecording: string
    /** A story's steps turned as a cube, where the stage is not shown. */
    readonly cubeSteps: string
    readonly chooseStep: string
    readonly step: (at: number, of: number) => string
    /** The dot of the step being shown, when that step is the recording. */
    readonly replayStep: (step: string) => string
    /** The badge on the story that leads the work, the newest app (C2370). */
    readonly latestDrop: string
    /** Beside the badge: the day it went out. */
    readonly droppedOn: (day: IsoDay) => string
  }
  /** The projects the landing leads with, each a claim beside its picture (#3792). */
  readonly features: ReadonlyArray<FeatureWords>
  /** The show's heading, under the features: every project, a scene at a time. */
  readonly showTitle: string
  /**
   * The phone's deck of the show's scenes (C1422): its name, how a reader
   * turns it, and the line a screen reader hears once a turn has landed.
   */
  readonly deck: {
    readonly label: string
    readonly dots: string
    readonly hint: string
    readonly landed: (scene: string, at: number, of: number) => string
  }
  readonly gapsTitle: string
  readonly experienceTitle: string
  readonly skillsTitle: string
  readonly educationTitle: string
  readonly independentNote: string
  readonly skills: string
  readonly footerKeeps: string
  /** The theme picker's name, and its first choice: the device's own theme (C1184). */
  readonly theme: string
  readonly themeDevice: string
  /** What the dashboard band's captions say of every row (C1443): its numbers are made up. */
  readonly rowSample: string
  readonly gaps: ReadonlyArray<GapWords>
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const

/**
 * `day` as a reader says it, "15 December 2026". A table of its own, not
 * `Intl`, so the built page is the same bytes whatever ICU the build has.
 */
function calendarDay(day: IsoDay): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  const name = match === null ? undefined : MONTHS.at(Number(match[2]) - 1)
  if (match === null || name === undefined)
    throw new Error(`Not a calendar day: ${day}`)
  return `${String(Number(match[3]))} ${name} ${match[1]}`
}

export const LANDING_WORDS: LandingWords = {
  title: "Paul Gathondu, software engineer",
  description:
    "Paul Gathondu, software engineer in backend and event-driven systems, in Rust and TypeScript: what I built and use every day, each with its proof or a demo, what I'm investigating, experience, résumé and contact.",
  role: "Software engineer · Rust and TypeScript",
  resume: "Résumé (PDF)",
  resumePage: "Résumé (web page)",
  lede: "I build backend and event-driven systems in Rust, and apps in TypeScript and React. These are my own work, public, and I use them every day.",
  photoAlt: "Paul Gathondu",
  hug: "Send Mochi a hug",
  projectsTitle: "What I built and use every day",
  portfolio: {
    nav: "Portfolio sections",
    work: "Work",
    investigations: "Investigations",
    artifacts: "Artifacts",
    pause: "Pause rotation",
    resume: "Resume rotation",
    stories: "Apps I built for everyday life",
    storyIntro:
      "I use them to track my day, practice job interviews, study Korean, and make videos. Pick a story to see one in action.",
    previousBeat: "Previous step",
    nextBeat: "Next step",
    watchRecording: "Watch recording",
    cubeSteps:
      "Story steps. Swipe, use the arrow keys, or select a step below.",
    chooseStep: "Choose a story step",
    step: (at, of) => `Step ${String(at)} of ${String(of)}`,
    replayStep: (step) => `${step}: replay recording`,
    latestDrop: "Latest drop",
    droppedOn: (day) => `New on ${calendarDay(day)}`,
  },
  features: [
    {
      id: "server",
      kicker: "At home",
      title: "file_host, my Rust web service",
      lines: [
        "When more work arrives than it has room for, it answers with a 503 instead of keeping the request waiting, and counts the refusal on its own, so rejected work never reads as fast success.",
        "The test I link sends it a storm past every limit and checks that every request is answered in time, either served or refused.",
      ],
      picture: {
        still: "stills/server/rows/02.png",
        alt: "file_host's traffic row: requests by outcome (served, 4xx, 5xx, refused), latency by route, and errors",
        note: "Traffic, latency and errors, on file_host's dashboard",
      },
      actions: [
        {
          kind: "proof",
          label: "Read the test",
          href: "https://github.com/paulgsc/server/blob/9aee48cd9e67efce4c64c418e5c4cd99dd1173be/apps/servers/file_host/src/admission.rs#L231-L245",
        },
      ],
    },
    {
      id: "android",
      kicker: "On my phone",
      // Its own heading, not the show's episode title: a reader hears each
      // episode once (no-egress.spec).
      title: "Interview practice in my Android app",
      // The interview week's chapter of the Jobs walkthrough, quoted
      // (apps/www/tests/walk/jobs-walkthrough.json; show.test holds them equal).
      lines: [
        "Interviewing is a skill, so I practise it like one.",
        "Each week, a made-up company sends a week of questions, and I answer them out loud, wherever I am.",
      ],
      picture: {
        still: "stills/android/09.png",
        alt: "The app's Interview tab: today's question, and a button to tap and talk",
        note: "The interview week, on my phone",
      },
      actions: [
        {
          kind: "demo",
          // The length is the clip's own, read from its file when the site
          // is built, so a re-render can't leave the button wrong.
          label: (seconds) =>
            seconds === null
              ? "Watch the demo"
              : `Watch ${String(seconds)}-second demo`,
          clip: "clips/android/stop-3.mp4",
          clipLabel:
            "A demo of the interview week: the week's questions, today's question, a take recorded, kept and played back",
        },
      ],
    },
  ],
  showTitle: "Every project, a scene at a time",
  deck: {
    label: "What I built, a scene at a time",
    dots: "Scenes",
    hint: "Swipe, use the arrow keys, or pick a dot to turn to another scene",
    landed: (scene, at, of) => `${scene}, scene ${String(at)} of ${String(of)}`,
  },
  gapsTitle: "What I'm investigating",
  experienceTitle: "Experience",
  skillsTitle: "Skills",
  educationTitle: "Education",
  independentNote:
    "The projects above, with CI that runs only what a change touches and a contract check that fails a server pull request which would break the app.",
  skills:
    "Rust, TypeScript, React, Node.js, SQL, Python, Axum, Tokio, Redis, NATS, Docker, GitHub Actions, Grafana, Prometheus, Vitest, Playwright",
  footerKeeps: "This page keeps nothing about you.",
  theme: "Theme",
  themeDevice: "As your device is set",
  rowSample: "sample data",
  gaps: [
    {
      id: "page-filter",
      title: "Can dark mode keep up with GitHub?",
      panels: [
        {
          id: "01",
          mochi: "happy",
          tin: "curious",
          says: [
            [
              "mochi",
              "White pages strain my eyes. I built Page Filter to change that.",
            ],
            ["tin", "Why not use the site's own dark mode?"],
          ],
        },
        {
          id: "02",
          inset: "settled",
          insetNote: "GitHub, with Page Filter on",
          mochi: "neutral",
          tin: "happy",
          says: [
            [
              "mochi",
              "Bright white text still strains my eyes. I use softer gray on dark.",
            ],
            ["tin", "Oh, you soften the words, too."],
          ],
        },
        {
          id: "03",
          inset: "flash",
          insetNote: "The next issue, its first frame. Real capture.",
          mochi: "frustrated",
          tin: "perplexed",
          says: [
            ["mochi", "But watch what happens when I click to the next issue…"],
            ["tin", "Whoa! What was that white box?"],
          ],
        },
        {
          id: "04",
          mochi: "issue",
          tin: "anxious",
          says: [
            [
              "mochi",
              "GitHub draws the new part before my extension can darken it. A third of a second of white.",
            ],
            ["tin", "Every time?"],
            ["mochi", "Five times out of five."],
          ],
        },
        {
          id: "05",
          inset: "log",
          insetNote: "A 30,000-line build log: the extension's work in orange",
          mochi: "angry",
          tin: "perplexed",
          says: [
            [
              "mochi",
              "And on a huge build log, it checks so much that the page freezes. A click took 8.6 seconds.",
            ],
            ["tin", "So it reacts too late, and works too hard?"],
          ],
        },
        {
          id: "06",
          mochi: "intuition",
          tin: "happy",
          says: [
            [
              "mochi",
              "Yes. The fix: put the dark theme in place before anything is drawn, so there's nothing to catch up on.",
            ],
            ["tin", "Show me the details!"],
          ],
        },
      ],
      summary:
        "I soften bright text as well as backgrounds. On GitHub, Page Filter can still flash white or stall on long logs.",
      brief:
        "White backgrounds strain my eyes, and bright white text on a dark page can too. Page Filter gives me softer gray text on a dark background. My GitHub tests found white flashes lasting about a third of a second and an 8.6-second click on a long build log. I’m working on applying the palette before new content is drawn.",
      status: "Open. Measured on GitHub; the fix is in progress.",
      writeup: "investigations/page-filter/",
    },
    {
      id: "cores",
      title: "Can I keep using my apps while a video renders?",
      panels: [
        {
          id: "01",
          mochi: "happy",
          tin: "curious",
          says: [
            [
              "mochi",
              "My home server is one small computer with four cores. It runs my apps and renders my videos.",
            ],
            ["tin", "Both at once?"],
          ],
        },
        {
          id: "02",
          inset: "cores",
          insetNote: "My server's CPU chart, on a made-up week. Sample data.",
          mochi: "hesitation",
          tin: "curious",
          says: [
            [
              "mochi",
              "A render can take hours. Green is how busy the cores are; yellow is work waiting for a core.",
            ],
            ["tin", "So who waits?"],
          ],
        },
        {
          id: "03",
          mochi: "intuition",
          tin: "perplexed",
          says: [
            [
              "mochi",
              "I set the rule: my apps go first. The video pauses and waits its turn.",
            ],
            ["tin", "Does it really work that way?"],
          ],
        },
        {
          id: "04",
          mochi: "question",
          tin: "happy",
          says: [
            [
              "mochi",
              "That's what I'm measuring. So far the box sits idle most of the time, and my own code slows it more than the hardware.",
            ],
            ["tin", "So you fix the code first?"],
          ],
        },
        {
          id: "05",
          mochi: "ceremonious",
          tin: "happy",
          says: [
            [
              "mochi",
              "Exactly. New hardware comes last, once I can predict what it would buy.",
            ],
            ["tin", "Show me the details!"],
          ],
        },
      ],
      summary:
        "I put my apps ahead of video rendering. Now I’m measuring whether they stay responsive on four cores.",
      brief:
        "My four-core server runs my apps and renders my videos. The apps come first; video should wait when they need the cores. I’m measuring whether that holds on my own machine, and whether the bottleneck is my code or the hardware.",
      status:
        "Open. Policy in place; the measurement on the real machine is next.",
      writeup: "investigations/cores/",
    },
  ],
}
