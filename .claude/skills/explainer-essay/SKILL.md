---
name: explainer-essay
description: Make an explainer essay, the owner's short audio podcast that walks them through one thing (how to use part of the app, where to start on something broken, the options on a moving story, or how something works), voiced by Chatterbox's guide and a copy of the owner's voice, heard back with Whisper, and delivered to Drive. Use when the owner asks for an explainer essay, a podcast or video essay that explains, helps them diagnose, or reminds them how something works, or says "make an essay about …", "explain X as an essay", "I want to know how X works again".
---

# explainer-essay

The rules are `docs/conversation-essays.md`, "Explainer essays". This file is only the order
to follow. The owner's own words behind every rule are on #2980.

1. **Read the section** in full, and the #2980 comments it links when a rule is unclear. Name
   the essay's goal in one line, in the owner's words, and which of the four situations it is.
2. **Gather what it explains** from the code at `main` (note the sha), and run every command
   the essay will hand the owner. Keep only those that work.
3. **Write the script and episode** in a scratch folder outside the checkout, as the section's
   "Making one" says: the purpose hook first, the one thing, each term motivated as it comes,
   and an ending the owner can act on. Write the notes file (`<name>-v<n>.md`): what the audio
   says is there, every command and file name exactly, for an essay about a Rust Rounds week
   the readings its file lists (each ticket's `readings`, #4153) and no others, and, when the essay hands out
   exercises, a ready-to-paste block for a Claude session in case the owner gets stuck.
   An essay is audio (a few are later picked to become video essays) unless it's a guide,
   where the owner must see what's said (a screen in the app, a command, logs). In a guide, give each step the owner pauses to take a `pause`
   card in the script, and each screen of the app a `walk` card (the section's "The look"
   says how its walk is made), and give the guide's other lines something to look at: a real
   screen or a plain list first, and a `key` card only for a statement worth remembering. A card stays
   up over the lines after it. Tin Bird has no captions, so a line with nothing on screen is refused, as is
   a card on a character's first line or on a chapter's opening line, which has the chapter's (the
   doc's "What is on screen"). `record:explainer` ignores cards without `--video`.
   Then have a fresh agent retell the script, and fix what it can't ("Making one", "The
   retelling").
4. **Review the script, before any voice** (the section's "The review"). Write the plan from the
   goal line at step 1, before the script: what the essay sets out to do, and about 12 questions
   with the facts that answer them. Then:

   ```sh
   pnpm --filter www review:essay --plan <dir>/plan.json --script <dir>/script.json \
     --out <dir>/review.json --listener <a small model> --marker <a larger one>
   ```

   For a guide, or a script that plays the owner's own recordings, run step 5's command first, without
   `--review` (a guide's with `--video`, and `--backgrounds` if it names any). It refuses a guide that
   can't be staged and stops at the missing review with nothing voiced. If the script plays takes, it
   hears them first and prints the folder their hearings are in: add that folder here as `--heard`.

   Answer every finding in `<dir>/review.json` (`answer: {did, why}`): cut it, change it, or keep
   it and say why. A line the owner asked for is kept, unless they say otherwise.
   Deliver the review with the script (`<name>.review.json` in the work folder), and give the
   scores, what you cut and what you kept in the report.

5. **Make it:**

   ```sh
   pnpm --filter www record:explainer --episode <dir>/episode.json \
     --script <dir>/script.json --work <dir>/work --name <episode>-v<n> \
     --review <dir>/review.json
   ```

   When the script plays the owner's own recordings (`mo` turns, the section's "Making one"), add
   `--takes <folder>` with each `<take>.m4a`. Every recording of the owner's is a `mo` turn, never
   a kept `sp` line, and a lone sniff in one is silenced in a copy first (the section says why).

   For a guide, get the voice right first, then add `--video` for `<name>.mp4`. Watch the
   frames of every scene at full size before you deliver it.

   The first run makes the Python environment and downloads the models (several minutes); a
   line takes 4 to 6 times its length to say. Needs `DRIVE_SA_KEY_B64` for the owner's voice,
   whose take the cast file in Drive names (`podcast/reference/cast.json`).

6. **Check every line's hearing.** For each `differs` line it prints, decide by the section's
   rule: reword a near-miss that changes the meaning and run again (only reworded lines are
   said again), and leave one that doesn't. The hearing is the only check a session has, so
   the report says no one has listened yet.
7. **Deliver** to Drive `podcast/<episode>/`: the mp3 (or a guide's mp4 and its subtitles, `<name>.srt`), the notes (`text/markdown`), the
   script and its review (both `application/json`), conversion off. Read the `drive-sop` skill first; an mp3 over
   about 7 MB goes through its "A file too big for the connector". **Never** put the owner's
   reference, a line, the podcast or the mp3 in GitHub, in any form.
8. **Report** to the owner: the goal line, the Drive links, the length, which lines were
   reworded for the hearing, and any `differs` line left as it is and why.

A rule that failed the essay (the owner's verdict, or what you found) is fixed in the section
by PR, with the owner's words on #2980.
