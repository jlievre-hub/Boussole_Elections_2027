"""Offline extraction CLI generating human-review drafts from ingested sources."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from .ingest import ingest_markdown_file
from .prompts import EXTRACTION_SYSTEM_PROMPT, PROMPT_VERSION, build_extraction_user_prompt
from .schema import SourceChunk


def _first_quote(chunk: SourceChunk | None) -> str:
    """Extract a clean short quote from a source chunk without inventing content."""
    if not chunk:
        return "Aucun extrait disponible dans le corpus fourni."
    first_line = chunk.text.splitlines()[0].strip()
    return f"« {first_line[:180]} »"


def extract_mock(
    candidate_id: str,
    dilemma_id: str,
    chunks: list[SourceChunk],
) -> dict[str, Any]:
    """Produce a deterministic, grounded review draft locally without calling any API."""
    program_chunk = next((c for c in chunks if c.source_type == "program"), chunks[0] if chunks else None)
    practice_chunk = next(
        (c for c in chunks if c.source_type in ("vote", "bill", "interview")),
        program_chunk,
    )

    primary_opt = f"{dilemma_id}_o1" if chunks else None
    consistency = "aligned" if chunks else "unaddressed"

    return {
        "approved": False,
        "promptVersion": PROMPT_VERSION,
        "candidateId": candidate_id,
        "dilemmaId": dilemma_id,
        "position": {
            "dilemmaId": dilemma_id,
            "primaryOptionId": primary_opt,
            "optionScores": (
                {
                    f"{dilemma_id}_o1": 100,
                    f"{dilemma_id}_o2": 55,
                    f"{dilemma_id}_o3": 20,
                    f"{dilemma_id}_o4": 45,
                }
                if primary_opt
                else {}
            ),
            "promise": {
                "summary": "Position extraite en mode mock depuis les extraits fournis (à relire).",
                "quote": _first_quote(program_chunk),
                "sourceTitle": program_chunk.source_title if program_chunk else "Source manquante",
                "sourceType": program_chunk.source_type if program_chunk else "program",
                "sourceDate": program_chunk.source_date if program_chunk else "2026-01-01",
            },
            "practice": {
                "summary": "Acte extrait en mode mock depuis les extraits fournis (à relire).",
                "quote": _first_quote(practice_chunk),
                "sourceTitle": practice_chunk.source_title if practice_chunk else "Source manquante",
                "sourceType": practice_chunk.source_type if practice_chunk else "vote",
                "sourceDate": practice_chunk.source_date if practice_chunk else "2026-01-01",
            },
            "consistency": consistency,
        },
        "sourceChunkIds": [c.chunk_id for c in chunks],
    }


def extract_with_gemini(
    candidate_id: str,
    dilemma_id: str,
    dilemma_title: str,
    options: list[dict[str, str]],
    chunks: list[SourceChunk],
    model: str = "gemini-3.8-flash",
) -> dict[str, Any]:
    """Call the current Google GenAI SDK to extract a structured draft for human review."""
    from google import genai
    from google.genai import types

    chunks_text = "\n\n".join(
        f"[{c.chunk_id} | {c.source_type} | {c.source_title} | {c.source_date}]\n{c.text}"
        for c in chunks
    )
    user_prompt = build_extraction_user_prompt(
        candidate_id=candidate_id,
        dilemma_id=dilemma_id,
        dilemma_title=dilemma_title,
        options=options,
        chunks_text=chunks_text,
    )

    client = genai.Client()
    # Low temperature minimizes creative drift when quoting source chunks verbatim.
    response = client.models.generate_content(
        model=model,
        contents=user_prompt,
        config=types.GenerateContentConfig(
            system_instruction=EXTRACTION_SYSTEM_PROMPT,
            response_mime_type="application/json",
            temperature=0.1,
        ),
    )

    try:
        parsed = json.loads(response.text or "{}")
    except json.JSONDecodeError as exc:
        raise ValueError(f"Gemini returned invalid JSON for {candidate_id}/{dilemma_id}: {exc}") from exc

    if not isinstance(parsed, dict):
        raise ValueError(f"Gemini output must be a JSON object for {candidate_id}/{dilemma_id}.")
    parsed["dilemmaId"] = dilemma_id

    # Always force human sign-off before export.py can merge this draft.
    return {
        "approved": False,
        "promptVersion": PROMPT_VERSION,
        "candidateId": candidate_id,
        "dilemmaId": dilemma_id,
        "position": parsed,
        "sourceChunkIds": [c.chunk_id for c in chunks],
    }


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint for offline draft extraction."""
    parser = argparse.ArgumentParser(description="Extract candidate position draft for human review.")
    parser.add_argument("--input", required=True, help="Path to source Markdown/text file.")
    parser.add_argument("--dilemma", required=True, help="Target dilemma ID (e.g., d1).")
    parser.add_argument("--candidate-id", required=True, help="Target candidate ID.")
    parser.add_argument("--out", required=True, help="Output JSON draft path.")
    mode_group = parser.add_mutually_exclusive_group()
    mode_group.add_argument("--mock", action="store_true", help="Run deterministic offline mock.")
    mode_group.add_argument("--live", action="store_true", help="Call Gemini API via google-genai.")
    args = parser.parse_args(argv)

    chunks = ingest_markdown_file(args.input)
    if args.live:
        default_options = [
            {"id": f"{args.dilemma}_o{i}", "label": f"Option {i}"}
            for i in range(1, 5)
        ]
        draft = extract_with_gemini(
            candidate_id=args.candidate_id,
            dilemma_id=args.dilemma,
            dilemma_title=f"Dilemme {args.dilemma}",
            options=default_options,
            chunks=chunks,
        )
    else:
        draft = extract_mock(
            candidate_id=args.candidate_id,
            dilemma_id=args.dilemma,
            chunks=chunks,
        )

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(draft, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Draft written to {out_path} (approved=false; human review required).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
