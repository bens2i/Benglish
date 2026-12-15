"""Strict schema and integrity validator for FluentLoop lessons."""

from __future__ import annotations

import json
import re
import sys
from datetime import date
from pathlib import Path
from typing import Any

ALLOWED_LEVELS = ("A1", "A2", "B1", "B2", "C1", "C2")
ALLOWED_CATEGORIES = ("Dia a Dia", "Trabalho", "Viagem", "Social", "Reforço Gemini")
ALLOWED_ACCENTS = ("en-US", "en-GB")
ALLOWED_SOURCES = ("base", "gemini")

SLUG_RE = re.compile(r"^[a-z0-9-]+$")
ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _is_non_empty_str(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _is_valid_iso_date(value: Any) -> bool:
    if not isinstance(value, str) or not ISO_DATE_RE.match(value):
        return False
    try:
        date.fromisoformat(value)
        return True
    except ValueError:
        return False


def _is_strict_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def validate_lesson(lesson: Any, index: int = 0) -> list[str]:
    """Validate a single lesson object and return a list of error messages."""
    errors: list[str] = []
    prefix = f"lesson[{index}]"

    if not isinstance(lesson, dict):
        return [f"{prefix}: expected an object (dict)."]

    lesson_id = lesson.get("id")
    if not _is_non_empty_str(lesson_id):
        errors.append(f"{prefix}.id: required non-empty string.")
    elif not SLUG_RE.match(lesson_id):
        errors.append(f"{prefix}.id: '{lesson_id}' must match slug pattern ^[a-z0-9-]+$.")
    else:
        prefix = f"lesson[{lesson_id}]"

    for field in ("title", "scenario"):
        if not _is_non_empty_str(lesson.get(field)):
            errors.append(f"{prefix}.{field}: required non-empty string.")

    if lesson.get("level") not in ALLOWED_LEVELS:
        errors.append(f"{prefix}.level: must be one of {ALLOWED_LEVELS}.")

    if lesson.get("category") not in ALLOWED_CATEGORIES:
        errors.append(f"{prefix}.category: must be one of {ALLOWED_CATEGORIES}.")

    if lesson.get("accent") not in ALLOWED_ACCENTS:
        errors.append(f"{prefix}.accent: must be one of {ALLOWED_ACCENTS}.")

    if lesson.get("source") not in ALLOWED_SOURCES:
        errors.append(f"{prefix}.source: must be one of {ALLOWED_SOURCES}.")

    estimated_minutes = lesson.get("estimated_minutes")
    if not _is_strict_int(estimated_minutes) or estimated_minutes < 1:
        errors.append(f"{prefix}.estimated_minutes: must be a positive integer.")

    if not _is_valid_iso_date(lesson.get("created_at")):
        errors.append(f"{prefix}.created_at: must be a valid ISO date YYYY-MM-DD.")

    phrases = lesson.get("phrases")
    if not isinstance(phrases, list):
        errors.append(f"{prefix}.phrases: required list of 3 to 8 items.")
    else:
        if not (3 <= len(phrases) <= 8):
            errors.append(f"{prefix}.phrases: must contain between 3 and 8 items (found {len(phrases)}).")
        seen_phrase_ids: set[str] = set()
        for p_idx, phrase in enumerate(phrases):
            p_prefix = f"{prefix}.phrases[{p_idx}]"
            if not isinstance(phrase, dict):
                errors.append(f"{p_prefix}: expected an object.")
                continue
            p_id = phrase.get("id")
            if not _is_non_empty_str(p_id):
                errors.append(f"{p_prefix}.id: required non-empty string.")
            elif not SLUG_RE.match(p_id):
                errors.append(f"{p_prefix}.id: '{p_id}' must match slug pattern ^[a-z0-9-]+$.")
            elif p_id in seen_phrase_ids:
                errors.append(f"{p_prefix}.id: duplicate phrase id '{p_id}'.")
            else:
                seen_phrase_ids.add(p_id)

            for field in ("en", "pt", "chunk", "connected_speech"):
                if not _is_non_empty_str(phrase.get(field)):
                    errors.append(f"{p_prefix}.{field}: required non-empty string.")

            pause = phrase.get("pause_seconds")
            if isinstance(pause, bool) or not isinstance(pause, (int, float)) or pause <= 0:
                errors.append(f"{p_prefix}.pause_seconds: must be a positive number.")

    quiz = lesson.get("quiz")
    if not isinstance(quiz, list) or len(quiz) < 1:
        errors.append(f"{prefix}.quiz: required list with at least 1 item.")
    else:
        for q_idx, item in enumerate(quiz):
            q_prefix = f"{prefix}.quiz[{q_idx}]"
            if not isinstance(item, dict):
                errors.append(f"{q_prefix}: expected an object.")
                continue
            if not _is_non_empty_str(item.get("prompt_pt")):
                errors.append(f"{q_prefix}.prompt_pt: required non-empty string.")
            if not _is_non_empty_str(item.get("explanation")):
                errors.append(f"{q_prefix}.explanation: required non-empty string.")

            options = item.get("options")
            if not isinstance(options, list) or len(options) < 2 or not all(_is_non_empty_str(opt) for opt in options):
                errors.append(f"{q_prefix}.options: must be a list of at least 2 non-empty strings.")
            else:
                correct_index = item.get("correct_index")
                if not _is_strict_int(correct_index) or not (0 <= correct_index < len(options)):
                    errors.append(
                        f"{q_prefix}.correct_index: must be an integer between 0 and {len(options) - 1}."
                    )

    return errors


def validate_lessons_catalog(lessons: Any) -> list[str]:
    """Validate a list of lessons, including cross-lesson uniqueness checks."""
    if not isinstance(lessons, list) or len(lessons) == 0:
        return ["catalog: expected a non-empty JSON array of lessons."]

    errors: list[str] = []
    seen_ids: set[str] = set()

    for idx, lesson in enumerate(lessons):
        errors.extend(validate_lesson(lesson, index=idx))
        if isinstance(lesson, dict) and isinstance(lesson.get("id"), str):
            lid = lesson["id"]
            if lid in seen_ids:
                errors.append(f"lesson[{idx}].id: duplicate lesson id '{lid}'.")
            seen_ids.add(lid)

    return errors


def validate_file(path: Path) -> list[str]:
    """Read a UTF-8 JSON file and validate its lessons catalog."""
    try:
        raw = path.read_text(encoding="utf-8")
    except OSError as exc:
        return [f"file: unable to read '{path}': {exc}"]

    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        return [f"json: invalid syntax in '{path}': {exc}"]

    return validate_lessons_catalog(data)


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    default_path = Path(__file__).resolve().parent.parent / "data" / "lessons.json"
    target = Path(args[0]) if args else default_path

    errors = validate_file(target)
    if errors:
        print(f"Validation failed for {target} ({len(errors)} error(s)):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    lessons = json.loads(target.read_text(encoding="utf-8"))
    print(f"Validation passed: {len(lessons)} lesson(s) valid in {target}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
