/**
 * Runs the viewers of an essay's review (`./review-essay`): fresh models who
 * read its opening among openings the owner has judged, and stretches of it
 * alone. `@some-ui/video-render`'s `essay-panel` reads what they said.
 */
import { shuffledBySeed } from "@some-ui/core-utils"
import {
  inOwnOrder,
  openingOf,
  openingVerdict,
  stretchesOf,
  stretchVerdict,
  ViewedOpeningSchema,
  ViewedStretchSchema,
} from "@some-ui/video-render"
import type {
  ESSAY_PANEL_POLICY,
  EssayPanel,
  JudgedOpening,
  ViewedOpening,
} from "@some-ui/video-render"
import { z } from "zod"

import { fail } from "./command"

/** Asks a viewer, and reads the answer as `schema`. */
export type AskViewer = <T>(prompt: string, schema: z.ZodType<T>) => Promise<T>

/** Who is scrolling: different people, so one who loves the subject is one voice. */
const VIEWERS = [
  "a tired nurse scrolling after a shift",
  "a senior software engineer who has heard every pitch",
  "a student who puts things off",
  "a retired teacher who hates being talked down to",
  "a designer with a short temper for filler",
  "a shop worker on a lunch break",
  "someone who only stops for things they haven't seen before",
  "a parent with a child asking for the phone",
  "a sceptic who assumes every video is selling something",
  "a hobbyist who loves how things are made",
] as const satisfies { readonly length: typeof ESSAY_PANEL_POLICY.viewers }

const SCROLLING =
  "You are scrolling a feed of videos on your phone. Nobody asked you to watch any of them, and there is always another one. Be honest, not polite."

/** What `who` makes of each opening, in the order given. */
async function viewOpenings(
  ask: AskViewer,
  who: string,
  openings: ReadonlyArray<string>
): Promise<Array<ViewedOpening>> {
  const order = shuffledBySeed(
    openings.map((_, i) => i),
    Math.floor(Math.random() * 2 ** 32)
  )
  const { videos } = await ask(
    [
      `You are ${who}. ${SCROLLING}`,
      `These are the first words of ${String(openings.length)} videos, as you'd hear them.`,
      ...order.map(
        (at, i) =>
          `<video number="${String(i + 1)}">\n${openingOf(openings[at] ?? "")}\n</video>`
      ),
      'For each video, in this order: would you still be watching at the end of these words? If you left, quote the exact words you left at. How much do you want the next minute, from 0 (not at all) to 10 (couldn\'t stop)? Reply with only JSON: {"videos": [{"number": 1, "stays": true or false, "leftAt": "the words" or null, "wants": 0 to 10}, ...]}',
    ].join("\n\n"),
    z.object({
      videos: z
        .array(ViewedOpeningSchema)
        .refine(
          (all) =>
            all.length === openings.length &&
            openings.every((_, i) => all.some((v) => v.number === i + 1)),
          "each video once, by its number"
        ),
    })
  )
  return inOwnOrder(order, videos).map(
    (v) => v ?? fail(["a viewer left an opening out: run it again"])
  )
}

/** What the viewers make of the script that says `words`; stops where the run is void. */
export async function panelOf(
  ask: AskViewer,
  words: string,
  judged: ReadonlyArray<JudgedOpening>
): Promise<EssayPanel> {
  const openings = [words, ...judged.map((o) => o.words)]
  const viewed = await Promise.all(
    VIEWERS.map((who) => viewOpenings(ask, who, openings))
  )
  const at = (i: number): Array<ViewedOpening> => viewed.map((v) => v[i])
  const verdict = openingVerdict(
    at(0),
    judged.map((opening, i) => ({ opening, viewed: at(i + 1) }))
  )
  for (const o of verdict.judged)
    console.log(
      `judged ${o.liked ? "liked" : "rejected"}, ${o.name}: ${String(o.stayed)} stayed, wants ${o.wants.toFixed(1)}`
    )
  const { bar } = verdict
  if (bar === null)
    fail([
      "void: the viewers didn't put every opening the owner liked above every one they rejected, so they can't judge this one. Run it again.",
    ])
  const stretches = await Promise.all(
    stretchesOf(words, Math.random).map(async (stretch) =>
      stretchVerdict(
        stretch,
        await Promise.all(
          VIEWERS.map((who) =>
            ask(
              `You are ${who}. ${SCROLLING}\n\nYou land in the middle of a video and hear only this, about 15 seconds of it:\n\n<heard>\n${stretch}\n</heard>\n\nWhat one thing do you take away from just that, in a few words, or null if nothing? Would you stop scrolling for it? Reply with only JSON: {"takes": "..." or null, "stops": true or false}`,
              ViewedStretchSchema
            )
          )
        )
      )
    )
  )
  return { opening: { ...verdict, bar }, stretches }
}
