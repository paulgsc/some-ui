# Clock redesign reference

This runnable prototype captures the approved prediction-first design and full-day review fixes. It is a design reference, not a replacement for Clock's app, and is intentionally outside the production bundle. It uses a fictional day, in-memory records, and no external services. No app source, APK, or portfolio capture changes are included.

Run `python3 -m http.server 4173 --bind 127.0.0.1 --directory prototypes/clock-redesign` from the repository root and open `http://127.0.0.1:4173/?demo=day`.

## Review paths

- **Now:** follow the sample from waking up through bedtime. A correct prediction takes one start-time tap. Correct only the wrong icon layer; switch activity without accepting an unrelated forecast. After expiry, the old report is historical and does not acquire a factual end.
- **Today:** save waking, skip a few scenes, and save work. A missed window must stay unconfirmed. Review part of a guessed interval; cancel returns to Today without a write. Save only the selected time and leave the later work report alone. At a known adjacent transition, an edit previews both sides.
- **Practice:** use `?demo=lunch` for the parked-lunch shortcut. Opening TOPIK is not completion. Closing, taking an exercise directly, and dismissing a suggestion are separate actions. Car Bluetooth is only a place signal.

## Integration handoff

[#3934](https://github.com/paulgsc/some-ui/pull/3934) is the landed timeline-only fix; preserve its live and timely report behaviour. Port the interactions into the existing Clock components and record projections, not this fixture's state machine. [#3932](https://github.com/paulgsc/some-ui/issues/3932) tracks correction truth and UI, including the unresolved duplicate-count bug. [#3933](https://github.com/paulgsc/some-ui/issues/3933) tracks time-aware forecasts, retained guesses, and practice entry provenance. Reuse the app's own exercise evidence and verify on Android before treating the experience as shipped. Use this reference, not footage of the old UI, when reviewing the redesign.
