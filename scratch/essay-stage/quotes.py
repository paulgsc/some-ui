"""Pull-quote cards: a phrase someone said in the take, as a still for the cutaway window, so a long turn
changes on screen while its speaker talks (C2453). The words come from the essay's own essay.json
("quotes": {"<name>": ["<who said it>", "<the words, as said>", "<label>"?]}), never from this code; each card
is labelled FROM THE CALL, or by its own third item (a pickup the owner recorded later says so). Same inputs, same bytes (PIL, Inter by path).
Usage: python quotes.py <essay.json> <out dir>   (writes <out dir>/<name>.png at 1920x1080)"""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

FONT = "/usr/share/fonts/opentype/inter/Inter-%s.otf"
SURF, INK, INK2, ACCENT = (25, 25, 25), (239, 239, 239), (156, 156, 156), (245, 183, 91)


def wrap(draw, text, font, width):
    lines, line = [], ""
    for w in text.split():
        t = f"{line} {w}".strip()
        if draw.textlength(t, font=font) > width and line:
            lines.append(line)
            line = w
        else:
            line = t
    return lines + [line]


def card(who, words, path, label="FROM THE CALL"):
    im = Image.new("RGB", (1920, 1080), SURF)
    d = ImageDraw.Draw(im)
    big = ImageFont.truetype(FONT % "SemiBold", 76)
    for size in (76, 68, 60, 54):  # the largest size that fits five lines
        big = ImageFont.truetype(FONT % "SemiBold", size)
        lines = wrap(d, f"“{words}”", big, 1640)
        if len(lines) <= 5:
            break
    h = len(lines) * int(big.size * 1.3)
    y = (1080 - h) // 2 - 30
    d.rectangle((110, y - 10, 122, y + h), fill=ACCENT)
    for k, line in enumerate(lines):
        d.text((160, y + k * int(big.size * 1.3)), line, font=big, fill=INK)
    d.text((160, y + h + 40), who, font=ImageFont.truetype(FONT % "Regular", 40), fill=INK2)
    lab = ImageFont.truetype(FONT % "Bold", 30)
    tw = d.textlength(label, font=lab)
    d.rounded_rectangle((1820 - tw - 40, 990, 1820, 1046), 14, fill=INK2)
    d.text((1820 - tw - 20, 998), label, font=lab, fill=SURF)
    im.save(path, optimize=False)


if __name__ == "__main__":
    E = json.load(open(sys.argv[1]))
    os.makedirs(sys.argv[2], exist_ok=True)
    for name, (who, words, *label) in E.get("quotes", {}).items():
        card(who, words, os.path.join(sys.argv[2], f"{name}.png"), *label)
    print(len(E.get("quotes", {})), "quotes")
