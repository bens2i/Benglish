"""Batch MP3 generator for FluentLoop V2 base lessons using edge-tts."""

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
    """Alternate voices by even/odd index according to lesson accent."""
    if accent not in VOICE_MAP:
        raise ValueError(f"Unsupported accent: {accent}")
    voices = VOICE_MAP[accent]
    return voices[phrase_index % 2]


def select_voice_for_speaker(
    accent: str,
    speaker: str | None,
    phrase_index: int,
    speaker_slots: dict[str, int],
) -> str:
    """Assign a consistent voice per speaker within a lesson, falling back to phrase index."""
    if accent not in VOICE_MAP:
        raise ValueError(f"Unsupported accent: {accent}")
    if speaker and speaker.strip():
        key = speaker.strip().lower()
        if key not in speaker_slots:
            speaker_slots[key] = len(speaker_slots)
        return VOICE_MAP[accent][speaker_slots[key] % 2]
    return select_voice(accent, phrase_index)


def audio_output_path(audio_root: Path, lesson_id: str, phrase_id: str) -> Path:
    """Return the target MP3 path for a lesson phrase."""
    return audio_root / lesson_id / f"{phrase_id}.mp3"


async def _synthesize_phrase(
    text: str,
    voice: str,
    output_file: Path,
    semaphore: asyncio.Semaphore,
) -> None:
    import edge_tts

    async with semaphore:
        output_file.parent.mkdir(parents=True, exist_ok=True)
        communicator = edge_tts.Communicate(text=text, voice=voice)
        await communicator.save(str(output_file))


async def generate_all_audio(
    lessons_path: Path,
    audio_root: Path,
    force: bool = False,
    concurrency: int = 6,
) -> dict[str, int]:
    """Generate missing MP3 files for all base lessons in lessons_path."""
    errors = validate_file(lessons_path, require_full_matrix=True)
    if errors:
        raise ValueError("Invalid lessons catalog:\n" + "\n".join(errors))

    lessons: list[dict[str, Any]] = json.loads(lessons_path.read_text(encoding="utf-8"))
    semaphore = asyncio.Semaphore(max(1, concurrency))
    tasks: list[asyncio.Task[None]] = []
    skipped = 0

    for lesson in lessons:
        if lesson.get("source") != "base":
            continue
        lesson_id = lesson["id"]
        accent = lesson["accent"]
        speaker_slots: dict[str, int] = {}

        for idx, phrase in enumerate(lesson["phrases"]):
            target = audio_output_path(audio_root, lesson_id, phrase["id"])
            voice = select_voice_for_speaker(accent, phrase.get("speaker"), idx, speaker_slots)
            if target.exists() and target.stat().st_size > 0 and not force:
                skipped += 1
                continue

            async def _run(t=phrase["en"], v=voice, out=target, lid=lesson_id, pid=phrase["id"]) -> None:
                await _synthesize_phrase(t, v, out, semaphore)
                print(f"[generated] {lid}/{pid}.mp3 ({v})")

            tasks.append(asyncio.create_task(_run()))

    if tasks:
        await asyncio.gather(*tasks)

    return {"generated": len(tasks), "skipped": skipped}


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
    parser.add_argument(
        "--concurrency",
        type=int,
        default=6,
        help="Number of concurrent edge-tts synthesis tasks",
    )
    args = parser.parse_args(argv)

    try:
        stats = asyncio.run(
            generate_all_audio(
                args.lessons,
                args.output,
                force=args.force,
                concurrency=args.concurrency,
            )
        )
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
