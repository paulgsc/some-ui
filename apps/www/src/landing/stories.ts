/** A calendar day, `YYYY-MM-DD`. */
type IsoDay = `${number}-${number}-${number}`

/** The same story catalog drives the capture export and the portfolio. */
export type PortfolioStory = {
  readonly id: string
  readonly title: string
  readonly unit: string
  readonly purpose: string
  readonly walk: string
  /**
   * The day this app, or the version of it the story shows, went out new
   * (C2370). The shown story with the newest day leads the work and carries
   * the "Latest drop" badge (`leadWithLatest`); a story without one keeps
   * its place. A new app's story sets it, and nothing else does.
   */
  readonly dropped?: IsoDay
  readonly beats: ReadonlyArray<
    readonly [frame: string, title: string, caption: string]
  >
}

/** Each visible beat uses exactly one capture from its own scenario. */
export const PORTFOLIO_STORIES: ReadonlyArray<PortfolioStory> = [
  {
    id: "essay-did-not-render",
    title: "My video essay didn't render",
    unit: "MAKING A VIDEO",
    purpose:
      "I don’t want to remake a whole video because my server missed one recording.",
    walk: "renders",
    beats: [
      [
        "Waiting for an oven",
        "Waiting and failing look different",
        "I open the queue before touching anything. One video is just waiting for room on the server, so there's no reason to restart it.",
      ],
      [
        "One that couldn't finish",
        "I find the essay that actually stopped",
        "The failed essay is listed separately from the jobs still waiting. One of its spoken cards depends on a recording Home couldn't make out.",
      ],
      [
        "Run it again",
        "One recording stopped the render",
        "I can ask my server to listen again, then send the same essay back in line. I don't have to remake it.",
      ],
    ],
  },
  {
    id: "file-host-says-no",
    title: "Why is my service saying no?",
    unit: "RUNNING MY SERVER",
    purpose:
      "I want to know what the server is refusing before I raise a limit or restart it.",
    walk: "home-portfolio",
    beats: [
      [
        "Requests by outcome",
        "Some requests work; others are refused",
        "The dashboard shows a burst of refused requests alongside successful ones. That tells me the whole service isn't down.",
      ],
      [
        "Refusals by reason",
        "I check why the service said no",
        "The chart splits the reasons. Turning away too many requests from one client is different from turning away work because the server is busy.",
      ],
      [
        "The limiter's tokens",
        "The request allowance dips at the same time",
        "Available tokens dip at the same point. I'd check who was hitting the limiter before raising it.",
      ],
    ],
  },
  {
    id: "rust-before-i-decide",
    title: "I work through a Rust decision",
    unit: "RUST ROUNDS",
    purpose:
      "I want to be able to explain my fix, as well as get the code to compile.",
    walk: "rust-rounds",
    beats: [
      [
        "A ticket, read",
        "A print job needs an address",
        "A print loop needs each label's address, but Rust refuses the first approach.",
      ],
      [
        "An exercise, at the desk",
        "I test a smaller version first",
        "The small exercise lets me check when Rust can make a copy on its own, before I touch the print loop.",
      ],
      [
        "An option picked",
        "I make a choice I can explain",
        "I choose to derive Copy rather than clone the address each time.",
      ],
      [
        "Looked over before sending",
        "My explanation stays on my phone",
        "I can play my reasoning back before sending it. For now the take stays on my phone.",
      ],
    ],
  },
  {
    id: "practice-an-interview",
    title: "I rehearse one interview answer",
    unit: "INTERVIEW PRACTICE",
    purpose:
      "An answer can read well on paper and still ramble when I say it out loud.",
    walk: "jobs",
    beats: [
      [
        "Today's question",
        "I start with one interview question",
        "Today's prompt is “Walk me through your background.” I get a specific question to practice instead of a blank page.",
      ],
      [
        "Recording",
        "I answer as if I were on the call",
        "The app records a short take instead of turning it into a writing exercise.",
      ],
      [
        "Played back",
        "I hear what I’d change next time",
        "I play the saved take back to hear what I'd change next time.",
      ],
    ],
  },
  {
    id: "prepare-an-application",
    title: "I prepare one job application",
    unit: "LOOKING FOR WORK",
    purpose:
      "I want to spend my time on jobs that fit, instead of starting every application from scratch.",
    walk: "jobs",
    beats: [
      [
        "This morning's picks",
        "Four openings to read first",
        "The app reviewed 37 postings and put four on my shortlist. I start by reading one closely.",
      ],
      [
        "One pick, read",
        "I see what fits and what doesn't",
        "The app says I cover 8 of 12 requirements. I read its evidence before I decide.",
      ],
      [
        "The résumé, built",
        "I leave with an application I can finish",
        "The app prepares a tailored résumé and the details I need for the form. I still decide whether to send it.",
      ],
    ],
  },
  {
    id: "practice-korean",
    title: "I practice Korean before work",
    unit: "LEARNING KOREAN",
    purpose:
      "I want to practice choosing what to say to someone, in the moment.",
    walk: "hangul-topik",
    beats: [
      [
        "A Korean story opens",
        "I read a short scene in Hangul",
        "The sample drama gives me a situation to read in Hangul.",
      ],
      [
        "Choosing a polite Korean reply",
        "I choose how politely to answer",
        "I choose a reply based on who I'm speaking to.",
      ],
      [
        "Seeing the consequence",
        "My reply changes what happens next",
        "The exercise shows how my wording steers the next scene.",
      ],
    ],
  },
  {
    // The redesigned Clock (#3937): Now's guess, one piece corrected, the
    // practice that fits, and Today, walked on a made-up Monday morning
    // (packages/video-motion/src/walk/clock.ts).
    id: "clock-guesses-my-day",
    title: "Clock guesses what I'm doing",
    unit: "TRACKING MY DAY",
    purpose:
      "I want to know where my day goes without filling in a form, and to practice in the time that's free.",
    walk: "clock",
    dropped: "2026-12-15",
    beats: [
      [
        "Clock's guess",
        "It guesses from my plan and what I've told it",
        "Clock proposes where I am and what I'm doing. It stays a guess until I save it.",
      ],
      [
        "Eating, you changed",
        "I fix only the piece it got wrong",
        "It thought I was still getting up. I tap that piece and pick Eating, and the place it had right stays.",
      ],
      [
        "Practice that fits now",
        "It suggests practice that fits",
        "Breakfast usually takes me 35 minutes, so Clock offers interview practice for the time left. I can open it or say Not now.",
      ],
      [
        "Today, said and guessed",
        "Today keeps what I said apart from its guesses",
        "What I said is marked as said. Clock's guesses for the gaps stay guesses until I review them.",
      ],
    ],
  },
]

/**
 * `stories` with the latest drop first (C2370): the one with the newest
 * `dropped` day leads, and the rest keep their order. The same rule orders
 * the static page, the desktop workspace and the phone's cubes, which all
 * read the articles in document order. `latest` is that story, or none
 * when no story carries a day.
 */
export function leadWithLatest<S extends Pick<PortfolioStory, "dropped">>(
  stories: ReadonlyArray<S>
): { readonly order: ReadonlyArray<S>; readonly latest: S | null } {
  const latest = stories.reduce<S | null>(
    (newest, story) =>
      story.dropped !== undefined &&
      (newest?.dropped === undefined || story.dropped > newest.dropped)
        ? story
        : newest,
    null
  )
  return {
    order:
      latest === null
        ? stories
        : [latest, ...stories.filter((story) => story !== latest)],
    latest,
  }
}

export function storyStill(story: PortfolioStory, beat: number): string {
  return `stills/stories/${story.id}-${String(beat + 1)}.png`
}

/** Optional final-beat recordings are checked and emitted by the Pages build. */
export function storyRecording(story: PortfolioStory): string {
  return `clips/stories/${story.id}.mp4`
}
