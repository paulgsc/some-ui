/**
 * The notes said on this page, as one closed line at the end of it (#4724):
 * how many and when, and, opened, what home heard in each, Play and Let it
 * go. Nothing at all where none was said. Set aside, a note stays kept, and
 * is heard from Takes. Where a page has a button floating above the menu
 * (`above-wing-bar`), the line keeps clear of it. Phone-only (`build.paths.ts`).
 */
import type { JSX } from "react"
import { useEffect, useId, useState, useSyncExternalStore } from "react"
import { cn, placeSaid, placeWhy } from "@some-ui/core-utils"
import { Button, Notice, TalkGlyph } from "@some-ui/shared"
import { Link, useMatches } from "@tanstack/react-router"
import { ChevronDown } from "lucide-react"

import { hasAudience } from "@/lib/build-profile"
import { useMinuteClock } from "@/lib/clock"
import { ABOUT_EPOCH } from "@/lib/home-link/said-about"
import { useHomeMayTake } from "@/lib/home-link/use-home-may-take"
import type { NoteHere, NotesHere as NotesRead } from "@/lib/speak/here"
import { notesOn, phoneNotesHere } from "@/lib/speak/here"
import type { SaidAbout } from "@/lib/speak/said-about"
import { SAID_ABOUT } from "@/lib/speak/said-about"
import { subjectAt } from "@/lib/speak/subjects"
import { NOTES_HERE_WORDS as WORDS } from "@/lib/speak/words"

import { useSpeaking } from "./index"

/** Why there are no words to show of it, or that it has no sound any more. */
function whyOf({ heard, place }: NoteHere): string | null {
  if (
    heard.kind === "words" &&
    heard.text.trim() === "" &&
    place?.at !== "gone"
  )
    return WORDS.silent
  const isHome = place === null || place.at === "home" || place.at === "both"
  if (!isHome) {
    const why = [placeSaid(place), placeWhy(place)]
    return heard.kind === "words" && place.at !== "gone"
      ? null
      : why.filter((each) => each !== null).join(". ")
  }
  if (heard.kind === "words") return null
  return heard.kind === "not-yet" ? WORDS.notHeard : WORDS.unknown
}

/** What home heard in it, and what there is to say of it otherwise. */
const Words = ({ note }: { note: NoteHere }): JSX.Element => {
  const { heard } = note
  const why = whyOf(note)
  return (
    <>
      {heard.kind === "words" && heard.text.trim() !== "" && (
        <p className="text-sm break-words">{WORDS.said(heard.text)}</p>
      )}
      {why !== null && <p className="text-muted-foreground text-sm">{why}</p>}
    </>
  )
}

/** Whether it has words, or may yet: one without is for no one. */
const hasWords = ({ heard, place }: NoteHere): boolean =>
  heard.kind === "words"
    ? heard.text !== ""
    : heard.kind === "unknown" || place?.at !== "gone"

/** About what was on the screen, or the app: the owner's word, by one tap. */
const About = ({
  note,
  now,
  onSay,
}: {
  note: NoteHere
  now: Date
  onSay: (is: SaidAbout) => void
}): JSX.Element => (
  <div className="flex flex-col gap-1">
    <div
      role="radiogroup"
      aria-label={WORDS.of(WORDS.aboutLabel, note.at, now)}
      className="flex flex-wrap gap-2"
    >
      {SAID_ABOUT.map((is) => (
        <Button
          key={is}
          type="button"
          role="radio"
          aria-checked={note.about === is}
          variant={note.about === is ? "default" : "outline"}
          className="min-h-11 rounded-full"
          onClick={() => onSay(is)}
        >
          {WORDS.about[is]}
        </Button>
      ))}
    </div>
    <p className="text-muted-foreground text-xs">
      {WORDS.reads(note.stays, note.about)}
    </p>
  </div>
)

