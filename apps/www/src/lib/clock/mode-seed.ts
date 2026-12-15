/**
 * The tree an owner who never edits reads (#3845, #3965): today's places,
 * modes and tasks, each with its name, glyph, hue and a task's kind, as one
 * version of a tree (`SEED`). Its paths are the literal union `Mode`,
 * `Task` and `Place` derive (`./modes`), so code names only these.
 */
import type { TreeBody, TreeNode } from "@/lib/clock/mode-basket"
import type { Task } from "@/lib/clock/modes"
import type { Kind } from "@/lib/clock/types"

/** The tree an owner who never edits reads. Every ring at most `RING_MAX` long; neighbours differ in hue, the ring wrapping. */
const SEED_PLACES = [
  {
    id: "home",
    name: "Home",
    glyph: "house",
    hue: "orange",
    cycle: [
      {
        id: "wake",
        name: "Getting up",
        glyph: "sunrise",
        hue: "yellow",
        routine: true,
        cycle: [
          {
            id: "in-bed",
            name: "Awake in bed",
            glyph: "alarm",
            hue: "violet",
            kind: "other",
          },
          {
            id: "wash",
            name: "Washing up",
            glyph: "drops",
            hue: "teal",
            kind: "other",
          },
          {
            id: "dress",
            name: "Getting dressed",
            glyph: "shirt",
            hue: "orange",
            kind: "other",
          },
        ],
      },
      {
        id: "eat",
        name: "Eating",
        glyph: "meal",
        hue: "orange",
        kind: "other",
      },
      {
        id: "study",
        name: "Studying",
        glyph: "book",
        hue: "blue",
        cycle: [
          {
            id: "topik",
            name: "TOPIK",
            glyph: "hangul",
            hue: "red",
            kind: "practice",
          },
          {
            id: "rust-rounds",
            name: "Rust Rounds",
            glyph: "code",
            hue: "orange",
            kind: "practice",
          },
          {
            id: "interview",
            name: "Interview prep",
            glyph: "talk",
            hue: "teal",
            kind: "practice",
          },
        ],
      },
      {
        id: "projects",
        name: "My projects",
        glyph: "repo",
        hue: "yellow",
        kind: "work",
      },
      {
        id: "leisure",
        name: "Leisure",
        glyph: "screen",
        hue: "violet",
        kind: "leisure",
      },
      {
        id: "clean",
        name: "Cleaning",
        glyph: "broom",
        hue: "teal",
        kind: "other",
      },
      {
        id: "wind-down",
        name: "Winding down",
        glyph: "sunset",
        hue: "green",
        kind: "leisure",
      },
      {
        id: "sleep",
        name: "Sleep",
        glyph: "bed",
        hue: "red",
        cycle: [
          {
            id: "prepare",
            name: "Getting ready for bed",
            glyph: "moon",
            hue: "blue",
            routine: true,
            cycle: [
              {
                id: "teeth",
                name: "Brushing teeth",
                glyph: "smile",
                hue: "teal",
                kind: "other",
              },
              {
                id: "bathe",
                name: "Bathing",
                glyph: "bath",
                hue: "blue",
                kind: "other",
              },
              {
                id: "clothes",
                name: "Setting out clothes",
                glyph: "shirt",
                hue: "orange",
                kind: "other",
              },
              {
                id: "bed",
                name: "Making the bed",
                glyph: "bed-made",
                hue: "violet",
                kind: "other",
              },
            ],
          },
          {
            id: "asleep",
            name: "Asleep",
            glyph: "bed",
            hue: "red",
            kind: "sleep",
          },
        ],
      },
    ],
  },
  { id: "car", name: "Driving", glyph: "car", hue: "red", kind: "drive" },
  {
    id: "work",
    name: "Work",
    glyph: "briefcase",
    hue: "blue",
    cycle: [
      {
        id: "working",
        name: "Working",
        glyph: "tools",
        hue: "blue",
        kind: "work",
      },
      {
        id: "break",
        name: "A break",
        glyph: "cup",
        hue: "yellow",
        kind: "rest",
      },
    ],
  },
  {
    id: "out",
    name: "Out",
    glyph: "pin",
    hue: "green",
    cycle: [
      {
        id: "appointment",
        name: "An appointment",
        glyph: "calendar",
        hue: "teal",
        kind: "appointment",
      },
      {
        id: "errand",
        name: "An errand",
        glyph: "bag",
        hue: "green",
        kind: "other",
      },
      {
        id: "leisure",
        name: "Out for fun",
        glyph: "ticket",
        hue: "violet",
        kind: "leisure",
      },
    ],
  },
] as const satisfies readonly [TreeNode, ...Array<TreeNode>]

/** A place of the seed: the type its paths are derived from (`./modes`). */
export type SeedRoot = (typeof SEED_PLACES)[number]

/** The seed's leaves with no `kind`: none, or `SEED_KINDS` below fails to compile. */
type Kindless<N> = N extends {
  readonly cycle: infer C extends ReadonlyArray<unknown>
}
  ? Kindless<C[number]>
  : N extends { readonly kind: Kind }
    ? never
    : N

/**
 * Every seed leaf has its kind, held at compile time as `KIND_OF` held it:
 * a task with none would leave `kindOf` nothing to read. Read by nothing.
 */
export const SEED_KINDS: [Kindless<SeedRoot>] extends [never] ? true : never =
  true

/** The seed's paths a kept record may hold that the seed turned into a parent. */
const SEED_WAS = {
  "home/wake": "home/wake/in-bed",
  "home/sleep": "home/sleep/asleep",
} as const satisfies Readonly<Record<string, Task>>

/** The seed as one version of the tree. */
export const SEED: TreeBody = { v: 1, places: SEED_PLACES, was: SEED_WAS }
