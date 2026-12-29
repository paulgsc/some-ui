/**
 * Every word the week's screens put on the phone (RR13), in one pure table,
 * held to the owner's rules by `__tests__/words.test.ts` as the cards' are:
 * no score, verdict, "you said", level or streak, nothing that counts time
 * or says "done", and no status code or internal name. rustc's own output
 * is shown as printed, beside these words, never in them. Nothing answers:
 * no word replies to a take, and none calls anything correct.
 *
 * The cards' and the look over's words are the shared bundle's parts'
 * (`@some-ui/shared`'s `BundleWords`), filled in here; a take's own are the
 * take pattern's.
 */
import type { BoxCommandFor } from "@rust-rounds/lib/box-commands"
import type { FlowStepKind, Standing } from "@rust-rounds/lib/flow"
import type { Cadence } from "@rust-rounds/lib/focus"
import type { AcademyKind, Week } from "@rust-rounds/lib/formats/week"
import type { CameBackWith } from "@some-ui/core-utils"
import { assertNever, formatTimecode } from "@some-ui/core-utils"
import type { BundleWords, TeleprompterWords } from "@some-ui/shared"
import type { TakeWords } from "@some-ui/voice-capture"
import { TAKE_WORDS } from "@some-ui/voice-capture"

import { CARD_WORDS, clock, weekday, weekNumber } from "./card-words"

const answers = (n: number): string => (n === 1 ? "1 answer" : `${n} answers`)

const BUNDLE: BundleWords = {
  dot: {
    said: (n) => `Ticket ${n}, said`,
    typed: (n) => `Ticket ${n}, said`,
    failed: (n) => `Ticket ${n}, your voice didn't come through`,
    full: (n) => `Ticket ${n}, no room to record it`,
    later: (n) => `Ticket ${n}, left for later`,
    open: (n) => `Ticket ${n}, not said yet`,
  },
  cardOf: (n, of) => `Ticket ${n} of ${of}`,
  prev: (n) => `← ${n}`,
  next: (n) => `${n} →`,
  last: "Last ticket",
  unsaid: () => "Swipe on to leave it for now.",
  failed: {
    title: "You wanted to say this. Your voice didn't come through.",
    line: "Nothing was kept. Try again, or come back to it later.",
    again: "Try saying it again",
    later: "Come back later",
    type: "",
  },
  full: {
    title: "This phone has no room left for another take.",
    line: "Nothing was kept. Make room on this phone, then come back to it.",
    // The desk has no count and lets nothing go to make room: only the
    // phone's room refuses a take, so its room is the key.
    page: "phoneStorage",
  },
  unheard: { type: "" },
  typing: { mark: "", hint: "", left: () => "", voice: "", keep: "" },
  typed: { mark: "", sayInstead: "Say it instead" },
  later: {
    line: "Left for later. It's marked on the dots above.",
    sayNow: "Say it now",
  },
  saidCount: (n, of) => `${n} of ${of} said · all on this phone until you send`,
  toReview: "Look it over before sending",
  review: {
    kept: "Kept on this phone only. Nothing has been sent.",
    playAll: "Play all, in order",
    stopAll: "Stop",
    deleteAll: "Delete all",
    // Any part counts (RR33, #4055): what was said goes on its own, and
    // nothing here weighs what wasn't.
    notSaid: "Not said yet. What you did say goes on its own.",
    typed: "",
    sayIt: "Say it",
    delete: "Delete",
  },
  confirm: {
    answerTitle: "Delete this take?",
    answerLine: (label) =>
      `Your take on ${label} hasn't left this phone, so deleting it removes it for good. You can say it again.`,
    besideLine: (label) =>
      `Your take on ${label} hasn't left this phone, so deleting it removes it for good. You can say it again.`,
    allTitle: "Delete every take this week?",
    allLine:
      "None of them has left this phone, so every take this week is removed for good. Any answer to your essay's opening stays: those are always kept.",
    yes: "Delete for good",
    keep: "Keep it",
  },
  notice: {
    deleted: TAKE_WORDS.discarded,
    deletedAll: TAKE_WORDS.discarded,
    notKept:
      "This phone couldn't keep that change, so it would be lost if you left now.",
    notSent:
      "This phone couldn't keep the week's takes as sent, so nothing went. They're all still here.",
    notDeleted: "That couldn't be deleted, so it's still here.",
  },
}

