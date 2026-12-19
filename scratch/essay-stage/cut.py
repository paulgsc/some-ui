"""The essay's cut list: every piece of audio, where it comes from and where it lands in the essay.

Everything about one essay (which words are kept, which go, where the demo sits, which aside follows
which turn) is in that essay's own essay.json, kept with the take and never in git. This file holds
only the policy below and the way pieces are cut.

Usage: python cut.py <essay.json> <out cut.json>   (paths in essay.json are relative to its folder)
"""
import json
import os
import re
import runpy
import sys

import soundfile as sf

# Policy (owner calls, moved in the open): speeds are set from measured articulation rates so both
# voices land at the same pace; pauses inside a turn are shortened, never removed.
SPLIT_GAP_S = 0.8  # a pause longer than this inside a turn is dead air
GAP_KEEP_S = 0.3  # what's kept of it (source seconds)
TURN_GAP_S = 0.3  # silence between turns (essay seconds)
TITLE_S = 0.0  # the title card after the opener: none (the owner asked for none in the life-engine essay)
END_S = 6.0  # the end card
BEAT_S = 0.8  # a meaningful pause at each section change (C2453), with its chapter card
CARD_S = 2.4  # how long a chapter card shows, from the start of its beat

cfg_path, out_path = sys.argv[1:3]
os.chdir(os.path.dirname(os.path.abspath(cfg_path)))
E = json.load(open(os.path.basename(cfg_path)))

# Each agent's factor puts it at the owner's pace: owner factor x owner rate / agent rate.
SPEED = {"ow": E["speed"]["ow"]}
for who in E["take"]["agents"]:
    SPEED[who] = round(E["speed"]["ow"] * E["speed"]["rates"]["ow"] / E["speed"]["rates"][who], 3)

W = json.load(open(E["take"]["words"]))["words"]
_n = lambda w: re.sub(r"[^a-z0-9]", "", w.lower())
_seq = [_n(w["text"]) for w in W]

# The review panel's agreed cuts: whole sentences or clauses, each found once in the take's words.
# A word that is only punctuation ("%") is matched past, and dropped with the words around it.
_at = [i for i, x in enumerate(_seq) if x]
_tok = [_seq[i] for i in _at]
DROP = set()
for ph in E.get("panelCuts", []):
    toks = [x for x in (_n(t) for t in ph.split()) if x]
    hits = [i for i in range(len(_tok)) if _tok[i : i + len(toks)] == toks]
    assert len(hits) == 1, f"a panel cut must match the take's words exactly once ({len(hits)} found)"
    DROP.update(range(_at[hits[0]], _at[hits[0] + len(toks) - 1] + 1))
# Protected words (essay.json "protected": phrases), such as the turn-taking lines that keep an essay a
# conversation (C2453): no panel cut may touch them.
for ph in E.get("protected", []):
    toks = [x for x in (_n(t) for t in ph.split()) if x]
    hits = [i for i in range(len(_tok)) if _tok[i : i + len(toks)] == toks]
    assert len(hits) == 1, f"a protected phrase must match the take's words exactly once ({len(hits)} found)"
    span = set(range(_at[hits[0]], _at[hits[0] + len(toks) - 1] + 1))
    assert not span & DROP, f"a panel cut touches a protected line: {ph}"


def pieces_of(words, prev_end, next_start, drop=()):
    """[[from, to, words]] in source seconds: a turn's words split at dead air and at dropped words."""
    a = max(words[0][1] - 0.12, prev_end + 0.03)
    out, cur = [], [a, None, []]
    gone = None  # the dropped run just passed: [start, end]
    for k, (txt, s, e) in enumerate(words):
        if k in drop:
            if gone is not None:
                gone[1] = e
            else:
                gone = [s, e]
                if cur[1] is None:
                    cur[0] = None
            continue
        if gone is not None:
            if cur[1] is not None:
                cur[1] = min(cur[1] + 0.12, gone[0] - 0.02)
                out.append(cur)
            cur = [max(s - 0.1, gone[1] + 0.02), None, []]
            gone = None
        if cur[0] is None:
            cur[0] = max(s - 0.12, prev_end + 0.03)
        if cur[1] is not None and s - cur[1] > SPLIT_GAP_S:
            cur[1] = cur[1] + GAP_KEEP_S / 2
            out.append(cur)
            cur = [s - GAP_KEEP_S / 2, None, []]
        cur[2].append([txt, s, e])
        cur[1] = e
    if cur[1] is None:
        return out
    cur[1] = min(cur[1] + 0.15, next_start - 0.03) if gone is None else min(cur[1] + 0.12, gone[0] - 0.02)
    out.append(cur)
    return out


def phone_words(name):
    """A phone clip's words: all of them, its first keepWords, or through endAfterWord."""
    p = E["phone"][name]
    doc = json.load(open(p["words"]))
    ws = [[w["word"].strip(), w["start"], w["end"]] for s in doc["segments"] for w in s["words"]]
    if "keepWords" in p:
        ws = ws[: p["keepWords"]]
    if "endAfterWord" in p:
        ws = ws[: next(k for k, w in enumerate(ws) if _n(w[0]) == p["endAfterWord"]) + 1]
    return ws


