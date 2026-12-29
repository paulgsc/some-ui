"""Voices and hears an explainer essay's lines on CPU (#4119).

The Python half of `pnpm --filter www record:explainer`
(`apps/www/tests/record/explainer.ts`), which owns the cast, the policy and
the order of the steps and passes every value here; this file decides none of
them. Three commands:

- `reference`: read the cast from Drive (`podcast/reference/cast.json`,
  `podcast.cast/1`) with the service account in `DRIVE_SA_KEY_B64` (read
  only), fetch the owner's take it names, check its md5 against Drive's
  `md5Checksum` on every run, and keep the span the cast names as a mono wav:
  the clip the owner's voice is copied from.
- `lines`: for each line of a lines file (`[{id, voice, said}]`), say it with
  Chatterbox in its voice (`stock`, the model's own; or `owner`, the copy made
  from the reference), then hear it with faster-whisper, writing `<id>.wav`
  and `<id>.heard.json` beside each other. A line already said with the same
  words, voice, reference, seed and hearing model is kept, so a reworded line is the only one said again.
- `hear`: hear each of the owner's takes the script plays (`<name>.m4a`) with
  faster-whisper, writing `<name>.heard.json`; one unchanged since it was heard is kept.

Everything it writes goes under the folders it is given, which the entry
point holds outside the checkout: the owner's voice never reaches the repo.
"""

import argparse
import base64
import hashlib
import json
import os
import subprocess
import sys
from importlib.resources import files
from pathlib import Path
from types import ModuleType

VOICES = ("stock", "owner")


CAST_SCHEMA = "podcast.cast/1"


def drive_get(headers: dict, file_id: str, params: dict):
    import requests

    r = requests.get(
        f"https://www.googleapis.com/drive/v3/files/{file_id}",
        headers=headers,
        params={**params, "supportsAllDrives": True},
        timeout=300,
    )
    r.raise_for_status()
    return r


def drive_find(headers: dict, path: str) -> str:
    """The id of the one file at `path` (`podcast/reference/cast.json`),
    found folder by folder by name."""
    import requests

    parent = None
    names = path.split("/")
    for i, name in enumerate(names):
        if "'" in name or "\\" in name:
            sys.exit(f"{path}: a name with a quote or backslash isn't looked up")
        q = f"name = '{name}' and trashed = false"
        if i < len(names) - 1:
            q += " and mimeType = 'application/vnd.google-apps.folder'"
        if parent:
            q += f" and '{parent}' in parents"
        r = requests.get(
            "https://www.googleapis.com/drive/v3/files",
            headers=headers,
            params={"q": q, "fields": "files(id)", "supportsAllDrives": True,
                    "includeItemsFromAllDrives": True},
            timeout=60,
        )
        r.raise_for_status()
        found = r.json()["files"]
        if len(found) != 1:
            sys.exit(f"{path}: {len(found)} files named {name} where one was expected")
        parent = found[0]["id"]
    return parent


def reference(args: argparse.Namespace) -> None:
    """The clip the owner's voice is copied from, as the cast in Drive names
    it. Drive's md5 of the take is read on every run, so a take replaced in
    Drive, or a cast that names another, is fetched again."""
    from google.auth.transport.requests import Request
    from google.oauth2 import service_account

    creds = service_account.Credentials.from_service_account_info(
        json.loads(base64.b64decode(os.environ["DRIVE_SA_KEY_B64"])),
        scopes=["https://www.googleapis.com/auth/drive.readonly"],
    )
    creds.refresh(Request())
    headers = {"Authorization": f"Bearer {creds.token}"}
    cast = drive_get(headers, drive_find(headers, args.cast), {"alt": "media"}).json()
    try:
        if cast["schema"] != CAST_SCHEMA:
            raise KeyError("schema")
        guide, owner = cast["guide"], cast["owner"]
        ref = {k: owner["reference"][k] for k in ("driveId", "startSeconds", "seconds")}
    except (KeyError, TypeError):
        sys.exit(f"{args.cast} is not {CAST_SCHEMA}")
    if guide != {"engine": "chatterbox", "voice": "stock"} or owner.get("engine") != "chatterbox":
        sys.exit(f"{args.cast} names a cast this voicer doesn't say: Chatterbox's stock guide and its copy of the owner")
    md5 = drive_get(headers, ref["driveId"], {"fields": "md5Checksum"}).json().get("md5Checksum")
    if not md5:
        sys.exit("Drive gives no md5 for the owner's take, so it can't be checked")
    out = Path(args.out)
    asked = {"md5": md5, "startSeconds": ref["startSeconds"],
             "seconds": ref["seconds"], "rate": args.rate}
    made = out.with_suffix(".json")
    if out.exists() and made.exists() and json.loads(made.read_text()) == asked:
        print(f"reference kept: {out.name}, its take unchanged in Drive")
        return
    out.unlink(missing_ok=True)
    made.unlink(missing_ok=True)
    body = drive_get(headers, ref["driveId"], {"alt": "media"}).content
    if hashlib.md5(body).hexdigest() != md5:
        sys.exit("the take's md5 differs from Drive's; nothing kept")
    out.parent.mkdir(parents=True, exist_ok=True)
    take = out.with_suffix(".take")
    clip = out.with_suffix(".part.wav")
    take.write_bytes(body)
    try:
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-ss", str(ref["startSeconds"]),
             "-i", str(take), "-t", str(ref["seconds"]), "-ac", "1",
             "-ar", str(args.rate), str(clip)],
            check=True,
        )
        # Kept under its name only once whole, so a clip cut short is never
        # taken for the reference.
        clip.rename(out)
        made.write_text(json.dumps(asked) + "\n")
    finally:
        take.unlink(missing_ok=True)
        clip.unlink(missing_ok=True)
    print(f"reference kept: {out.name}, {ref['seconds']} s of the owner's take")


