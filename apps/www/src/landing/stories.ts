/** The same story catalog drives the capture export and the portfolio. */
export type PortfolioStory = {
  readonly id: string
  readonly title: string
  readonly unit: string
  readonly walk: string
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
    walk: "renders",
    beats: [
      [
        "Waiting for an oven",
        "I check the render queue.",
        "One essay is just waiting for room. That's not the one I'm looking for.",
      ],
      [
        "One that couldn't finish",
        "I find the one that stopped.",
        "This one stopped: Home couldn't make out a recording it needs.",
      ],
      [
        "Run it again",
        "I open the failed run.",
        "I need to ask Home to hear the take again before I can send the essay back in line.",
      ],
    ],
  },
  {
    id: "file-host-says-no",
    title: "Why is my service saying no?",
    unit: "RUNNING MY SERVER",
    walk: "home-server",
    beats: [
      [
        "Requests by outcome",
        "I check what the service returned.",
        "I spot a burst of refusals even while other requests are still being served.",
      ],
      [
        "Refusals by reason",
        "I split refusals by cause.",
        "I check the refusal breakdown: rate limiting is tracked separately from load shedding.",
      ],
      [
        "The limiter's tokens",
        "I check the rate limiter separately.",
        "Available tokens dip at the same point. I'd check who was hitting the limiter before raising it.",
      ],
    ],
  },
  {
    id: "rust-before-i-decide",
    title: "I work through a Rust decision",
    unit: "RUST ROUNDS",
    walk: "rust-rounds",
    beats: [
      [
        "A ticket, read",
        "I open one Rust ticket.",
        "A print loop needs each label's address, but Rust refuses the first approach.",
      ],
      [
        "An exercise, at the desk",
        "I try the exercise first.",
        "I test what Copy means for a struct with plain fields.",
      ],
      [
        "An option picked",
        "I choose a tradeoff.",
        "I choose to derive Copy rather than clone the address each time.",
      ],
      [
        "Looked over before sending",
        "I review what I said.",
        "I can play my reasoning back before sending it. For now the take stays on my phone.",
      ],
    ],
  },
  {
    id: "practice-an-interview",
    title: "I rehearse one interview answer",
    unit: "INTERVIEW PRACTICE",
    walk: "jobs",
    beats: [
      [
        "Today's question",
        "I open today's question.",
        "Today's prompt: “Walk me through your background.”",
      ],
      [
        "Recording",
        "I say the answer out loud.",
        "The app records a short take instead of turning it into a writing exercise.",
      ],
      [
        "Played back",
        "I listen to how it landed.",
        "I play the saved take back to hear what I'd change next time.",
      ],
    ],
  },
  {
    id: "prepare-an-application",
    title: "I prepare one job application",
    unit: "LOOKING FOR WORK",
    walk: "jobs",
    beats: [
      [
        "This morning's picks",
        "I open my shortlist.",
        "I start with a few picks instead of an open-ended search.",
      ],
      [
        "One pick, read",
        "I check the match and the gaps.",
        "The app says I cover 8 of 12 requirements. I read its evidence before I decide.",
      ],
      [
        "The résumé, built",
        "I get the materials ready.",
        "I have a tailored résumé and a paste kit. I haven't submitted anything.",
      ],
    ],
  },
]

export function storyStill(story: PortfolioStory, beat: number): string {
  return `stills/stories/${story.id}-${String(beat + 1)}.png`
}