def lines_of(d, text):
    return {f"{d}/t{k:03d}.wav": r[1] for k, r in enumerate(runpy.run_path(text)["TURNS"], 1)}


A = E.get("asides")
TEXT = {}
if A:
    TEXT.update(lines_of(f"{A['dir']}/lines", f"{A['dir']}/turns.py"))
if "demo" in E:
    TEXT.update(lines_of(E["demo"]["lines"], E["demo"]["linesText"]))
DEMO = json.load(open(E["demo"]["plan"])) if "demo" in E else None
EDGE = {(i, j): (a, b) for i, j, a, b in E.get("edges", [])}

turns, t = [], 0.0
CARDS = []  # [[from, to, title]]: each section's chapter card, from essay.json "chapters" (segment n: title)
CHAPTERS = {str(k): v for k, v in E.get("chapters", {}).items()}


def put(turn, ps, f):
    global t
    for a, b, ws in ps:
        d = (b - a) / f
        turn["pieces"].append({"a": round(a, 3), "b": round(b, 3), "f": f, "t0": round(t, 3), "t1": round(t + d, 3), "words": ws})
        t += d
    turns.append(turn)


def phone(n, name):
    ws = phone_words(name)
    put({"n": n, "who": "ow", "src": name, "pieces": []}, pieces_of(ws, -1, ws[-1][2] + 0.6), SPEED["ow"])


def aside(after, when="after"):
    """The synthetic line, or lines in order, that follow segment `after` (or, with when="before", come
    just before it, after its chapter beat): "t002" or ["t002", "t003"]."""
    global t
    if not A or str(after) not in A.get(when, {}):
        return
    ids = A[when][str(after)]
    for k, tid in enumerate([ids] if isinstance(ids, str) else ids):
        f = f"{A['dir']}/lines/{tid}.wav"
        d = sf.info(f).duration
        turns.append({"n": f"tb{after}" + ("" if k == 0 else f".{k}"), "who": "tb", "src": "tin", "file": f, "text": TEXT[f],
                      "pieces": [{"a": 0, "b": round(d, 3), "f": 1, "t0": round(t, 3), "t1": round(t + d, 3), "words": []}]})
        t += d + TURN_GAP_S


if E.get("opener"):
    phone(0, E["opener"])
title = [round(t + 0.6, 3), round(t + 0.6 + TITLE_S, 3)]
t = title[1]
aside(0)
def beat(n):
    """A section change: a pause, its chapter card, then the line that opens the section."""
    global t
    if (n > 1 or E.get("opener")) and str(n) in CHAPTERS:  # the first segment has a card only after an opener
        CARDS.append([round(t, 3), round(t + CARD_S, 3), CHAPTERS[str(n)]])
        t += BEAT_S
    aside(n, "before")


for n, seg in enumerate(E["segments"], 1):
    beat(n)
    if seg[0] == "phone":
        phone(n, seg[1])
        t += TURN_GAP_S
        continue
    if seg[0] == "demo":
        dur = DEMO["dur"]
        turns.append({"n": n, "who": "demo", "src": "demo", "pieces": [{"a": 0, "b": dur, "f": 1, "t0": round(t, 3), "t1": round(t + dur, 3), "words": []}]})
        for c in DEMO["chapters"]:
            for ln in c["lines"]:
                turns.append({"n": f"demo{ln['id']}", "who": "tb", "src": "tin", "file": ln["file"], "text": TEXT[ln["file"]], "chapter": c["chapter"],
                              "pieces": [{"a": 0, "b": round(ln["t1"] - ln["t0"], 3), "f": 1, "t0": round(t + ln["t0"], 3), "t1": round(t + ln["t1"], 3), "words": []}]})
        t += dur + TURN_GAP_S
        continue
    who, i, j = seg
    ws = [[W[k]["text"], W[k]["startMs"] / 1000, W[k]["endMs"] / 1000] for k in range(i, j + 1)]
    prev_end = W[i - 1]["endMs"] / 1000
    next_start = W[j + 1]["startMs"] / 1000 if j + 1 < len(W) else ws[-1][2] + 1
    ps = pieces_of(ws, prev_end, next_start, {k - i for k in DROP if i <= k <= j})
    if not ps:  # every word of it cut; a line that follows it still plays
        aside(n)
        continue
    ea, eb = EDGE.get((i, j), (None, None))
    if ea is not None:
        ps[0][0] = ea
    if eb is not None:
        ps[-1][1] = eb
    put({"n": n, "who": who, "src": "take", "words_idx": [i, j], "pieces": []}, ps, SPEED[who])
    t += TURN_GAP_S
    aside(n)
end = [round(t + 0.5, 3), round(t + 0.5 + END_S, 3)]
json.dump({"speed": SPEED, "title": title, "end": end, "dur": end[1], "turns": turns, "cards": CARDS}, open(out_path, "w"), indent=0)
src = sum(p["b"] - p["a"] for tt in turns for p in tt["pieces"])
print("turns", len(turns), "source kept %.1f s" % src, "essay %d:%02d" % (end[1] // 60, end[1] % 60))