def heard_words(model, wav: Path) -> list[dict]:
    """faster-whisper's words for one line or take. The library's own loader fails in
    the container, so ffmpeg decodes to 16 kHz s16le and the model is given the
    samples."""
    import numpy as np

    pcm = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(wav), "-f", "s16le", "-ac", "1",
         "-ar", "16000", "-"],
        check=True,
        capture_output=True,
    ).stdout
    audio = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768.0
    segments, _ = model.transcribe(audio, word_timestamps=True, language="en")
    return [
        {"text": w.word.strip(), "startMs": round(w.start * 1000), "endMs": round(w.end * 1000)}
        for s in segments
        for w in (s.words or [])
    ]


def lines(args: argparse.Namespace) -> None:
    todo = json.loads(Path(args.lines).read_text())
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    # The owner's copy is only as current as the clip it was made from.
    clip = (
        hashlib.md5(Path(args.reference).read_bytes()).hexdigest()
        if args.reference
        else None
    )

    def key(line: dict) -> dict:
        return {
            "said": line["said"],
            "voice": line["voice"],
            "reference": clip if line["voice"] == "owner" else None,
            "seed": args.seed,
            "whisper": args.whisper,
        }

    def kept(line: dict) -> bool:
        heard = out / f"{line['id']}.heard.json"
        if not heard.exists() or not (out / f"{line['id']}.wav").exists():
            return False
        return json.loads(heard.read_text()).get("key") == key(line)

    for line in todo:
        if line["voice"] not in VOICES:
            sys.exit(f"{line['id']}: {line['voice']} is not a voice ({', '.join(VOICES)})")
    fresh = [line for line in todo if not kept(line)]
    print(f"{len(todo) - len(fresh)} lines kept, {len(fresh)} to say")
    if not fresh:
        return
    if any(line["voice"] == "owner" for line in fresh) and not args.reference:
        sys.exit("a line in the owner's voice needs --reference")

    # resemble-perth, Chatterbox's watermark, finds its weights through
    # pkg_resources, which setuptools dropped in 82.
    finder = ModuleType("pkg_resources")
    finder.resource_filename = lambda package, name: str(files(package) / name)
    sys.modules["pkg_resources"] = finder

    import soundfile
    import torch
    from chatterbox.tts import ChatterboxTTS
    from faster_whisper import WhisperModel

    model = ChatterboxTTS.from_pretrained(device="cpu")
    conds = {"stock": model.conds}
    if args.reference:
        model.prepare_conditionals(args.reference)
        conds["owner"] = model.conds
    hearing = WhisperModel(args.whisper, device="cpu", compute_type="int8")
    for line in fresh:
        # The conditionals persist after `prepare_conditionals`, so they are set
        # on every line, or a stock line comes out in the owner's voice. They
        # are swapped, never deep-copied: a copy raises.
        model.conds = conds[line["voice"]]
        torch.manual_seed(args.seed)
        wav = model.generate(line["said"])
        # Its hearing goes first and the audio is renamed in last, so a run
        # stopped between them leaves no hearing that vouches for other audio.
        heard = out / f"{line['id']}.heard.json"
        heard.unlink(missing_ok=True)
        part = out / f"{line['id']}.part.wav"
        soundfile.write(part, wav.squeeze(0).numpy(), model.sr)
        words = heard_words(hearing, part)
        part.rename(out / f"{line['id']}.wav")
        heard.write_text(json.dumps({"key": key(line), "words": words}) + "\n")
        print(f"said {line['id']} ({line['voice']}): {' '.join(w['text'] for w in words)}")


def hear(args: argparse.Namespace) -> None:
    """Each of the owner's takes heard, its words timed into it."""
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    model = None
    for name in args.names.split(","):
        take = Path(args.takes) / f"{name}.m4a"
        key = {"md5": hashlib.md5(take.read_bytes()).hexdigest(), "whisper": args.whisper}
        heard = out / f"{name}.heard.json"
        if heard.exists() and json.loads(heard.read_text()).get("key") == key:
            print(f"hearing kept: {name}")
            continue
        if model is None:
            from faster_whisper import WhisperModel

            model = WhisperModel(args.whisper, device="cpu", compute_type="int8")
        words = heard_words(model, take)
        heard.write_text(json.dumps({"key": key, "words": words}) + "\n")
        print(f"heard {name}: {' '.join(w['text'] for w in words)}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    ref = sub.add_parser("reference")
    ref.add_argument("--cast", required=True)
    ref.add_argument("--rate", type=int, required=True)
    ref.add_argument("--out", required=True)
    said = sub.add_parser("lines")
    said.add_argument("--lines", required=True)
    said.add_argument("--out", required=True)
    said.add_argument("--reference")
    said.add_argument("--seed", type=int, required=True)
    said.add_argument("--whisper", required=True)
    takes = sub.add_parser("hear")
    takes.add_argument("--takes", required=True)
    takes.add_argument("--names", required=True)
    takes.add_argument("--out", required=True)
    takes.add_argument("--whisper", required=True)
    args = parser.parse_args()
    {"reference": reference, "lines": lines, "hear": hear}[args.command](args)


if __name__ == "__main__":
    main()
