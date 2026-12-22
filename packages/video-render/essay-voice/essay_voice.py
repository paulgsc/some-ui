"""Voices and hears an explainer essay's lines on CPU (#4119).

The Python half of `pnpm --filter www record:explainer`
(`apps/www/tests/record/explainer.ts`), which owns the cast, the policy and
the order of the steps and passes every value here; this file decides none of
them. Two commands:

- `reference`: fetch the owner's take from Drive by id with the service
  account in `DRIVE_SA_KEY_B64` (read only), check its md5 against Drive's
  `md5Checksum`, and keep its first seconds as a mono wav: the clip the
  owner's voice is copied from.
- `lines`: for each line of a lines file (`[{id, voice, said}]`), say it with
  Chatterbox in its voice (`stock`, the model's own; or `owner`, the copy made
  from the reference), then hear it with faster-whisper, writing `<id>.wav`
  and `<id>.heard.json` beside each other. A line already said with the same
  words, voice, reference, seed and hearing model is kept, so a reworded line is the only one said again.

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
from pathlib import Path

VOICES = ("stock", "owner")


def reference(args: argparse.Namespace) -> None:
    import requests
    from google.auth.transport.requests import Request
    from google.oauth2 import service_account

    out = Path(args.out)
    asked = {"driveId": args.drive_id, "seconds": args.seconds, "rate": args.rate}
    made = out.with_suffix(".json")
    if out.exists() and made.exists() and json.loads(made.read_text()) == asked:
        print(f"reference kept: {out.name}")
        return
    out.unlink(missing_ok=True)
    made.unlink(missing_ok=True)
    creds = service_account.Credentials.from_service_account_info(
        json.loads(base64.b64decode(os.environ["DRIVE_SA_KEY_B64"])),
        scopes=["https://www.googleapis.com/auth/drive.readonly"],
    )
    creds.refresh(Request())
    headers = {"Authorization": f"Bearer {creds.token}"}
    api = f"https://www.googleapis.com/drive/v3/files/{args.drive_id}"
    meta = requests.get(
        api, headers=headers, params={"fields": "md5Checksum"}, timeout=60
    )
    meta.raise_for_status()
    body = requests.get(api, headers=headers, params={"alt": "media"}, timeout=300)
    body.raise_for_status()
    if hashlib.md5(body.content).hexdigest() != meta.json()["md5Checksum"]:
        sys.exit("the reference's md5 differs from Drive's; nothing kept")
    out.parent.mkdir(parents=True, exist_ok=True)
    take = out.with_suffix(".take")
    clip = out.with_suffix(".part.wav")
    take.write_bytes(body.content)
    try:
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", str(take), "-t", str(args.seconds),
             "-ac", "1", "-ar", str(args.rate), str(clip)],
            check=True,
        )
        # Kept under its name only once whole, so a clip cut short is never
        # taken for the reference.
        clip.rename(out)
        made.write_text(json.dumps(asked) + "\n")
    finally:
        take.unlink(missing_ok=True)
        clip.unlink(missing_ok=True)
    print(f"reference kept: {out.name}, its first {args.seconds} s")


def heard_words(model, wav: Path) -> list[dict]:
    """faster-whisper's words for one line. The library's own loader fails in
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


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    ref = sub.add_parser("reference")
    ref.add_argument("--drive-id", required=True)
    ref.add_argument("--seconds", type=int, required=True)
    ref.add_argument("--rate", type=int, required=True)
    ref.add_argument("--out", required=True)
    said = sub.add_parser("lines")
    said.add_argument("--lines", required=True)
    said.add_argument("--out", required=True)
    said.add_argument("--reference")
    said.add_argument("--seed", type=int, required=True)
    said.add_argument("--whisper", required=True)
    args = parser.parse_args()
    {"reference": reference, "lines": lines}[args.command](args)


if __name__ == "__main__":
    main()
