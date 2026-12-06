"""Offline extraction CLI generating human-review drafts from ingested sources."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from .ingest import ingest_file
from .models import export_json_schema
from .prompts import EXTRACTION_SYSTEM_PROMPT, PROMPT_VERSION, build_extraction_user_prompt
from .schema import SourceChunk
from .verify import verify_draft

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
SUPPORTED_GEMINI_MODELS: tuple[str, ...] = (
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
)

_PIPELINE_DIR = Path(__file__).resolve().parent.parent
_DEFAULT_DILEMMAS_PATHS: tuple[Path, ...] = (
    _PIPELINE_DIR.parent / "editorial" / "registry" / "dilemmas.json",
    _PIPELINE_DIR.parent / "web" / "src" / "data" / "split" / "core.json",
    _PIPELINE_DIR.parent / "web" / "src" / "data" / "election-2027.json",
)


def load_dilemmas_registry(
    dilemmas_file: str | Path | None = None,
) -> dict[str, dict[str, Any]]:
    """Load canonical dilemma definitions keyed by `dilemma_id`."""
    candidates: list[Path] = []
    if dilemmas_file is not None:
        candidates.append(Path(dilemmas_file))
    else:
        candidates.extend(_DEFAULT_DILEMMAS_PATHS)

    for path in candidates:
        if not path.exists():
            continue
        payload = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(payload, list):
            items = payload
        elif isinstance(payload, dict) and isinstance(payload.get("dilemmas"), list):
            items = payload["dilemmas"]
        else:
            continue
        return {
            d["id"]: d
            for d in items
            if isinstance(d, dict) and isinstance(d.get("id"), str)
        }

    raise FileNotFoundError(
        "Unable to locate canonical dilemmas registry (expected editorial/registry/dilemmas.json)."
    )


def _first_quote(chunk: SourceChunk | None) -> str:
    """Extract a verbatim quote substring from a SourceChunk without inventing text."""
    if not chunk:
        return "Aucun extrait disponible dans le corpus fourni."
    first_line = chunk.text.splitlines()[0].strip()
    return first_line[:220]


def _build_legacy_claim(chunk: SourceChunk | None, default_type: str, summary: str) -> dict[str, Any]:
    """Build a backwards-compatible SourcedClaim dict for offline mock testing."""
    if not chunk:
        return {
            "summary": summary,
            "quote": "Aucun extrait disponible dans le corpus fourni.",
            "sourceTitle": "Source manquante",
            "sourceType": default_type,
            "sourceDate": "2026-10-12",
        }
    claim: dict[str, Any] = {
        "chunkId": chunk.chunk_id,
        "summary": summary,
        "quote": _first_quote(chunk),
        "sourceTitle": chunk.source_title,
        "sourceType": chunk.source_type,
        "sourceDate": chunk.source_date,
    }
    if chunk.source_url:
        claim["sourceUrl"] = chunk.source_url
    if chunk.archive_url:
        claim["archiveUrl"] = chunk.archive_url
    return claim


def extract_mock(
    candidate_id: str,
    dilemma_id: str,
    chunks: list[SourceChunk],
    dilemma: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Produce a deterministic, grounded review draft locally without calling any API.

    Preserves `position` structure expected by existing offline unit tests while
    also populating v2 review metadata (`stanceStatus`, `promises`, `practices`).
    """
    program_chunk = next(
        (c for c in chunks if c.source_type in ("program", "official_response")),
        chunks[0] if chunks else None,
    )
    practice_chunk = next(
        (c for c in chunks if c.source_type in ("vote", "bill", "interview")),
        program_chunk,
    )

    options = (
        dilemma.get("options", [])
        if isinstance(dilemma, dict) and isinstance(dilemma.get("options"), list)
        else []
    )
    option_ids = [o["id"] for o in options if isinstance(o, dict) and isinstance(o.get("id"), str)]
    if not option_ids:
        option_ids = [f"{dilemma_id}_o{i}" for i in range(1, 5)]

    primary_opt = option_ids[0] if chunks else None
    stance_status = "positioned" if chunks else "pending_program"
    consistency = "aligned" if chunks else "unaddressed"

    option_scores: dict[str, int] = {}
    if primary_opt:
        # Simple monotonic fallback for v1 compatibility tests; real scores are computed by export.py.
        for idx, opt_id in enumerate(option_ids):
            option_scores[opt_id] = 100 if idx == 0 else max(0, 100 - idx * 30)

    promise_claim = _build_legacy_claim(
        program_chunk,
        "program",
        "Position extraite en mode mock depuis les extraits fournis (à relire).",
    )
    practice_claim = _build_legacy_claim(
        practice_chunk,
        "vote",
        "Acte extrait en mode mock depuis les extraits fournis (à relire).",
    )

    draft: dict[str, Any] = {
        "approved": False,
        "promptVersion": PROMPT_VERSION,
        "candidateId": candidate_id,
        "dilemmaId": dilemma_id,
        "stanceStatus": stance_status,
        "suggestedPrimaryOptionId": primary_opt,
        "promises": [promise_claim] if program_chunk else [],
        "practices": [practice_claim] if practice_chunk else [],
        "position": {
            "dilemmaId": dilemma_id,
            "stanceStatus": stance_status,
            "primaryOptionId": primary_opt,
            "optionScores": option_scores,
            "promise": promise_claim,
            "practice": practice_claim,
            "promises": [promise_claim] if program_chunk else [],
            "practices": [practice_claim] if practice_chunk else [],
            "consistency": consistency,
        },
        "sourceChunkIds": [c.chunk_id for c in chunks],
    }
    if chunks:
        chunks_by_id = {c.chunk_id: c for c in chunks}
        return verify_draft(draft, chunks_by_id).verified_draft
    return draft


