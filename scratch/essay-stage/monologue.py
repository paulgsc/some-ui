"""No monologue (the owner's rule, C2453): an essay may not hold one voice with nothing changing on screen, or
give one speaker a long run with no moderator beat and no visual turn. A pure check over the cut list, the
cutaways and the chapter beats; run.sh runs it before the stage is drawn, so an essay that breaks it is
never rendered.

- MAX_STILL_S: the longest stretch with one voice (or none) and no change on screen. A change on screen is
  a cutaway opening or closing, or a chapter card.
- MAX_RUN_S: the longest run of one speaker (consecutive turns, whoever they address) that holds no
  visual turn (a cutaway opening). A moderator beat is another speaker, so it ends a run.

Usage: python monologue.py <cut.json> <cuts.json> [--report]   (exit 1, and each breach, when it fails)
"""
import json
import sys

MAX_STILL_S = 20.0  # policy (C2453): one voice and an unchanged screen, at most this long
MAX_RUN_S = 35.0  # policy (C2453): one speaker with no moderator beat or visual turn, at most this long


def spans_of(cut):
    """[(who, t0, t1)] of every voiced piece, in essay time."""
    return sorted(((t["who"], p["t0"], p["t1"]) for t in cut["turns"] if t["who"] != "demo" for p in t["pieces"]), key=lambda s: s[1])


def screen_changes(cut, cuts):
    """Essay times at which the screen changes: each cutaway's start and end, and each chapter card."""
    ts = {c["at"] for c in cuts} | {round(c["at"] + c["dur"], 3) for c in cuts}
    ts |= {c[0] for c in cut.get("cards", [])}
    return sorted(ts)


def runs_of(spans):
    """Maximal runs of one speaker: consecutive pieces of the same voice, however they are spaced."""
    out = []
    for who, a, b in spans:
        if out and out[-1][0] == who:
            out[-1][2] = b
        else:
            out.append([who, a, b])
    return out


def breaches(cut, cuts):
    """Every place the essay breaks the rule, as (kind, from s, to s, who, length s)."""
    spans = spans_of(cut)
    runs = runs_of(spans)
    marks = screen_changes(cut, cuts)
    starts = [c["at"] for c in cuts]
    out = []
    for who, a, b in runs:
        if b - a > MAX_RUN_S and not any(a < s < b for s in starts):
            out.append(("run", a, b, who, b - a))
        # inside a run, the screen must change at least every MAX_STILL_S
        cuts_in = [a] + [m for m in marks if a < m < b] + [b]
        for x, y in zip(cuts_in, cuts_in[1:]):
            if y - x > MAX_STILL_S:
                out.append(("still", x, y, who, y - x))
    return out


def longest(cut, cuts):
    """The longest single-voice run, and the longest stretch of one voice with an unchanged screen."""
    runs = runs_of(spans_of(cut))
    marks = screen_changes(cut, cuts)
    run = max(runs, key=lambda r: r[2] - r[1])
    still = (0.0, None)
    for who, a, b in runs:
        pts = [a] + [m for m in marks if a < m < b] + [b]
        for x, y in zip(pts, pts[1:]):
            if y - x > still[0]:
                still = (y - x, (who, x, y))
    return {"run": (run[0], round(run[1], 1), round(run[2] - run[1], 1)),
            "still": (still[1][0], round(still[1][1], 1), round(still[0], 1))}


if __name__ == "__main__":
    cut, cuts = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
    mm = lambda x: "%d:%02d" % (int(x) // 60, int(x) % 60)
    L = longest(cut, cuts)
    print("longest run: %s %.1f s at %s; longest unchanged screen: %s %.1f s at %s" % (
        L["run"][0], L["run"][2], mm(L["run"][1]), L["still"][0], L["still"][2], mm(L["still"][1])))
    B = breaches(cut, cuts)
    for kind, a, b, who, d in B:
        print(f"  {kind:5s} {who:3s} {mm(a)}–{mm(b)} {d:.1f} s")
    if B and "--report" not in sys.argv:
        sys.exit(f"monologue: {len(B)} breach(es) of C2453 (MAX_STILL_S {MAX_STILL_S}, MAX_RUN_S {MAX_RUN_S})")
