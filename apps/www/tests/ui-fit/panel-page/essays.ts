import { LINE_WIDTH_CAP, PROGRAM_LINE_CAP } from "@some-ui/rust-rounds"
import {
  essayFit,
  EssaySchema,
  parseEssay,
  sampleEssay,
} from "@some-ui/video-render"
import type { Essay, EssayPointAnswer } from "@some-ui/video-render"

import {
  edited,
  grown as grownBy,
  once,
  prose as words,
  WORDS_WITH_CODE,
} from "./grown"

/**
 * The essays `../essay-fit.spec.ts` draws (EF1): the template's sample, and
 * the sample with each text the routine writes on a best, beside or deep
 * dive scene grown word by word, a dive's code line by line, and each part
 * of a ticket's question beside a program of the most lines at its widest
 * to the most the model accepts.
 */

const prose = (n: number, from = 0): string => words(n, from, WORDS_WITH_CODE)

/** A line of Rust as wide as `columns`. */
const codeLine = (columns: number, i: number): string => {
  const start = `let w${String(i)} = `
  return `${start}${"m".repeat(Math.max(1, columns - start.length - 1))};`
}

const programOf = (lines: number, columns: number): string =>
  Array.from({ length: lines }, (_, i) => codeLine(columns, i)).join("\n")

export function sample(): Essay {
  const parsed = sampleEssay()
  if (!parsed.ok) throw new Error(parsed.problems.join("; "))
  return parsed.value
}

/** Whether the model and the schema accept `essay`: the fixture's verdict too. */
export const accepted = (essay: Essay): boolean =>
  parseEssay(essay).ok && essayFit(essay).problems.length === 0

const grown = (essay: Essay, set: (draft: Essay, n: number) => void): Essay =>
  grownBy(essay, set, {
    parse: (raw) => EssaySchema.parse(raw),
    accepts: accepted,
  })

/**
 * The sample with points answered by takes of their own (RR24): QM-311's
 * whole take beside point 1's own, QM-312 answered only point by point
 * (its third point left, so unlisted, as version 8 leaves it), and QM-313's
 * silence beside point 2's own, which brings a comparison and one dive, so
 * the beside table cites a take under every kind of row; and QM-311 worked
 * through with every model (RR35), the longest "how you worked" line.
 */
export function byPoints(): Essay {
  const essay = structuredClone(sample())
  const own = (mark: "covered" | "partly"): EssayPointAnswer => ({
    kind: "take",
    transcript: "Said on its own.",
    mark: mark === "covered" ? { mark } : { mark, note: "What it left out." },
    solo: { level: 3, why: "One reason." },
  })
  const answer = (
    ticket: number,
    point: number,
    of: EssayPointAnswer
  ): void => {
    const at = essay.tickets.at(ticket)?.points.at(point)
    if (at === undefined) throw new Error("the sample changed shape")
    at.answer = of
  }
  answer(0, 0, own("covered"))
  const second = essay.tickets.at(1)
  if (second === undefined) throw new Error("the sample changed shape")
  second.answer = { kind: "silence", opened: 1 }
  answer(1, 0, own("partly"))
  answer(1, 1, own("partly"))
  answer(2, 1, own("covered"))
  const third = essay.tickets.at(2)
  const dive = essay.tickets.at(0)?.dives.at(0)
  if (third === undefined || dive === undefined)
    throw new Error("the sample changed shape")
  third.beside = { said: "Point 2, said on its own, beside the best fit." }
  third.dives = [{ ...dive, point: 1 }]
  // How it was worked (RR35), at its longest, on SOLO's label line.
  const first = essay.tickets.at(0)
  if (first !== undefined)
    first.worked = {
      kind: "with",
      models: ["claude", "chatgpt", "gemini", "other"],
    }
  return essay
}

/**
 * The sample with its first ticket's spec, figure and program those of
 * w47's HF-202, whose question scene ran past the frame.
 */
export function hf202(): Essay {
  const essay = structuredClone(sample())
  const first = essay.tickets.at(0)
  if (first === undefined) throw new Error("the sample changed shape")
  first.spec =
    "A dock's slots sit in a RefCell so every handler can reach them. When a bike arrives at a full dock, the oldest bike is sent away to make room. It compiles and works, until a dock fills up."
  first.figures = [
    "About one return in 40 arrives at a full dock during the evening peak.",
  ]
  first.program = `use std::cell::RefCell;

type Slots = RefCell<Vec<u32>>;
const CAP: usize = 2;

fn send_away(slots: &Slots) {
    slots.borrow_mut().remove(0);
}

fn park(slots: &Slots, bike: u32) {
    let mut s = slots.borrow_mut();
    if s.len() == CAP {
        send_away(slots);
    }
    s.push(bike);
}

fn main() {
    let slots = RefCell::new(vec![4]);
    park(&slots, 9);
    park(&slots, 12);
    println!("{:?}", slots.borrow());
}
`
  return EssaySchema.parse(essay)
}

/**
 * The sample with QM-311's first point as a fork (RR29): three listed
 * options, a hidden best, and the owner's decision judged and placed.
 */
