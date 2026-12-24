/**
 * @vitest-environment jsdom
 *
 * What the home link is handed of Studio lets no take go on a choice this
 * phone can't read, on home's word or on Drive's, and still notes the takes
 * home holds, for the choice made next (LG1, #4304).
 */
import { phoneStudioKeeping } from "@soundbites/lib/phone"
import { LET_GO_KEY } from "@soundbites/lib/studio/let-go-store"
import { beforeEach, expect, it, vi } from "vitest"

const wrote = vi.hoisted(() => ({
  held: vi.fn((..._args: ReadonlyArray<unknown>) => Promise.resolve(1)),
  drive: vi.fn(() => Promise.resolve(1)),
}))
vi.mock("@soundbites/lib/project/home", async (actual) => ({
  ...(await actual<object>()),
  letGoHeldTakes: wrote.held,
  letGoOnDrive: wrote.drive,
}))

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

it.each([
  { kept: null, as: null, onDrive: 1 },
  { kept: '[{"letGo":"home","at":"x"}]', as: "home", onDrive: 1 },
  { kept: '[{"letGo":"drive","at":"x"}]', as: "drive", onDrive: 1 },
  // Kept until the owner chooses, whatever was read of it.
  { kept: "not json", as: "drive", onDrive: 0 },
  {
    kept: '[{"letGo":"home","at":"x"},{"letGo":"later","at":"y"}]',
    as: "drive",
    onDrive: 0,
  },
])(
  "with $kept kept, acts on home's word as under $as, and on Drive's $onDrive times",
  async ({ kept, as, onDrive }) => {
    if (kept !== null) localStorage.setItem(LET_GO_KEY, kept)
    const { letGoHeldTakes, letGoOnDrive } = phoneStudioKeeping()
    await letGoHeldTakes(new Set(["t1"]))
    await letGoOnDrive(new Set(["t1"]))
    expect(wrote.held).toHaveBeenCalledWith(
      expect.anything(),
      new Set(["t1"]),
      as,
      undefined
    )
    expect(wrote.drive).toHaveBeenCalledTimes(onDrive)
  }
)
