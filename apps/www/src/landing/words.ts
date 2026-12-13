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

/**
 * One gap card: one visual and one line on why. A gap is a question I am
 * investigating, so its title asks it (#3792, C1923).
 */
export type GapWords = {
  readonly id: "page-filter" | "cores"
  readonly title: string
  readonly line: string
  /** A still, always: a gap shows a picture, not a clip. */
  readonly visual: `stills/${string}.png`
  /** What the still is, under it once the build carries it. */
  readonly visualNote: string
  /** What the drawn visual is, said on it until then. */
  readonly drawingNote: string
  readonly evidence: string
  readonly evidenceLinks?: ReadonlyArray<{
    readonly label: string
    readonly href: string
  }>
  readonly details: ReadonlyArray<{
    readonly title: string
    readonly paragraphs: ReadonlyArray<string>
    readonly code?: string
  }>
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
      "I built an Android app for things I do every week: practice for interviews, study Korean, keep up with Rust, make videos, look for work, and keep track of my day.",
    previousBeat: "Previous step",
    nextBeat: "Next step",
    watchRecording: "Watch recording",
    cubeSteps:
      "Story steps. Swipe, use the arrow keys, or select a step below.",
    chooseStep: "Choose a story step",
    step: (at, of) => `Step ${String(at)} of ${String(of)}`,
    replayStep: (step) => `${step}: replay recording`,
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
      line: "I built Page Filter to make bright websites easier on my eyes. On GitHub, a hover card or sidebar can flash white even after the page is dark. A long Actions log can make the tab stop responding. The extension needs to handle changes without making the page harder to use.",
      visual: "stills/page-filter-github.png",
      visualNote: "GitHub capture under Page Filter.",
      drawingNote: "Drawing: the page goes dark, one part stays white",
      evidence:
        "Reported on GitHub: bright hover cards, flicker when a sidebar opens or a page changes, and a tab that becomes unresponsive on a long Actions log. These are separate symptoms. A verified failure frame and a performance trace are not yet attached.",
      evidenceLinks: [
        {
          label: "GitHub profile for the hover and navigation checks",
          href: "https://github.com/paulgsc",
        },
        {
          label: "Page Filter's source, at a fixed commit",
          href: "https://github.com/paulgsc/some-ui/tree/2c6f38585ba9cbb546ea9e5b81c520c92966d21c/extensions/some-filter",
        },
      ],
      details: [
        {
          title: "The page does not have a final inventory",
          paragraphs: [
            "The vendor owns the DOM and its styles. Hover cards, dialogs, sidebars and replacement routes can appear, change or disappear after any scan. A node can also change color without being replaced. There is no time at which a scan can enumerate every element that will matter later.",
            "The goal is continuity while the vendor UI changes, not a successful sweep of the initial document.",
          ],
        },
        {
          title:
            "Visual coverage: distinguish insertion, restyling and compositing",
          paragraphs: [
            "Record a light GitHub profile with the same viewport and interaction, with and without the extension active. Keep first frames for the hover card, drawer and route changes. Record the browser and exact filter mode.",
            "Legacy root inversion normally applies to a newly inserted ordinary descendant without a rescan. A white frame in that mode is not, by itself, evidence of a missed DOM node. Check the applied style, the filter mode, and where the surface is painted before deciding which path missed it.",
          ],
          code: "Compare the same interaction: extension off / extension on.\nObserve the first painted frame as well as the settled screenshot.",
        },
        {
          title: "Main-thread work: measure the Actions-log failure separately",
          paragraphs: [
            "On a dense Actions log, I have seen the tab stop responding. Capture a Performance trace with the extension off and on, on the same log. Attribute long tasks to the page or the extension; record callback counts, repeated walks and memory or exception data if present.",
            "Repeated observer work, deep traversal, or feedback from the extension's own writes are hypotheses. A slow or killed tab is not proof of JavaScript stack overflow, heap exhaustion or a browser node limit. Keep those failure modes distinct in the trace.",
          ],
        },
        {
          title: "What a fix must guarantee",
          paragraphs: [
            "Coalesce repeated work for the same region, set a bound on work per turn, and stop work for nodes that are detached or superseded by navigation. The extension's own writes should not keep scheduling another pass.",
            "Check both outputs: no bright frame on the selected GitHub interaction, and continued scroll and input while a large log expands. A visually correct page that becomes unresponsive still fails.",
          ],
        },
      ],
    },
    {
      id: "cores",
      title: "Can I keep using my apps while a video renders?",
      line: "My home server has four CPU cores. A video render can compete with the apps I'm using, so I'm investigating which work actually waits when the machine gets busy.",
      visual: "stills/cores.png",
      visualNote:
        "Grafana panel from the server's own dashboard, using sample telemetry, not a live incident.",
      drawingNote:
        "Drawing of my server's CPU panel on sample data: busy and waiting, of 4 cores",
      evidence:
        "Sample-data preview: busy cores and work waiting for CPU on a four-core machine.",
      details: [
        {
          title: "Question and test case",
          paragraphs: [
            "A rise in utilization does not show who waited or prove the renderer caused it. In this sample, the render job shares four CPUs with interactive work. The dashboard separates time spent running from work that wanted a core and could not get one.",
          ],
        },
        {
          title: "What I would compare",
          paragraphs: [
            "Line up the render's start, runnable work waiting on CPU, and the interactive service's request latency in the same interval. Check per-container CPU throttling too: a capped container can wait even when the machine still has headroom.",
          ],
          code: "render start → runnable wait / throttling → interactive request latency",
        },
        {
          title: "What is still open",
          paragraphs: [
            "This figure is generated from a fixture. It proves what the dashboard can distinguish, not how often this happens on the live box. The next measurement is a render with a representative interactive workload, compared against the same workload with no render running.",
          ],
        },
      ],
    },
  ],
}
