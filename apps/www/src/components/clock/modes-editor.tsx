/**
 * The owner's tree of modes, edited in Clock's settings (#3965, C2398): the
 * places, and each ring under a mode one step in, every mode with its icon
 * in its colour. A mode opens a sheet to rename it, change its icon or
 * colour, move it along its ring, or hide it; Add puts a task, or a mode
 * with its first task, at the end of the ring shown. Edits stay a draft on
 * this screen until Save keeps them as one version (`keepModes`); a version
 * that breaks a rule is refused, saying why, and the draft stays. Save keeps
 * nothing that changes nothing, and nothing while a version saved before
 * is unread (`keepModes`). What was kept, or why not, is a Notice over the
 * screen.
 *
 * The draft is the owner's edits, in the order made, each taken by `step`
 * (`lib/clock/mode-edit`) over the tree they see now (`policy.modes.body`),
 * which is also the version Save keeps it after: a version that reaches the
 * tree while the draft is open is edited, never overwritten.
 */
import type { JSX } from "react"
import { useState } from "react"
import { canonicalJson, cn } from "@some-ui/core-utils"
import {
  Button,
  Input,
  Label,
  Notice,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@some-ui/shared"
import { ChevronLeft, ChevronRight, Plus } from "lucide-react"

import { keepModes } from "@/lib/clock/keeping"
import type { Glyph, Hue, TreeBody, TreeNode } from "@/lib/clock/mode-basket"
import { GLYPHS, HUES } from "@/lib/clock/mode-basket"
import type { AddedKind, At, Edit } from "@/lib/clock/mode-edit"
import {
  ADDED_KINDS,
  ownedId,
  reached,
  ringAt,
  step,
} from "@/lib/clock/mode-edit"
import { MODE_WORDS } from "@/lib/clock/mode-words"
import { WORD_MAX } from "@/lib/clock/record"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { BasketGlyph, HUE_TEXT } from "./glyphs"
import { useClockKnown } from "./use-known"

const W = MODE_WORDS.edit

/** A new id with the owner's mark. */
const newId = (): string => ownedId(crypto.randomUUID().replaceAll("-", ""))

type Said = { readonly line: string; readonly refused: boolean }

export const ClockModes = (): JSX.Element => {
  const { policy } = useClockKnown()
  const seen = policy.modes.body
  const [edits, setEdits] = useState<ReadonlyArray<Edit>>([])
  const body = edits.reduce(step, seen)
  const changes = canonicalJson(body) !== canonicalJson(seen)
  const [opened, setUnder] = useState<At>([])
  const under = reached(body, opened)
  const [changing, setChanging] = useState<At | null>(null)
  const [adding, setAdding] = useState<"task" | "mode" | null>(null)
  const [said, setSaid] = useState<Said | null>(null)

  const ring = ringAt(body, under) ?? body.places
  const parent = under.length === 0 ? null : nodeAt(body, under)
  const edit = (e: Edit): void => {
    setEdits([...edits, e])
    setSaid(null)
  }

  const save = (): void => {
    if (!changes) return
    const kept = keepModes(seen, body)
    if (typeof kept === "object" && "moved" in kept) {
      // Read afresh: the screen now shows the tree kept, the edits over it.
      setSaid({ line: W.moved, refused: true })
    } else if (typeof kept === "object" && "unread" in kept) {
      const newer = kept.unread.refusals.some((r) => r.k === "basket")
      setSaid({ line: W.unread(newer), refused: true })
    } else if (typeof kept === "object") {
      // The first rule broken: one line over the screen, the draft left.
      setSaid({
        line: kept.refused.slice(0, 1).map(MODE_WORDS.refused).join(""),
        refused: true,
      })
    } else if (kept === "kept") {
      setEdits([])
      setSaid({ line: W.saved, refused: false })
    } else setSaid({ line: CLOCK_WORDS.notKept(kept), refused: true })
  }

  const changed = changing === null ? null : nodeAt(body, changing)
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 pb-6">
      {said !== null && (
        <Notice
          tone={said.refused ? "danger" : "neutral"}
          onDismiss={() => setSaid(null)}
        >
          {said.line}
        </Notice>
      )}
      <header>
        <h1 className="text-xl font-bold tracking-tight">{W.title}</h1>
        <p className="text-muted-foreground text-sm">{W.about}</p>
      </header>
      <section
        aria-label={parent?.name ?? W.places}
        className="flex flex-col gap-2"
      >
        {parent === null ? (
          <h2 className="text-base font-semibold">{W.places}</h2>
        ) : (
          <Button
            variant="ghost"
            className="h-11 justify-start px-0 text-base font-semibold"
            onClick={() => setUnder(under.slice(0, -1))}
          >
            <ChevronLeft aria-hidden className="size-5" />
            {W.back(parent.name)}
          </Button>
        )}
        <ul className="flex flex-col gap-1">
          {ring.map((n) => (
            <li key={n.id} className="flex items-center gap-1">
              <button
                type="button"
                aria-label={W.row(n.name, n.hidden === true)}
                onClick={() => setChanging([...under, n.id])}
                className={cn(
                  "hover:bg-muted flex h-12 min-w-0 flex-1 items-center gap-3 rounded-md px-2 text-left",
                  n.hidden === true && "opacity-60"
                )}
              >
                <BasketGlyph glyph={n.glyph} hue={n.hue} className="size-6" />
                <span className="truncate">{n.name}</span>
                {n.hidden === true && (
                  <span className="text-muted-foreground text-xs">
                    {W.hiddenTag}
                  </span>
                )}
              </button>
              {n.cycle !== undefined && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-12"
                  aria-label={W.open(n.name)}
                  onClick={() => setUnder([...under, n.id])}
                >
                  <ChevronRight aria-hidden className="size-5" />
                </Button>
              )}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-11"
            onClick={() => setAdding("task")}
          >
            <Plus aria-hidden className="size-4" />
            {W.addTask}
          </Button>
          <Button
            variant="outline"
            className="h-11"
            onClick={() => setAdding("mode")}
          >
            <Plus aria-hidden className="size-4" />
            {W.addMode}
          </Button>
        </div>
      </section>
      <div className="flex gap-2">
        <Button
          className="h-11 min-w-0 flex-1"
          disabled={!changes}
          onClick={save}
        >
          {W.save}
        </Button>
        <Button
          variant="outline"
          className="h-11 min-w-0 flex-1"
          disabled={edits.length === 0}
          onClick={() => {
            setEdits([])
            setChanging(null)
            setSaid(null)
          }}
        >
          {W.discard}
        </Button>
      </div>
      <Sheet
        open={changed !== null}
        onOpenChange={(o) => {
          if (!o) setChanging(null)
        }}
      >
        <SheetContent
          side="bottom"
          data-scroll-intent
          // scroll-intent: the icons and colours to pick from, read top to bottom
          className="max-h-[85dvh] overflow-y-auto rounded-t-3xl px-5 pt-6 pb-8"
        >
          {changed !== null && changing !== null && (
            <ChangeMode
              node={changed}
              place={(ringAt(body, changing.slice(0, -1)) ?? []).indexOf(
                changed
              )}
              onEdit={(e) => edit(e(changing))}
              onDone={() => setChanging(null)}
            />
          )}
        </SheetContent>
      </Sheet>
      <Sheet
        open={adding !== null}
        onOpenChange={(o) => {
          if (!o) setAdding(null)
        }}
      >
        <SheetContent
          side="bottom"
          data-scroll-intent
          // scroll-intent: the icons and colours to pick from, read top to bottom
          className="max-h-[85dvh] overflow-y-auto rounded-t-3xl px-5 pt-6 pb-8"
        >
          {adding !== null && (
            <AddMode
              withTasks={adding === "mode"}
              ring={ring}
              onAdd={(e) => {
                edit(e(under))
                setAdding(null)
              }}
              onCancel={() => setAdding(null)}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}

/** The node at `at` in `body`, or null when the tree lacks it. */
function nodeAt(body: TreeBody, at: At): TreeNode | null {
  const ring = ringAt(body, at.slice(0, -1))
  return ring?.find((n) => n.id === at.at(-1)) ?? null
}

/** An edit to the node being changed, once it is known which one that is. */
type EditOf = (at: At) => Edit

const ChangeMode = ({
  node,
  place,
  onEdit,
  onDone,
}: {
  node: TreeNode
  /** Where it sits on its ring, as shown (0 first). */
  place: number
  onEdit: (edit: EditOf) => void
  onDone: () => void
}): JSX.Element => (
  <div className="flex flex-col gap-4">
    <SheetHeader className="px-0 text-left">
      <SheetTitle className="text-xl">{W.change(node.name)}</SheetTitle>
      <SheetDescription>{W.changeAbout}</SheetDescription>
    </SheetHeader>
    <div className="space-y-1">
      <Label htmlFor="clock-mode-name">{W.name}</Label>
      <Input
        id="clock-mode-name"
        value={node.name}
        maxLength={WORD_MAX}
        onChange={(e) => {
          const name = e.target.value
          onEdit((at) => ({ k: "rename", at, name }))
        }}
      />
    </div>
    <GlyphPicker
      hue={node.hue}
      value={node.glyph}
      onPick={(glyph) => onEdit((at) => ({ k: "glyph", at, glyph }))}
    />
    <HuePicker
      value={node.hue}
      onPick={(hue) => onEdit((at) => ({ k: "hue", at, hue }))}
    />
    <div className="grid grid-cols-2 gap-2">
      <Button
        variant="outline"
        className="h-11"
        onClick={() => onEdit((at) => ({ k: "move", at, to: place - 1 }))}
      >
        {W.earlier}
      </Button>
      <Button
        variant="outline"
        className="h-11"
        onClick={() => onEdit((at) => ({ k: "move", at, to: place + 1 }))}
      >
        {W.later}
      </Button>
      <Button
        variant="outline"
        className="h-11"
        onClick={() => {
          const hidden = node.hidden !== true
          onEdit((at) => ({ k: "hide", at, hidden }))
        }}
      >
        {node.hidden === true ? W.show : W.hide}
      </Button>
      <Button className="h-11" onClick={onDone}>
        {W.done}
      </Button>
    </div>
  </div>
)

/** A colour neither end of `ring` has, so the new one sits beside both (or blue). */
const freeHue = (ring: ReadonlyArray<TreeNode>): Hue => {
  const on = ring.filter((n) => n.hidden !== true)
  const near = new Set([on.at(0)?.hue, on.at(-1)?.hue])
  return HUES.find((h) => !near.has(h)) ?? "blue"
}

const AddMode = ({
  withTasks,
  ring,
  onAdd,
  onCancel,
}: {
  /** A mode with its first task under it, rather than a task. */
  withTasks: boolean
  /** The ring it goes at the end of. */
  ring: ReadonlyArray<TreeNode>
  onAdd: (edit: (under: At) => Edit) => void
  onCancel: () => void
}): JSX.Element => {
  const [name, setName] = useState("")
  const [glyph, setGlyph] = useState<Glyph>("pin")
  // oxlint-disable-next-line owner-guard/no-mount-snapshot -- keyed by each opening: the colour chosen in this sheet, starting on one its neighbours lack
  const [hue, setHue] = useState<Hue>(() => freeHue(ring))
  const [kind, setKind] = useState<AddedKind>("other")
  const [first, setFirst] = useState("")
  const look = { name, glyph, hue }
  const add = (): void => {
    const id = newId()
    const firstId = newId()
    onAdd((under) =>
      withTasks
        ? {
            k: "add-mode",
            under,
            id,
            look,
            first: { id: firstId, name: first, kind },
          }
        : { k: "add-task", under, id, look, kind }
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <SheetHeader className="px-0 text-left">
        <SheetTitle className="text-xl">
          {withTasks ? W.addMode : W.addTask}
        </SheetTitle>
        <SheetDescription>{W.addAbout}</SheetDescription>
      </SheetHeader>
      <div className="space-y-1">
        <Label htmlFor="clock-mode-new-name">{W.name}</Label>
        <Input
          id="clock-mode-new-name"
          value={name}
          maxLength={WORD_MAX}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <GlyphPicker hue={hue} value={glyph} onPick={setGlyph} />
      <HuePicker value={hue} onPick={setHue} />
      {withTasks && (
        <div className="space-y-1">
          <Label htmlFor="clock-mode-first">{W.firstTask}</Label>
          <Input
            id="clock-mode-first"
            value={first}
            maxLength={WORD_MAX}
            onChange={(e) => setFirst(e.target.value)}
          />
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor="clock-mode-kind">{W.counts}</Label>
        <select
          id="clock-mode-kind"
          value={kind}
          onChange={(e) => {
            const k = ADDED_KINDS.find((x) => x === e.currentTarget.value)
            if (k !== undefined) setKind(k)
          }}
          className="border-border bg-background h-11 w-full rounded-md border px-2 text-base"
        >
          {ADDED_KINDS.map((k) => (
            <option key={k} value={k}>
              {CLOCK_WORDS.kind(k)}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="h-11" onClick={onCancel}>
          {W.cancel}
        </Button>
        <Button className="h-11" onClick={add}>
          {W.add}
        </Button>
      </div>
    </div>
  )
}

const GlyphPicker = ({
  hue,
  value,
  onPick,
}: {
  hue: Hue
  value: Glyph
  onPick: (glyph: Glyph) => void
}): JSX.Element => (
  <fieldset className="space-y-1">
    <legend className="text-sm font-medium">{W.icon}</legend>
    <div className="grid grid-cols-6 gap-1">
      {GLYPHS.map((g) => (
        <button
          key={g}
          type="button"
          aria-label={W.glyph(g)}
          aria-pressed={g === value}
          onClick={() => onPick(g)}
          className={cn(
            "flex size-11 items-center justify-center rounded-md border",
            g === value ? "border-foreground" : "border-transparent"
          )}
        >
          <BasketGlyph glyph={g} hue={hue} className="size-6" />
        </button>
      ))}
    </div>
  </fieldset>
)

const HuePicker = ({
  value,
  onPick,
}: {
  value: Hue
  onPick: (hue: Hue) => void
}): JSX.Element => (
  <fieldset className="space-y-1">
    <legend className="text-sm font-medium">{W.colour}</legend>
    <div className="flex flex-wrap gap-1">
      {HUES.map((h) => (
        <button
          key={h}
          type="button"
          aria-label={W.hue(h)}
          aria-pressed={h === value}
          onClick={() => onPick(h)}
          className={cn(
            "flex size-11 items-center justify-center rounded-full border-2",
            h === value ? "border-foreground" : "border-transparent"
          )}
        >
          <span
            aria-hidden
            className={cn("size-7 rounded-full bg-current", HUE_TEXT[h])}
          />
        </button>
      ))}
    </div>
  </fieldset>
)