def extract_with_gemini(
    candidate_id: str,
    dilemma_id: str,
    dilemma_title: str,
    options: list[dict[str, str]],
    chunks: list[SourceChunk],
    *,
    dilemma_context: str = "",
    axis_id: str = "",
    model: str = DEFAULT_GEMINI_MODEL,
    votes_by_ref: dict[str, dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Call Google GenAI SDK (`google-genai`) for verbatim quote extraction.

    Deliberately omits `temperature` (unsupported on Gemini 3.6+/3.8) and uses
    structured `response_json_schema` restricting output to retrieval & quotes.
    """
    if len(options) < 3:
        raise ValueError(
            f"Dilemma '{dilemma_id}' must provide at least 3 dynamic options (got {len(options)})."
        )

    from google import genai  # type: ignore[import-not-found]
    from google.genai import types  # type: ignore[import-not-found]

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
        dilemma_context=dilemma_context,
        axis_id=axis_id,
    )

    response_schema = export_json_schema("LLMExtractionResponse")
    config_kwargs: dict[str, Any] = {
        "system_instruction": EXTRACTION_SYSTEM_PROMPT,
        "response_mime_type": "application/json",
        "response_json_schema": response_schema,
    }

    client = genai.Client()
    response = client.models.generate_content(
        model=model,
        contents=user_prompt,
        config=types.GenerateContentConfig(**config_kwargs),
    )

    try:
        parsed = json.loads(response.text or "{}")
    except json.JSONDecodeError as exc:
        raise ValueError(
            f"Gemini returned invalid JSON for {candidate_id}/{dilemma_id}: {exc}"
        ) from exc

    if not isinstance(parsed, dict):
        raise ValueError(
            f"Gemini output must be a JSON object for {candidate_id}/{dilemma_id}."
        )

    # Strip any disallowed scoring/consistency keys even if a model emitted them.
    parsed.pop("optionScores", None)
    parsed.pop("consistency", None)

    draft: dict[str, Any] = {
        "approved": False,
        "promptVersion": PROMPT_VERSION,
        "candidateId": candidate_id,
        "dilemmaId": dilemma_id,
        "stanceStatus": parsed.get("stanceStatus", "pending_program"),
        "suggestedPrimaryOptionId": parsed.get("suggestedPrimaryOptionId"),
        "promises": parsed.get("promises", []),
        "practices": parsed.get("practices", []),
        "absenceNote": parsed.get("absenceNote"),
        "sourceChunkIds": [c.chunk_id for c in chunks],
    }

    chunks_by_id = {c.chunk_id: c for c in chunks}
    verification = verify_draft(draft, chunks_by_id, votes_by_ref=votes_by_ref)
    # Always force human sign-off before export.py can compile this draft.
    verification.verified_draft["approved"] = False
    return verification.verified_draft


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint for offline draft extraction."""
    parser = argparse.ArgumentParser(description="Extract candidate position draft for human review.")
    parser.add_argument("--input", required=True, help="Path to source .md/.txt/.html/.pdf file.")
    parser.add_argument("--dilemma", required=True, help="Target dilemma ID (e.g., d1).")
    parser.add_argument(
        "--dilemmas-file",
        default=None,
        help="Path to canonical dilemmas JSON (defaults to editorial/registry/dilemmas.json).",
    )
    parser.add_argument("--candidate-id", required=True, help="Target candidate ID.")
    parser.add_argument(
        "--model",
        default=DEFAULT_GEMINI_MODEL,
        help=f"Gemini model ID (default: {DEFAULT_GEMINI_MODEL}; supports gemini-3.8-flash).",
    )
    parser.add_argument("--out", required=True, help="Output JSON draft path.")
    mode_group = parser.add_mutually_exclusive_group()
    mode_group.add_argument("--mock", action="store_true", help="Run deterministic offline mock.")
    mode_group.add_argument("--live", action="store_true", help="Call Gemini API via google-genai.")
    args = parser.parse_args(argv)

    chunks = ingest_file(args.input, candidate_id=args.candidate_id)

    dilemma: dict[str, Any] | None = None
    if args.live or args.dilemmas_file is not None:
        registry = load_dilemmas_registry(args.dilemmas_file)
        if args.dilemma not in registry:
            raise ValueError(f"Unknown dilemma '{args.dilemma}' in dilemmas registry.")
        dilemma = registry[args.dilemma]
    else:
        try:
            registry = load_dilemmas_registry()
            dilemma = registry.get(args.dilemma)
        except FileNotFoundError:
            dilemma = None

    if args.live:
        assert dilemma is not None
        options = [
            {"id": opt["id"], "label": opt["label"]}
            for opt in dilemma.get("options", [])
        ]
        draft = extract_with_gemini(
            candidate_id=args.candidate_id,
            dilemma_id=args.dilemma,
            dilemma_title=dilemma["title"],
            options=options,
            chunks=chunks,
            dilemma_context=dilemma.get("context", ""),
            axis_id=dilemma.get("axisId", ""),
            model=args.model,
        )
    else:
        draft = extract_mock(
            candidate_id=args.candidate_id,
            dilemma_id=args.dilemma,
            chunks=chunks,
            dilemma=dilemma,
        )

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(draft, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Draft written to {out_path} (approved=false; human review required).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