/** Where a ticket stands, on the brief. */
export type TicketStanding =
  | "open"
  | "said"
  | "sent"
  /**
   * Sent before, with a take on this phone that hasn't gone: said since
   * (RR22), or before a newer one from another phone (#4049).
   */
  | "resaid"
  | "unanswered"

/** A return kept, said once a model is named (RR35). */
const KEPT_WITH = (model: string): string =>
  `Kept with this ticket: you worked it through with ${model}. It shows as how you worked, never as a mark against what you understood.`

/** What a hand-off came back with, as the owner names it (RR35). */
const WITH = {
  claude: "Claude",
  chatgpt: "ChatGPT",
  gemini: "Gemini",
  other: "Another",
  none: "Not this time",
} as const satisfies Record<CameBackWith, string>

/** Each kind of academy item, as a heading names it (RR38). */
const ACADEMY_KINDS: Record<AcademyKind, string> = {
  starter: "Exercise",
  tour: "Tour",
  whatIf: "What if",
}

export const WEEK_WORDS = {
  ...BUNDLE,
  title: "Rust Rounds",
  reading: "Opening the week…",
  unreadable:
    "What this phone keeps for the week couldn't be read, so nothing new can be kept yet.",
  readAgain: "Try again",
  back: "Back",
  backToPractice: "Back to Practice",
  /**
   * The brief's title: the owner's own code for a week whose tickets read
   * some (RR32, C2543), and the week's story for one set before that.
   */
  briefTitle: (week: Pick<Week, "tickets">): string =>
    week.tickets.some((ticket) => (ticket.code ?? []).length > 0)
      ? "This week's code"
      : "This week's story",
  /** The brief's heading: "Week 46 · due Sunday 11:59 PM". */
  heading: (week: Pick<Week, "id" | "due">): string =>
    `Week ${weekNumber(week.id)} · due ${weekday(week.due)} ${clock(week.due)}`,
  sla: "What it has to meet",
  tickets: "Tickets",
  standing: {
    open: "Not said",
    said: "Said, on this phone",
    sent: "Sent",
    resaid: "Sent, with another take on this phone until you send",
    unanswered: "Not answered",
  } satisfies Record<TicketStanding, string>,
  /** What a ticket's program did, in a word, once home ran it. */
  compiles: "Compiles",
  doesntCompile: "Doesn't compile",
  speakToCount: (n: number): string => `${n} to speak to`,
  toReviewOf: (n: number, of: number): string =>
    `Look it over before sending · ${n} of ${of}`,
  /** A ticket's card. */
  ticketOf: (id: string, n: number, of: number): string =>
    `${id} · ticket ${n} of ${of}`,
  speakTo: "Speak to",
  guideOn: (id: string): string => `Guide on ${id}`,
  /** A ticket answered point by point (RR24): its card's own words. */
  points: {
    heading: "Speak to each point",
    /** The filter's label, for assistive tech. */
    filter: "Points",
    all: "All",
    unsaid: "Unsaid",
    said: "Said",
    asked: "As asked",
    unsaidFirst: "Unsaid first",
    /** A point with no take; RR29 (#3257) words it "Going with the recommended". */
    notSaid: "Not said",
    /** Sent, by a take that isn't on this phone (#4049). */
    sent: "Sent",
    inWhole: "In the whole take",
    /** A point's line, folded: its number, for assistive tech. */
    open: (n: number, to: string): string => `Point ${n}: ${to}`,
    whole: "One take for the whole ticket",
    wholeLine:
      "Recorded before takes went point by point. Home weighs it as one take for the whole ticket, as before.",
    /** `sent`, once the week was: some of them are home's then. */
    count: (said: number, of: number, sent: boolean): string =>
      `${said} of ${of} ${of === 1 ? "point" : "points"} said${sent ? "" : " · all on this phone until you send"}`,
    pointOf: (n: number, of: number): string => `Point ${n} of ${of}`,
    others: (n: number): string => `${n} other ${n === 1 ? "point" : "points"}`,
    opensAgain: "Opens again when you stop",
    /** A point's name in the look over and once sent. */
    label: (ticket: string, n: number, to: string): string =>
      `${ticket} · ${n}. ${to}`,
  },
  figures: "The scenario's figures, given, not measured",
  silent: (compiler: string): string => `${compiler} had nothing to say.`,
  printed: "It printed",
  rustcPrinted: "What rustc printed",
  noRunYet:
    "Home hasn't run this program yet. What rustc does with it shows here once it has.",
  noRun:
    "Home couldn't run this program, so there's nothing from rustc to show.",
  /** The look over. */
  ticketLabel: (id: string, title: string): string => `${id} · ${title}`,
  send: (n: number): string => `Send to home · ${answers(n)}`,
  /** Send, once the week went home before (RR22). */
  sendAgain: (n: number): string => `Send again · ${answers(n)}`,
  needs: {
    nothing: "Say one ticket at least to send the week.",
    unchanged:
      "Home already holds the week as it is. Say a ticket, or say one again, to send it again.",
    closed:
      "The week closed at its deadline, so these takes can't count. They are kept.",
  },
  /** Why the week is kept rather than sent, where home is out of reach. */
  notNear: {
    away: "Home is out of reach. The takes are kept here and go home when you're back in reach.",
    unpaired:
      "This phone isn't paired with home yet. The takes are kept here and go home once it is.",
    unknown: null,
  },
  /** Over the brief, once the week was sent and while it is open (RR22). */
  held: (n: number, of: number, at: string): string =>
    `Home has your send from ${weekday(at)} ${clock(at)}: ${n} of ${of} answered.`,
  /** Sent from this phone, and home hasn't had it yet. */
  goesHome: (n: number, of: number, at: string): string =>
    `Your send from ${weekday(at)} ${clock(at)}, ${n} of ${of} answered, is on this phone. It goes home when you're in reach.`,
  /** Sent from this phone, while the phone reads whether home had it (PO1). */
  unread: (n: number, of: number, at: string): string =>
    `Your send from ${weekday(at)} ${clock(at)}: ${n} of ${of} answered. Checking whether home has it.`,
  openUntil: (week: Pick<Week, "due">): string =>
    `What home has at ${weekday(week.due)} ${clock(week.due)} is what counts, and is kept for good. Until then you can answer any ticket, say one again and send the week again.`,
  backToWeek: "Back to the week",
  /** A ticket's card, for its take home holds. */
  home: {
    holds: "This is the take you sent for this ticket.",
    again:
      "You sent an earlier take for this ticket. The one here goes when you send again.",
    /** The take sent is another phone's, or one this phone no longer has (#4049). */
    elsewhere: "The take sent for this ticket isn't on this phone.",
  },
  /** After Send. */
  sent: {
    title: (n: number, of: number): string => `Sent home: ${n} of ${of}.`,
    line: "Home keeps your takes and writes down the words it hears in them. Nothing answers now. The essay comes after the deadline, and covers every ticket, answered or not.",
    again: (week: Pick<Week, "due">): string =>
      `What home has at ${weekday(week.due)} ${clock(week.due)} is what counts. Until then you can still answer, say a ticket again and send again.`,
    heard: "What home heard",
    hearing: "Home is hearing it.",
    /** Not asked this opening, or home doesn't hold it or couldn't say. */
    later:
      "Its words show here once home has heard it, the next time you open the week.",
    noWords: "Home heard no words in it.",
    notAnswered: "Not answered.",
  },
  /** The week read back once it closed (RR22): nothing records or sends. */
  closed: {
    title: (week: Pick<Week, "id">): string =>
      `Week ${weekNumber(week.id)} has closed.`,
    line: (week: Pick<Week, "due">): string =>
      `It closed ${weekday(week.due)} ${clock(week.due)}. What home had then is what counts, kept for good, and the essay comes from home. Nothing more can be said or sent here.`,
    /**
     * A send made on this phone that home's record hasn't spoken of this
     * opening (RR30): home couldn't be asked, or didn't answer.
     */
    unheard: (at: string): string =>
      `Your send from ${weekday(at)} ${clock(at)} is shown below. This phone hasn't read home's record of the week, so it can't say what counted.`,
    /**
     * Home's record names a send this phone didn't keep (another device's);
     * `mine`, this phone's own last send, shown below, if it kept one.
     */
    elsewhere: (at: string, mine: string | null): string =>
      `Home holds a send from ${weekday(at)} ${clock(at)} that isn't on this phone, so its takes can't be shown here.${mine === null ? "" : ` Your send from ${weekday(mine)} ${clock(mine)} is shown below.`}`,
    /** A send made on this phone that home's record says it didn't have by the deadline. */
    late: (at: string): string =>
      `Your send from ${weekday(at)} ${clock(at)} didn't reach home before the deadline, so it doesn't count. Its takes are kept.`,
    unplayable: "This take isn't on this phone to play.",
  },
  card: CARD_WORDS,
  /** An error pasted from your own code, and a note on it. */
  paste: {
    open: "Paste an error",
    heading: "An error from your own code",
    line: "Paste what rustc or tsc printed, as it printed it. Next week's exercise can be built from it.",
    label: "Paste it as it was printed",
    left: (n: number): string => `${n} characters left`,
    say: "Say what you make of it, if you like.",
    where:
      "Kept on this phone as you type it. Nothing leaves before you keep it.",
    keep: "Keep it",
    back: "Back to the week",
    deleteNote: {
      title: "Delete this note?",
      line: "Your note on the paste hasn't left this phone, so deleting it removes it for good. You can say it again.",
    },
    kept: "Kept on this phone. A note on it goes home with your other takes; the error itself stays here until home keeps the week's record.",
    notKept:
      "This phone couldn't keep the paste, so nothing went. It's all still here.",
    draftNotKept:
      "This phone couldn't keep that change to the paste, so it would be lost if you left now.",
  },
  /**
   * A focus said on the week, folded in when the owner picks (RR34, #4056;
   * `lib/focus`, C2562).
   */
  focus: {
    open: "Say a focus",
    heading: "A focus for the routine",
    line: "Say what you want the exercises to work toward: a defect, a story, or getting to know part of your own code. Steps you haven't started can change to serve it; nothing you've worked on changes. If you go back without folding it in, Monday's routine folds it in.",
    say: "Say your focus",
    when: "When should the routine fold it in?",
    cadence: {
      in6h: "In 6 hours",
      tomorrow: "Tomorrow morning",
      monday: "On Monday",
    } satisfies Record<Cadence, string>,
    fold: "Fold it in",
    sayFirst: "Say your focus, then pick when; Fold it in waits for both.",
    back: "Back to the week",
    asked:
      "Kept on this phone until home has it. Then the routine folds it in when you picked.",
    monday: "Monday's routine folds it in.",
    notAsked:
      "This phone couldn't keep your pick, so Monday's routine folds it in.",
  },
  /**
   * A ticket's flow (RR25, #3249; RR29, #3257; the owner's approved
   * prototype, C690): read, the academy, then voice, each a page of one
   * pager over the week. The owner's rule holds here too (C711, the
   * owner's): a step worked through is ticked "✓" beside its name, never
   * "done".
   */
  flow: {
    /** What PageControls pages, for assistive tech. */
    paged: "steps",
    /** Between the parts of one line: "Exercise 1 · builds toward forks 1 · 2". */
    dot: " · ",
    /** The step row. */
    steps: {
      read: "Read",
      academy: "Academy",
      voice: "Voice",
      opening: "Your opening",
    } satisfies Record<FlowStepKind, string>,
    stepsOf: (ticket: string): string => `Steps of ${ticket}`,
    /**
     * Any part counts (RR33, #4055): a ticket's way to keep what was done
     * and send it as it stands, and what is said over the screen once kept.
     */
    stopHere: "Stop here, keep it",
    keptHere: (week: Pick<Week, "due">): string =>
      `Kept what you did, and sent home as it stands. Nothing here is late: until ${weekday(week.due)} ${clock(week.due)} you can come back to any ticket and send again.`,
    /** Work a ticket through with any model (RR35): the copy, and the question on return. */
    partner: {
      heading: "Work it through with any model",
      /** What the copy gives a chat, by how many repositories the ticket's code is in. */
      line: (repos: number): string =>
        `Copy this ticket for Claude, ChatGPT or Gemini. It asks the chat to question you and hold back its answer until you've committed, and gives it the setup${
          repos === 0
            ? ""
            : repos === 1
              ? ", the code and a link to its repository at the same commit"
              : ", the code and links to both repositories at the same commits"
        }.`,
      prediction: "Put my picks in the copy",
      copy: "Copy for any chat",
      copying: "Copying…",
      copied:
        "Copied. Paste it into any chat. When you're back, say what you worked it through with.",
      notKept:
        "This phone couldn't keep that just now. Nothing was lost from your answers; try again.",
      failed: "Copying didn't work here. Open the copy below and select it.",
      showText: "The copy, to select",
      back: "When you're back: did you work it through with a model?",
      with: WITH,
      /** Said over the screen once a return is kept. */
      cameBack: (worked: CameBackWith): string => {
        switch (worked) {
          case "none": {
            return "Kept with this ticket: you copied it for a chat, and worked it alone."
          }
          case "other": {
            return KEPT_WITH("another model")
          }
          case "claude":
          case "chatgpt":
          case "gemini": {
            return KEPT_WITH(WITH[worked])
          }
          default: {
            return assertNever(worked)
          }
        }
      },
      only: "The copy holds the ticket, and your picks only if you switch them on: never your voice takes.",
    },
    /** What's in the way at a step, said (RR33): kept apart from the answers. */
    inTheWay: {
      heading: "Anything in the way?",
      line: "If something here is confusing or annoying, say it. It's kept apart from your answers, and the routine reads it when it writes what comes next.",
    },
    /**
     * A take that goes home as soon as it is said (`./said-takes`): what's in
     * the way at a step, a focus, or a reflection on a reading.
     */
    said: {
      kept: "Kept, and on its way home, apart from your answers.",
      notKept:
        "This phone couldn't let it go home just now. It's still here, and goes the next time you open the week.",
    },
    standing: {
      /** Beside the step's name: "Read ✓". */
      done: "✓",
      skipped: "Skipped",
      open: "",
    } satisfies Record<Standing, string>,
    /** What a screen reader says for the tick. */
    doneSaid: "worked through",
    /** The academy's standing in the step row: exercises worked at the desk. */
    atDesk: (n: number, of: number): string => `${n} of ${of} worked`,
    notKept:
      "This phone couldn't keep that, so it would be lost if you left now.",
    read: {
      meet: "What it has to meet",
      forks: "The agent's recommendations",
      forkOf: (n: number, of: number): string => `Fork ${n} of ${of}`,
      notAll: (k: number): string =>
        `${k} options. Not every option is listed, and the recommended one isn't always best.`,
      recommended: "Recommended",
      restsOn: "Rests on:",
      cites: "Trades on:",
      toAcademy: "On to the academy",
      toDecisions: "On to your decisions",
      toVoice: "On to voice",
      skip: "Skip to your decisions",
    },
    /** A ticket's real code (RR32): read, never run. */
    code: {
      head: "The code it's about",
      line: "Your own code, as it was at that commit. Read it; nothing runs it.",
      /** Where it is: "server · apps/…/clock.rs · lines 88–104 · at 1afd703". */
      where: (
        repo: string,
        path: string,
        [first, last]: readonly [number, number],
        commit: string
      ): string =>
        `${repo} · ${path} · ${first === last ? `line ${first}` : `lines ${first}–${last}`} · at ${commit.slice(0, 7)}`,
    },
    /** What to read for a ticket, a fork or an academy step (RR39, #4153). */
    readings: {
      head: "A little to read",
      where: (source: string, part: string, minutes: number): string =>
        `${source} · ${part} · about ${minutes} min`,
      /** The way back to the ticket's step, on an open reading (RR40). */
      back: (ticket: string): string => `Back to ${ticket}`,
      passage: "From the source",
      code: "Code from the source",
      plain: "In plain words",
      asking: "Getting this reading…",
      missed:
        "This reading isn't on this phone yet. It comes once it's published and this phone has a connection, and then opens anywhere.",
      askAgain: "Try again",
      source: "Open the source",
      /** A reflection said as it is read (RR40). */
      say: "Say a thought",
      sayAgain: "Say another",
      reflect:
        "Confused, or want to say it back in your own words? Say it as you read. It's kept apart from your answers, and the routine reads it when it writes what comes next.",
      /** The same, where the routine replies (RR40). */
      reflectReplied:
        "Confused, or want to say it back in your own words? Say it as you read. It's kept apart from your answers. A reply comes here, usually the next morning, and the routine reads it when it writes what comes next.",
      reflections: "Your thoughts on it",
      reply: "The reply",
      replyComes: "A reply comes here, usually the morning after you say it.",
      /** Refused: home heard no words in it, or couldn't make them out. */
      noReply:
        "Home couldn't make this one out, so no reply comes. Say it again if you'd like one.",
      /** The same, on a week that has closed. */
      noReplyClosed: "Home couldn't make this one out, so no reply comes.",
      repliesHere: (n: number): string =>
        n === 1 ? "1 reply" : `${n} replies`,
      /** The last week's thoughts, on the open week's front page. */
      lastWeek: "Last week's thoughts",
      thisWeek: "Your thoughts",
      /** On a reading's card, once something was said on it: one line each. */
      card: {
        replied: "A reply is here",
        comes: "A reply comes here",
        none: "No reply comes",
      },
    },
    /** The commands bubble (RR37, C2611): what each command for the box does. */
    commands: {
      open: "Commands for your box",
      line: "Paste one in your box's shell. Each makes what it needs the first time, in an rr folder in your cache, and reuses it after.",
      openClear: "Clear old code from your box",
      clearLine:
        "Paste it in your box's shell. Open code from an earlier week, and it is copied again.",
      copy: "Copy",
      does: {
        openCode:
          "Open it in Vim at this line, in a copy of the code at that commit",
        goToCode: "Go to the code at that commit, to look around or try things",
        openStarter: "Open main.rs in Vim, in a desk folder for this exercise",
        runStarter: "Compile and run main.rs with rustc, as home does",
        openTypeScriptStarter:
          "Open main.ts in Vim, in a desk folder for this exercise",
        runTypeScriptStarter:
          "Check main.ts with tsc and run it with node, as the routine does",
        switchWhatIf:
          "Make its branch from the patch, on your box only, and go to it",
        runWhatIf: "Make its branch, then run what the routine ran",
        clearCheckouts:
          "Clear the copies of the code that other weeks made. A copy you worked or built in stays, and so do your desk folders and what-if branches",
      } satisfies Record<BoxCommandFor, string>,
      copied: "Copied. Paste it in your box's shell.",
      failed: "Couldn't copy it. Select the command by hand.",
    },
    academy: {
      line: "Before you decide, test the models the options rest on, at your desk. Stumbling here is the point.",
      head: (n: number, forks: string, kind: AcademyKind = "starter"): string =>
        `${ACADEMY_KINDS[kind]} ${n} · builds toward forks ${forks}`,
      tests: (which: string): string => `Tests ${which}`,
      /** One option an exercise tests: "fork 1's option B". */
      option: (fork: number, option: string): string =>
        `fork ${fork}'s option ${option}`,
      /** Between the options an exercise tests. */
      and: " and ",
      atDesk: "Worked at your desk",
      notYet: "Not yet",
      onward: "On to your decisions",
      skip: "Skip to your decisions",
    },
    exercise: {
      back: "The academy",
      head: (
        ticket: string,
        n: number,
        of: number,
        kind: AcademyKind = "starter"
      ): string => `${ticket} · ${ACADEMY_KINDS[kind]} ${n} of ${of}`,
      toward: (forks: string): string => `builds toward forks ${forks}`,
      tests: (fork: number, option: string): string =>
        `Tests the model behind fork ${fork}'s option ${option}`,
      words: "Words it works on",
      then: "Then",
      clarity: "Questions to have clarity on",
      /** A tour (RR38): the decision it reads, and its stops. */
      tour: {
        decision: "The decision it reads",
        /** A call or an epic, named as the owner finds it. */
        decisionName: (decision: string): string =>
          decision.startsWith("#")
            ? `The epic ${decision}, and what its Reach weighed`
            : `The call ${decision}, in docs/calls`,
        stop: (n: number, of: number): string => `Stop ${n} of ${of}`,
      },
      /** A what-if (RR38): code that never lands, run by the routine first. */
      whatIf: {
        question: "What if",
        where: (repo: string, commit: string): string =>
          `${repo} · a patch at ${commit.slice(0, 7)}, never pushed`,
        patch: "The patch",
        run: "What shows the answer",
        ran: "What happened when the routine ran it",
        status: (status: number): string =>
          status === 0
            ? "Its command ended cleanly."
            : "Its command ended with an error.",
      },
      tick: "I did this at my desk",
      ticked: "Worked at your desk",
    },
    voice: {
      line: 'At each fork, pick an option or say your own, then say why. "I\'m trusting the agent" is a reason too. A fork you leave alone goes with the recommended.',
      heading: "Your decisions",
      recommended: "Recommended",
      own: "Something else: say it",
      none: "Going with the recommended",
      pick: (option: string): string => `Your pick: ${option}`,
      ownPick: "Your own option",
      byDefault: (option: string): string =>
        `Going with the recommended · ${option}`,
      said: "said",
      notSaid: "not said yet",
      mine: (n: number, of: number): string =>
        `${n} of ${of} ${of === 1 ? "fork" : "forks"} decided by you · the rest go with the recommended · all on this phone until you send`,
      next: (ticket: string): string => `On to ${ticket}`,
    },
    /**
     * The essay's opening (#3269): someone new to Rust Rounds asks, the
     * owner reads an answer through the teleprompter, one question a page.
     * With a take in place the page says which, from when and how long,
     * and offers to use it or record again (the owner, 2026-11-19). A
     * recording ends with "Stop"; nothing here says a step is over.
     */
    opening: {
      kicker: "Before the tickets",
      /** On the brief, under the opening's name. */
      questions: (n: number): string =>
        `${n === 1 ? "1 question" : `${n} questions`} someone new asks you, before the tickets`,
      /** In the look over: "Your opening, question 1: What is Rust Rounds…". */
      label: (n: number, ask: string): string =>
        `Your opening, question ${n}: ${ask}`,
      title: "Your essay's opening",
      questionOf: (n: number, of: number): string => `Question ${n} of ${of}`,
      line: "Someone who has never heard of Rust Rounds asks you this. Read your answer aloud. Next Monday's essay opens on the conversation: their voice asks, yours answers.",
      theyAsk: "They ask",
      script: "Your answer",
      /** Where the question's take stands. */
      unknown:
        "Not known yet: home hasn't said which take of this answer the essay plays. You can still record one.",
      none: "No take of this answer yet. Read it aloud to record one.",
      inPlace: "The take the essay plays",
      /** Home's take: "Recorded 12 Nov, 9:40 PM, in week 46 · 0:24". */
      fromHome: (when: string, week: string, ms: number | null): string =>
        [
          `Recorded ${when}, in week ${weekNumber(week)}`,
          ...(ms === null ? [] : [formatTimecode(ms)]),
        ].join(" · "),
      onHome: "Kept on home",
      /** A take said this week, under the take's own row. */
      here: "Recorded this week. It stays on this phone until you send the week, then plays from home.",
      play: "Play",
      stop: "Stop",
      asking: "Asking home for it…",
      missed: "Home couldn't give it to this phone just now.",
      playAgain: "Play again",
      use: "Use this one",
      again: "Record again",
      keepsEarlier:
        "Recording again keeps this one on home. The essay plays the newest.",
      notThisWeek: "Not this week",
      band: {
        waiting: "Moves once it hears you. You can scroll it yourself too.",
        moving: "Moves while you speak",
        holding: "Holding until you speak",
        paused: "Paused. The take is still recording.",
      } satisfies TeleprompterWords["band"],
      ready: "Read it aloud once you start recording.",
      pause: "Pause",
      goOn: "Go on",
      slower: "Slower",
      faster: "Faster",
      pace: (wpm: number): string => `About ${wpm} words a minute`,
      time: (ms: number): string => formatTimecode(ms),
    },
  },
  /** The cards from before the weeks, until RR20 retires them. */
  rounds: "The rounds from before",
} as const

/**
 * The take button's words at rest on an open reading (RR40), the first
 * thought on it or another; under way, the pattern's own.
 */
export function reflectionTakeWords(another: boolean): TakeWords {
  const { say, sayAgain } = WEEK_WORDS.flow.readings
  const ready = another ? sayAgain : say
  return {
    ...TAKE_WORDS,
    button: { ...TAKE_WORDS.button, ready },
    buttonLabel: { ...TAKE_WORDS.buttonLabel, ready },
  }
}

/**
 * The take button of the opening's answer, said its way (#3269): it
 * records "Record your answer" and ends with "Stop".
 */
export const OPENING_TAKE_WORDS: TakeWords = {
  ...TAKE_WORDS,
  button: {
    ...TAKE_WORDS.button,
    ready: "Record your answer",
    again: WEEK_WORDS.flow.opening.again,
    recording: "Stop",
  },
  buttonLabel: {
    ...TAKE_WORDS.buttonLabel,
    ready: "Record your answer",
    again: "Record your answer again",
    recording: "Stop, and keep it",
  },
}
