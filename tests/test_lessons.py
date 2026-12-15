"""Pytest suite for FluentLoop lessons schema and validator."""

from __future__ import annotations

import copy
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import validate_lessons as vl  # noqa: E402
import generate_audio as ga  # noqa: E402


LESSONS_PATH = ROOT / "data" / "lessons.json"


def _sample_lesson() -> dict:
    return {
        "id": "b1-sample-lesson",
        "title": "Sample Lesson",
        "level": "B1",
        "category": "Social",
        "accent": "en-US",
        "estimated_minutes": 5,
        "source": "base",
        "created_at": "2026-12-15",
        "scenario": "A quick chat at a coffee shop.",
        "phrases": [
            {
                "id": "p1",
                "en": "How's it going?",
                "pt": "Como estão as coisas?",
                "chunk": "How's it going",
                "connected_speech": "How's it -> /haʊzɪt/",
                "pause_seconds": 3,
            },
            {
                "id": "p2",
                "en": "Can I grab a quick coffee?",
                "pt": "Posso pegar um café rápido?",
                "chunk": "grab a quick coffee",
                "connected_speech": "grab a -> /ɡræbə/",
                "pause_seconds": 4,
            },
            {
                "id": "p3",
                "en": "Let's catch up soon.",
                "pt": "Vamos colocar o papo em dia em breve.",
                "chunk": "catch up soon",
                "connected_speech": "catch up -> /kætʃʌp/",
                "pause_seconds": 3,
            },
        ],
        "quiz": [
            {
                "prompt_pt": "Como dizer 'colocar o papo em dia'?",
                "options": ["catch up", "run down", "fall out"],
                "correct_index": 0,
                "explanation": "'Catch up' significa atualizar as novidades.",
            }
        ],
    }


def test_real_catalog_passes_validation() -> None:
    errors = vl.validate_file(LESSONS_PATH)
    assert errors == []


def test_real_catalog_covers_all_six_cefr_levels() -> None:
    data = json.loads(LESSONS_PATH.read_text(encoding="utf-8"))
    levels = {lesson["level"] for lesson in data}
    assert levels == {"A1", "A2", "B1", "B2", "C1", "C2"}


def test_rejects_invalid_closed_list_values() -> None:
    lesson = _sample_lesson()
    lesson["level"] = "D1"
    lesson["category"] = "Aleatoria"
    lesson["accent"] = "pt-BR"
    lesson["source"] = "api"

    errors = vl.validate_lesson(lesson)
    joined = "\n".join(errors)
    assert ".level:" in joined
    assert ".category:" in joined
    assert ".accent:" in joined
    assert ".source:" in joined


def test_rejects_invalid_slug_and_duplicate_ids() -> None:
    l1 = _sample_lesson()
    l1["id"] = "Invalid_ID!"
    l1["phrases"][0]["id"] = "P_1"
    errors = vl.validate_lesson(l1)
    joined = "\n".join(errors)
    assert "slug pattern" in joined

    a = _sample_lesson()
    b = copy.deepcopy(a)
    catalog_errors = vl.validate_lessons_catalog([a, b])
    assert any("duplicate lesson id" in e for e in catalog_errors)

    dup_phrase = _sample_lesson()
    dup_phrase["phrases"][1]["id"] = dup_phrase["phrases"][0]["id"]
    phrase_errors = vl.validate_lesson(dup_phrase)
    assert any("duplicate phrase id" in e for e in phrase_errors)


def test_rejects_phrase_count_out_of_bounds() -> None:
    too_few = _sample_lesson()
    too_few["phrases"] = too_few["phrases"][:2]
    assert any("between 3 and 8" in e for e in vl.validate_lesson(too_few))

    too_many = _sample_lesson()
    too_many["phrases"] = [
        {**too_many["phrases"][0], "id": f"p{i}"} for i in range(1, 10)
    ]
    assert any("between 3 and 8" in e for e in vl.validate_lesson(too_many))


def test_rejects_invalid_quiz_correct_index_and_bool() -> None:
    out_of_range = _sample_lesson()
    out_of_range["quiz"][0]["correct_index"] = 3
    assert any("correct_index" in e for e in vl.validate_lesson(out_of_range))

    bool_index = _sample_lesson()
    bool_index["quiz"][0]["correct_index"] = True
    assert any("correct_index" in e for e in vl.validate_lesson(bool_index))

    empty_quiz = _sample_lesson()
    empty_quiz["quiz"] = []
    assert any(".quiz:" in e for e in vl.validate_lesson(empty_quiz))


def test_cli_main_returns_zero_for_valid_catalog() -> None:
    assert vl.main([str(LESSONS_PATH)]) == 0


def test_select_voice_alternates_by_accent_and_index() -> None:
    assert ga.select_voice("en-US", 0) == "en-US-AndrewNeural"
    assert ga.select_voice("en-US", 1) == "en-US-AvaNeural"
    assert ga.select_voice("en-US", 2) == "en-US-AndrewNeural"
    assert ga.select_voice("en-GB", 0) == "en-GB-RyanNeural"
    assert ga.select_voice("en-GB", 1) == "en-GB-SoniaNeural"
    assert ga.select_voice("en-GB", 3) == "en-GB-SoniaNeural"


def test_audio_output_path_structure() -> None:
    root = Path("data/audio")
    result = ga.audio_output_path(root, "b1-coffee-smalltalk", "p1")
    assert result == Path("data/audio/b1-coffee-smalltalk/p1.mp3")