const Notes = ({
  page,
  notes,
  here,
}: {
  page: string
  notes: NotesRead
  here: ReturnType<NotesRead["getSnapshot"]>
}): JSX.Element | null => {
  const speaking = useSpeaking()
  const [isOpen, setOpen] = useState(false)
  const [isFull, setFull] = useState(false)
  const id = useId()
  const takesAbout = useHomeMayTake(ABOUT_EPOCH)
  const now = useMinuteClock()
  useEffect(() => notes.left, [notes])
  const said = notesOn(page, here)
  const newest = said.at(0)
  if (newest === undefined) return null
  const isMine = (note: string | null): boolean =>
    said.some((each) => each.id === note)
  return (
    // Clear of a button floating at the foot of its page, where one does.
    <section
      data-notes-here=""
      className="bg-card border-border/50 mt-6 shrink-0 rounded-2xl border [:has(.above-wing-bar.fixed)>&]:mb-20"
    >
      {here.fetching && isMine(here.playing) && (
        <Notice>{WORDS.fetching}</Notice>
      )}
      {isMine(here.unplayable) && (
        <Notice tone="warning" onDismiss={notes.close}>
          {WORDS.unplayable}
        </Notice>
      )}
      {isFull && (
        <Notice tone="warning" onDismiss={() => setFull(false)}>
          {WORDS.aboutFull}
        </Notice>
      )}
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={id}
        className="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left text-sm"
        onClick={() => {
          if (!isOpen) notes.opened(said)
          setOpen(!isOpen)
        }}
      >
        <TalkGlyph className="text-muted-foreground size-4 shrink-0" />
        <span className="min-w-0 flex-1">
          {WORDS.line(said.length, newest.at, now)}
        </span>
        <ChevronDown
          aria-hidden
          className={isOpen ? "size-4 rotate-180" : "size-4"}
        />
      </button>
      {isOpen && (
        <ul id={id} className="divide-border/50 divide-y px-4 pb-2">
          {said.map((note) => {
            const isPlaying = here.playing === note.id
            const action = isPlaying ? WORDS.stop : WORDS.play
            return (
              <li key={note.id} className="flex flex-col gap-1 py-2">
                {said.length > 1 && (
                  <p className="text-muted-foreground text-xs">
                    {WORDS.saidAt(note.at, now)}
                  </p>
                )}
                <Words note={note} />
                {takesAbout && hasWords(note) && (
                  <About
                    note={note}
                    now={now}
                    onSay={(is) => setFull(!notes.say(note, is))}
                  />
                )}
                {/* Gone while a note is being said, their room kept: one
                    playing would be heard in it, and neither is taken then. */}
                <div
                  className={cn(
                    "-ml-3 flex flex-wrap gap-1",
                    speaking && "invisible"
                  )}
                >
                  {note.place?.at !== "gone" && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11"
                      aria-label={WORDS.of(action, note.at, now)}
                      onClick={() => notes.play(note)}
                    >
                      {action}
                    </Button>
                  )}
                  {note.letGo !== null && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11"
                      aria-label={WORDS.of(WORDS.letGo, note.at, now)}
                      onClick={() => notes.letGo(note)}
                    >
                      {WORDS.letGo}
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
          {here.older && hasAudience("apk") && (
            <li className="py-2">
              <Link
                to="/journal/takes/$kind"
                params={{ kind: "soundbite" }}
                className="text-brand text-sm font-semibold"
              >
                {WORDS.older}
              </Link>
            </li>
          )}
        </ul>
      )}
    </section>
  )
}

export const NotesHere = (): JSX.Element | null => {
  // Here, not by page: home is read once for them all.
  const notes = phoneNotesHere()
  const here = useSyncExternalStore(notes.subscribe, notes.getSnapshot)
  const page = useMatches({
    select: (matches): string | null => {
      const match:
        | { routeId: string; params: Readonly<Record<string, string>> }
        | undefined = matches.at(-1)
      return match === undefined ? null : subjectAt(match.routeId, match.params)
    },
  })
  // Another page's line starts closed.
  return page === null ? null : (
    <Notes key={page} page={page} notes={notes} here={here} />
  )
}
