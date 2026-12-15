"""Pytest suite for FluentLoop V2 lessons schema, topic matrix, and audio helpers."""

from __future__ import annotations

import copy
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import validate_lessons as vl  # noqa: E402
import generate_audio as ga  # noqa: E402


def _make_phrases(count: int) -> list[dict]:
    speakers = ("Alex", "Sam")
    return [
        {
            "id": f"p{i}",
            "speaker": speakers[(i - 1) % 2],
            "en": f"Sample dialogue line number {i} for practice.",
            "pt": f"Linha de diálogo de exemplo número {i} para prática.",
            "chunk": f"sample chunk {i}",
            "connected_speech": f"line {i} -> /laɪn/",
            "pause_seconds": 4,
        }
        for i in range(1, count + 1)
    ]


def _make_quiz(count: int) -> list[dict]:
    return [
        {
            "prompt_pt": f"Pergunta de exemplo {i}?",
            "options": ["Option A", "Option B", "Option C"],
            "correct_index": 0,
            "explanation": "Explicação curta e objetiva.",
        }
        for i in range(1, count + 1)
    ]


def _sample_lesson(
    *,
    lesson_id: str = "b1-sample-lesson",
    level: str = "B1",
    source: str = "base",
    topics: list[str] | None = None,
    phrase_count: int | None = None,
    quiz_count: int | None = None,
) -> dict:
    p_count = phrase_count if phrase_count is not None else (8 if source == "base" else 4)
    q_count = quiz_count if quiz_count is not None else (2 if source == "base" else 1)
    return {
        "id": lesson_id,
        "title": "Sample Dialogue Lesson",
        "level": level,
        "category": "Trabalho" if source == "base" else "Reforço Gemini",
        "topics": topics or ["Present Perfect", "Phrasal Verbs"],
        "grammar_note": "Nota gramatical concisa explicando a estrutura principal da aula.",
        "accent": "en-US",
        "estimated_minutes": 8,
        "source": source,
        "created_at": "2026-12-15",
        "scenario": "Reunião rápida de alinhamento entre dois colegas.",
        "phrases": _make_phrases(p_count),
        "quiz": _make_quiz(q_count),
    }


def _build_full_synthetic_catalog() -> list[dict]:
    catalog: list[dict] = []
    for lvl in vl.ALLOWED_LEVELS:
        req = list(vl.REQUIRED_TOPICS_BY_LEVEL[lvl])
        # Distribute all required topics across 4 lessons per level (2-4 topics each)
        for i in range(4):
            chunk = [req[(i * 2) % len(req)], req[(i * 2 + 1) % len(req)]]
            if i == 3:
                for extra in req:
                    if extra not in chunk and len(chunk) < 4:
                        chunk.append(extra)
            # Ensure every required topic is covered across the 4 lessons
            catalog.append(
                _sample_lesson(
                    lesson_id=f"{lvl.lower()}-lesson-{i + 1}",
                    level=lvl,
                    source="base",
                    topics=chunk,
                    phrase_count=8 + (i % 5),  # 8..11
                    quiz_count=2,
                )
            )
    return catalog


def test_valid_base_and_gemini_lessons_pass() -> None:
    assert vl.validate_lesson(_sample_lesson(source="base", phrase_count=10, quiz_count=2)) == []
    assert vl.validate_lesson(_sample_lesson(source="gemini", phrase_count=3, quiz_count=1)) == []


def test_real_catalog_passes_v2_full_matrix_validation() -> None:
    lessons_path = ROOT / "data" / "lessons.json"
    assert vl.validate_file(lessons_path, require_full_matrix=True) == []
    assert vl.main([str(lessons_path)]) == 0


def test_rejects_phrase_and_quiz_bounds_by_source() -> None:
    base_too_short = _sample_lesson(source="base", phrase_count=6, quiz_count=1)
    errors = "\n".join(vl.validate_lesson(base_too_short))
    assert "between 8 and 12" in errors
    assert "requires at least 2" in errors

    base_too_long = _sample_lesson(source="base", phrase_count=13, quiz_count=2)
    assert any("between 8 and 12" in e for e in vl.validate_lesson(base_too_long))

    gemini_too_short = _sample_lesson(source="gemini", phrase_count=2, quiz_count=0)
    g_errors = "\n".join(vl.validate_lesson(gemini_too_short))
    assert "between 3 and 8" in g_errors
    assert "requires at least 1" in g_errors


def test_requires_topics_grammar_note_and_speaker() -> None:
    lesson = _sample_lesson(source="base")
    lesson["topics"] = ["Only One"]
    lesson["grammar_note"] = ""
    lesson["phrases"][0]["speaker"] = ""

    errors = "\n".join(vl.validate_lesson(lesson))
    assert ".topics:" in errors
    assert ".grammar_note:" in errors
    assert ".speaker:" in errors


def test_rejects_invalid_closed_list_and_slugs() -> None:
    lesson = _sample_lesson()
    lesson["id"] = "Bad_Slug!"
    lesson["level"] = "D1"
    lesson["category"] = "Aleatoria"
    lesson["accent"] = "pt-BR"
    lesson["source"] = "api"
    lesson["quiz"][0]["correct_index"] = True

    errors = "\n".join(vl.validate_lesson(lesson))
    assert "slug pattern" in errors
    assert ".level:" in errors
    assert ".category:" in errors
    assert ".accent:" in errors
    assert ".source:" in errors
    assert "correct_index" in errors


def test_full_catalog_matrix_validation() -> None:
    catalog = _build_full_synthetic_catalog()
    assert vl.validate_lessons_catalog(catalog, require_full_matrix=True) == []

    # Removing a lesson breaks the 4-per-level minimum
    incomplete = catalog[:-1]
    errors = "\n".join(vl.validate_lessons_catalog(incomplete, require_full_matrix=True))
    assert "catalog.level[C2]" in errors

    # Duplicate lesson ID is rejected
    dup = copy.deepcopy(catalog)
    dup[1]["id"] = dup[0]["id"]
    assert any("duplicate lesson id" in e for e in vl.validate_lessons_catalog(dup, require_full_matrix=False))


def test_select_voice_alternates_by_accent_and_index() -> None:
    assert ga.select_voice("en-US", 0) == "en-US-AndrewNeural"
    assert ga.select_voice("en-US", 1) == "en-US-AvaNeural"
    assert ga.select_voice("en-GB", 0) == "en-GB-RyanNeural"
    assert ga.select_voice("en-GB", 1) == "en-GB-SoniaNeural"

    slots: dict[str, int] = {}
    assert ga.select_voice_for_speaker("en-US", "Alex", 0, slots) == "en-US-AndrewNeural"
    assert ga.select_voice_for_speaker("en-US", "Sam", 1, slots) == "en-US-AvaNeural"
    assert ga.select_voice_for_speaker("en-US", "Alex", 2, slots) == "en-US-AndrewNeural"


def test_audio_output_path_structure() -> None:
    root = Path("data/audio")
    assert ga.audio_output_path(root, "b1-project-delay-sync", "p1") == Path(
        "data/audio/b1-project-delay-sync/p1.mp3"
    )