export function withForks(): Essay {
  const essay = structuredClone(sample())
  const first = essay.tickets.at(0)
  const point = first?.points.at(0)
  if (first === undefined || point === undefined)
    throw new Error("the sample changed shape")
  first.stated = [
    { id: "S1", says: "p99 under 2 ms per record" },
    { id: "F1", says: "40,000 records a second" },
    { id: "F2", says: "one core" },
  ]
  point.fork = {
    options: [
      {
        id: "A",
        recommended: true,
        decision: "Clone each field into its own `String`.",
        model: { id: "owned-is-safe", name: "Owning is always safe" },
        meets: ["F2"],
        breaks: ["S1"],
        because: "one allocation per field, in the loop",
      },
      {
        id: "B",
        recommended: false,
        decision: "Borrow `&str` slices of the buffer.",
        model: { id: "borrow", name: "Borrow, then reuse" },
        meets: ["S1"],
        breaks: ["F1"],
        because: "no allocation, but the rate needs a copy",
      },
      {
        id: "C",
        recommended: false,
        decision: "Wrap the buffer in an `Arc` and share it.",
        model: { id: "share", name: "Share instead of copy" },
        meets: [],
        breaks: ["S1", "F2"],
        because: "a refcount bump per record, and no reuse",
      },
    ],
    best: {
      kind: "hidden",
      decision: "Parse in place, one arena per batch, reset between batches.",
      why: "It allocates once per batch, so it meets the rate on one core.",
      model: { id: "arena", name: "An arena per batch" },
      meets: ["S1", "F1", "F2"],
      breaks: [],
      because: "one allocation per batch, and the rate holds",
    },
    said: "The agent listed three options. None meets all three constraints.",
    // A pick of the recommended (A), placed `reasoned` as a pick of it is:
    // a fork left alone is never judged from version 8 (C2553).
    judged: {
      decision: { kind: "option", option: "A" },
      verdict: {
        kind: "off",
        why: "A breaks S1: a `String` per field allocates on every record.",
      },
      placement: "reasoned",
    },
  }
  return essay
}

/** Each text of the sample's question, best, beside and dive scenes, each grown to its limit. */
export const atTheLimit = once((): ReadonlyArray<Essay> => {
  const base = sample()
  const longest = edited(
    base,
    (e) => {
      for (const ticket of e.tickets)
        ticket.program = programOf(PROGRAM_LINE_CAP, LINE_WIDTH_CAP)
    },
    (raw) => EssaySchema.parse(raw)
  )
  const tickets = (
    e: Essay,
    set: (t: Essay["tickets"][number]) => void
  ): void => {
    for (const ticket of e.tickets) set(ticket)
  }
  const dives = (
    e: Essay,
    set: (d: Essay["tickets"][number]["dives"][number]) => void
  ): void => {
    for (const ticket of e.tickets) for (const dive of ticket.dives) set(dive)
  }
  return [
    grown(base, (e, n) => {
      for (const ticket of e.tickets)
        for (const point of ticket.points) point.best = prose(n, n)
    }),
    grown(base, (e, n) => {
      for (const ticket of e.tickets)
        for (const [i, point] of ticket.points.entries())
          point.to = prose(n, n + i)
    }),
    grown(base, (e, n) => {
      for (const ticket of e.tickets)
        if (ticket.answer.kind === "take")
          for (const mark of ticket.answer.marks)
            if (mark !== null) mark.note = prose(n, n)
    }),
    grown(base, (e, n) => {
      for (const ticket of e.tickets)
        if (ticket.answer.kind === "take") ticket.answer.solo.why = prose(n, n)
    }),
    // Each point's own take's note (RR24), under its cite.
    grown(byPoints(), (e, n) => {
      for (const ticket of e.tickets)
        for (const point of ticket.points)
          if (point.answer?.kind === "take")
            point.answer.mark.note = prose(n, n)
    }),
    grown(base, (e, n) => {
      dives(e, (dive) => {
        dive.title = prose(n, n)
      })
    }),
    grown(base, (e, n) => {
      dives(e, (dive) => {
        dive.shows = Array.from({ length: 5 }, (_, i) => prose(n, n + i))
      })
    }),
    grown(base, (e, n) => {
      dives(e, (dive) => {
        dive.code = Array.from({ length: n }, (_, i) => codeLine(40, i)).join(
          "\n"
        )
      })
    }),
    grown(base, (e, n) => {
      dives(e, (dive) => {
        dive.code = [codeLine(40 + n, 0), codeLine(40, 1)].join("\n")
      })
    }),
    grown(base, (e, n) => {
      dives(e, (dive) => {
        dive.code = [`${"\t".repeat(n)}let x = 1;`, codeLine(40, 1)].join("\n")
      })
    }),
    // The question scene: its program by columns at the most lines, then
    // each of its words beside the longest program.
    grown(base, (e, n) => {
      tickets(e, (ticket) => {
        ticket.program = [
          codeLine(LINE_WIDTH_CAP + n, 0),
          programOf(PROGRAM_LINE_CAP - 1, LINE_WIDTH_CAP),
        ].join("\n")
      })
    }),
    grown(longest, (e, n) => {
      tickets(e, (ticket) => {
        ticket.title = prose(n, n)
      })
    }),
    grown(longest, (e, n) => {
      tickets(e, (ticket) => {
        ticket.spec = prose(n, n)
      })
    }),
    grown(longest, (e, n) => {
      tickets(e, (ticket) => {
        ticket.figures = Array.from({ length: 3 }, (_, i) => prose(n, n + i))
      })
    }),
    grown(longest, (e, n) => {
      tickets(e, (ticket) => {
        ticket.figures = Array.from({ length: n }, (_, i) => prose(6, i))
      })
    }),
    grown(longest, (e, n) => {
      tickets(e, (ticket) => {
        for (const [i, point] of ticket.points.entries())
          point.to = prose(n, n + i)
      })
    }),
  ]
})
