"""Batch MP3 generator for FluentLoop base lessons using edge-tts."""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path
from typing import Any

from validate_lessons import validate_file

VOICE_MAP: dict[str, tuple[str, str]] = {
    "en-US": ("en-US-AndrewNeural", "en-US-AvaNeural"),
    "en-GB": ("en-GB-RyanNeural", "en-GB-SoniaNeural"),
}


def select_voice(accent: str, phrase_index: int) -> str:
    """Alternate voices by even/odd phrase index according to lesson accent."""
    if accent not in VOICE_MAP:
        raise ValueError(f"Unsupported accent: {accent}")
    voices = VOICE_MAP[accent]
    return voices[phrase_index % 2]


def audio_output_path(audio_root: Path, lesson_id: str, phrase_id: str) -> Path:
    """Return the target MP3 path for a lesson phrase."""
    return audio_root / lesson_id / f"{phrase_id}.mp3"


async def _synthesize_phrase(text: str, voice: str, output_file: Path) -> None:
    import edge_tts

    output_file.parent.mkdir(parents=True, exist_ok=True)
    communicator = edge_tts.Communicate(text=text, voice=voice)
    await communicator.save(str(output_file))


async def generate_all_audio(
    lessons_path: Path,
    audio_root: Path,
    force: bool = False,
) -> dict[str, int]:
    """Generate missing MP3 files for all base lessons in lessons_path."""
    errors = validate_file(lessons_path)
    if errors:
        raise ValueError("Invalid lessons catalog:\n" + "\n".join(errors))

    lessons: list[dict[str, Any]] = json.loads(lessons_path.read_text(encoding="utf-8"))
    generated = 0
    skipped = 0

    for lesson in lessons:
        if lesson.get("source") != "base":
            continue
        lesson_id = lesson["id"]
        accent = lesson["accent"]

        for idx, phrase in enumerate(lesson["phrases"]):
            target = audio_output_path(audio_root, lesson_id, phrase["id"])
            if target.exists() and target.stat().st_size > 0 and not force:
                skipped += 1
                continue

            voice = select_voice(accent, idx)
            await _synthesize_phrase(phrase["en"], voice, target)
            generated += 1
            print(f"[generated] {lesson_id}/{phrase['id']}.mp3 ({voice})")

    return {"generated": generated, "skipped": skipped}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate neural MP3 audio for FluentLoop lessons.")
    project_root = Path(__file__).resolve().parent.parent
    parser.add_argument(
        "--lessons",
        type=Path,
        default=project_root / "data" / "lessons.json",
        help="Path to lessons.json",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=project_root / "data" / "audio",
        help="Output directory for generated MP3 files",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Regenerate MP3 files even if they already exist",
    )
    args = parser.parse_args(argv)

    try:
        stats = asyncio.run(generate_all_audio(args.lessons, args.output, force=args.force))
    except ModuleNotFoundError:
        print("Error: 'edge-tts' is not installed. Run: python -m pip install edge-tts", file=sys.stderr)
        return 1
    except Exception as exc:  # noqa: BLE001
        print(f"Error generating audio: {exc}", file=sys.stderr)
        return 1

    print(f"Audio generation complete: {stats['generated']} generated, {stats['skipped']} skipped.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
