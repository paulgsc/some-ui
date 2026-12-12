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
  readonly visualNote: string
  readonly evidence: string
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
      "I use them to practice job interviews, study Korean, and make videos. Pick a story to see one in action.",
    previousBeat: "Previous step",
    nextBeat: "Next step",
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
      title: "Why does a menu stay bright in dark mode?",
      line: "I built a browser extension to dim bright pages. On YouTube, a menu was reported staying white while the rest of the page went dark. I want to stop that without breaking the site.",
      visual: "stills/page-filter-guest-control.png",
      visualNote:
        "Control capture: the signed-out YouTube Settings menu also turns dark. This is not the reported failure.",
      evidence:
        "Open report #1191: a bright YouTube menu. The signed-out Settings menu worked in a fresh check; the original account or notifications report remains unverified.",
      details: [
        {
          title: "Observation and evidence",
          paragraphs: [
            "The original report describes an account or notifications-style menu staying in its native light styling while the surrounding YouTube page was inverted. Its screenshot is not attached to the public report.",
            "On December 12, a fresh signed-out Chromium run used Page Filter 1.1.0 built from this source (Actions run 49032774180). The YouTube Settings menu and the surrounding page were both dark with Legacy invert on. This is a real negative control, not a recreation of the signed-in report. The older closed-shadow-root fixture tests a different boundary.",
          ],
        },
        {
          title: "What ordinary late DOM insertion does not explain",
          paragraphs: [
            "Legacy mode applies a live CSS filter to the document root. A normal descendant appended after activation is still filtered. Timing by itself therefore does not explain a menu that stays white.",
          ],
          code: "document.documentElement → filter: invert(1)\nordinary descendant inserted later → still filtered",
        },
        {
          title: "What I still need to distinguish",
          paragraphs: [
            "If the menu is promoted to the browser's top layer, how the root filter composites can vary by browser and rendering setup. The issue records conflicting observations from a real browser and headless Chromium. That is a hypothesis about the menu, not its diagnosed cause.",
            "Reproduce on a named browser, extension build, and mode; compare the menu with an ordinary in-page control; then inspect whether the menu is in the top layer, a shadow tree, or another frame. The pass condition is a legible menu without a bright frame or a blocked page.",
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
