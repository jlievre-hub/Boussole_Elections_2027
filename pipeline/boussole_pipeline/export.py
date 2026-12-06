"""Compiles canonical `editorial/` files into the validated v2 3-tier split dataset."""

from __future__ import annotations

import argparse
import copy
from datetime import date, datetime, timezone
import json
from pathlib import Path
import sys
import tempfile
from typing import Any

from .schema import (
    ACTIVE_STANCE_STATUSES,
    compute_candidate_axes,
    compute_coverage_stats,
    compute_option_scores_for_position,
    validate_dataset_dict,
    validate_split_directory,
)

_POSITION_EXPORT_KEYS: tuple[str, ...] = (
    "dilemmaId",
    "stanceStatus",
    "primaryOptionId",
    "optionScores",
    "promises",
    "practices",
    "absenceNote",
    "consistency",
    "confidence",
    "lastVerifiedAt",
    "timeline",
)

# Internal pipeline provenance keys stripped before writing public frontend JSON.
_INTERNAL_CLAIM_FIELDS: tuple[str, ...] = (
    "chunkId",
    "chunk_id",
    "charStart",
    "charEnd",
    "autoVerificationStatus",
)


def _strip_public_claims(raw_claims: Any) -> list[dict[str, Any]]:
    """Return deep-copied SourcedClaims with internal verification fields removed."""
    if not isinstance(raw_claims, list):
        return []
    cleaned: list[dict[str, Any]] = []
    for item in raw_claims:
        if not isinstance(item, dict):
            continue
        claim_copy = copy.deepcopy(item)
        for internal_key in _INTERNAL_CLAIM_FIELDS:
            claim_copy.pop(internal_key, None)
        cleaned.append(claim_copy)
    return cleaned


def _strip_export_position(
    raw_pos: dict[str, Any],
    dilemma: dict[str, Any],
    fallback_date: str,
) -> dict[str, Any]:
    """Normalize and recalculate optionScores for a single approved CandidatePosition."""
    d_id = dilemma["id"]
    stance = raw_pos.get("stanceStatus", "pending_program")
    primary_opt = raw_pos.get("primaryOptionId")

    if stance in ACTIVE_STANCE_STATUSES and primary_opt:
        option_scores = compute_option_scores_for_position(dilemma, primary_opt)
    else:
        primary_opt = None
        option_scores = {}

    clean: dict[str, Any] = {
        "dilemmaId": d_id,
        "stanceStatus": stance,
        "primaryOptionId": primary_opt,
        "optionScores": option_scores,
        "promises": _strip_public_claims(raw_pos.get("promises")),
        "practices": _strip_public_claims(raw_pos.get("practices")),
        "consistency": raw_pos.get("consistency", "no_parliamentary_record"),
        "confidence": raw_pos.get("confidence", "medium"),
        "lastVerifiedAt": raw_pos.get("lastVerifiedAt") or fallback_date,
    }
    if raw_pos.get("absenceNote"):
        clean["absenceNote"] = raw_pos["absenceNote"]
    if raw_pos.get("timeline"):
        clean["timeline"] = copy.deepcopy(raw_pos["timeline"])

    # Drop any internal editorial fields such as `approved` or `promptVersion`.
    return {k: v for k, v in clean.items() if k in _POSITION_EXPORT_KEYS}


def _resolve_generated_at(generated_at: str | None) -> str:
    """Validate an explicit YYYY-MM-DD date or return the current UTC ISO date."""
    if generated_at is None:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")
    try:
        date.fromisoformat(generated_at)
    except ValueError as exc:
        raise ValueError(
            f"Invalid --date '{generated_at}'; expected ISO YYYY-MM-DD."
        ) from exc
    return generated_at


def compile_split_dataset(
    editorial_dir: str | Path,
    out_dir: str | Path,
    *,
    dataset_version: str | None = None,
    include_real_candidates: bool = False,
    generated_at: str | None = None,
) -> dict[str, Any]:
    """Compile `editorial/` registry, approved positions, and programs into `split/`.

    Recalculates `optionScores`, `candidate.axes`, `coverageStats`, and UTC
    `generatedAt`, then validates the entire split directory before returning.
    """
    ed_root = Path(editorial_dir)
    reg_dir = ed_root / "registry"
    approved_root = ed_root / "approved"
    programs_root = ed_root / "programs"
    target = Path(out_dir)

    axes = json.loads((reg_dir / "axes.json").read_text(encoding="utf-8"))
    dilemmas = json.loads((reg_dir / "dilemmas.json").read_text(encoding="utf-8"))
    parties = json.loads((reg_dir / "parties.json").read_text(encoding="utf-8"))
    candidates = json.loads((reg_dir / "candidates.json").read_text(encoding="utf-8"))

    meta_path = reg_dir / "metadata.json"
    metadata = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}

    if include_real_candidates:
        real_parties_path = reg_dir / "parties_2027_real.json"
        real_cands_path = reg_dir / "candidates_2027_real.json"
        if real_parties_path.exists():
            seen_p = {p["id"] for p in parties}
            for rp in json.loads(real_parties_path.read_text(encoding="utf-8")):
                if rp["id"] not in seen_p:
                    parties.append(rp)
                    seen_p.add(rp["id"])
        if real_cands_path.exists():
            seen_c = {c["id"] for c in candidates}
            for rc in json.loads(real_cands_path.read_text(encoding="utf-8")):
                if rc["id"] not in seen_c:
                    candidates.append(rc)
                    seen_c.add(rc["id"])

    resolved_generated_at = _resolve_generated_at(generated_at)
    resolved_version = dataset_version or metadata.get("datasetVersion") or "2027.0-pilot.1"
    period_analyzed = metadata.get("periodAnalyzed") or "2022–2027"
    disclaimer = metadata.get("disclaimer") or (
        "Données sourcées et vérifiées pour la Boussole Présidentielle 2027."
    )

    matrix_entries: dict[str, dict[str, Any]] = {}
    compiled_candidates: list[dict[str, Any]] = []
    candidate_ids: list[str] = []

    target.mkdir(parents=True, exist_ok=True)
    cands_out_root = target / "candidates"
    cands_out_root.mkdir(parents=True, exist_ok=True)

    for raw_cand in candidates:
        cand = copy.deepcopy(raw_cand)
        c_id = cand["id"]
        candidate_ids.append(c_id)
        cand_approved_dir = approved_root / c_id
        cand_positions: dict[str, dict[str, Any]] = {}
        matrix_entries[c_id] = {}

        for dilemma in dilemmas:
            d_id = dilemma["id"]
            pos_file = cand_approved_dir / f"{d_id}.json"
            raw_pos: dict[str, Any] | None = None
            if pos_file.exists():
                loaded = json.loads(pos_file.read_text(encoding="utf-8"))
                # Never publish drafts explicitly flagged `approved: false`.
                if loaded.get("approved", True) is not False:
                    raw_pos = loaded

            if raw_pos is None:
                pos_obj: dict[str, Any] = {
                    "dilemmaId": d_id,
                    "stanceStatus": "pending_program",
                    "primaryOptionId": None,
                    "optionScores": {},
                    "promises": [],
                    "practices": [],
                    "absenceNote": "En attente de publication du programme officiel 2027.",
                    "consistency": "no_parliamentary_record",
                    "confidence": "low",
                    "lastVerifiedAt": cand.get("lastVerifiedAt") or resolved_generated_at,
                }
            else:
                pos_obj = _strip_export_position(
                    raw_pos,
                    dilemma,
                    fallback_date=cand.get("lastVerifiedAt") or resolved_generated_at,
                )

            cand_positions[d_id] = pos_obj
            matrix_entries[c_id][d_id] = {
                "stanceStatus": pos_obj["stanceStatus"],
                "primaryOptionId": pos_obj["primaryOptionId"],
                "optionScores": pos_obj["optionScores"],
                "consistency": pos_obj["consistency"],
                "confidence": pos_obj["confidence"],
            }

        cand["axes"] = compute_candidate_axes(dilemmas, cand_positions)
        cand["coverageStats"] = compute_coverage_stats(dilemmas, cand_positions)
        compiled_candidates.append(cand)

        cand_out_dir = cands_out_root / c_id
        cand_out_dir.mkdir(parents=True, exist_ok=True)
        (cand_out_dir / "positions.json").write_text(
            json.dumps(
                {
                    "schemaVersion": "2",
                    "candidateId": c_id,
                    "positions": cand_positions,
                },
                ensure_ascii=False,
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )

        prog_src = programs_root / f"{c_id}.json"
        if prog_src.exists():
            prog_payload = json.loads(prog_src.read_text(encoding="utf-8"))
        else:
            prog_payload = {"schemaVersion": "2", "candidateId": c_id, "measures": []}
        (cand_out_dir / "program.json").write_text(
            json.dumps(prog_payload, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

    manifest = {
        "schemaVersion": "2",
        "datasetVersion": resolved_version,
        "generatedAt": resolved_generated_at,
        "periodAnalyzed": period_analyzed,
        "candidateIds": candidate_ids,
    }
    core = {
        "schemaVersion": "2",
        "version": resolved_version,
        "generatedAt": resolved_generated_at,
        "periodAnalyzed": period_analyzed,
        "disclaimer": disclaimer,
        "axes": axes,
        "dilemmas": dilemmas,
        "parties": parties,
        "candidates": compiled_candidates,
    }
    scoring_matrix = {
        "schemaVersion": "2",
        "version": resolved_version,
        "entries": matrix_entries,
    }

    (target / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (target / "core.json").write_text(
        json.dumps(core, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (target / "scoring-matrix.json").write_text(
        json.dumps(scoring_matrix, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    errors = validate_split_directory(target)
    if errors:
        formatted = "\n  - ".join(errors)
        raise ValueError(
            f"Compiled split dataset failed validation ({len(errors)} error(s)):\n  - {formatted}"
        )

    return manifest


def check_split_drift(
    editorial_dir: str | Path,
    existing_dir: str | Path,
    *,
    dataset_version: str | None = None,
    include_real_candidates: bool = False,
    generated_at: str | None = None,
) -> list[str]:
    """Compile into an isolated temp dir and report any file/JSON drift vs `existing_dir`."""
    existing = Path(existing_dir)
    if not existing.is_dir():
        return [f"Target split directory does not exist: {existing}"]

    diffs: list[str] = []
    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_path = Path(tmp_dir)
        compile_split_dataset(
            editorial_dir,
            tmp_path,
            dataset_version=dataset_version,
            include_real_candidates=include_real_candidates,
            generated_at=generated_at,
        )
        expected_files = {
            p.relative_to(tmp_path).as_posix(): p
            for p in sorted(tmp_path.rglob("*.json"))
        }
        actual_files = {
            p.relative_to(existing).as_posix(): p
            for p in sorted(existing.rglob("*.json"))
        }

        for rel in sorted(set(expected_files) - set(actual_files)):
            diffs.append(f"Missing in {existing}: {rel}")
        for rel in sorted(set(actual_files) - set(expected_files)):
            diffs.append(f"Unexpected extra file in {existing}: {rel}")
        for rel in sorted(set(expected_files) & set(actual_files)):
            exp_obj = json.loads(expected_files[rel].read_text(encoding="utf-8"))
            act_obj = json.loads(actual_files[rel].read_text(encoding="utf-8"))
            if exp_obj != act_obj:
                diffs.append(f"Content drift detected in {rel}")
    return diffs


def merge_approved_drafts(
    base_dataset: dict[str, Any],
    draft_paths: list[Path],
) -> dict[str, Any]:
    """Merge only drafts marked `approved: true` into a copy of a v1 `base_dataset`.

    Kept for backwards compatibility with legacy v1 workflows and unit tests.
    """
    updated = copy.deepcopy(base_dataset)
    candidates_by_id = {
        c["id"]: c for c in updated.get("candidates", []) if isinstance(c, dict)
    }

    for path in draft_paths:
        draft = json.loads(path.read_text(encoding="utf-8"))
        if not draft.get("approved", False):
            continue
        c_id = draft.get("candidateId")
        d_id = draft.get("dilemmaId")
        position = draft.get("position")
        if c_id in candidates_by_id and isinstance(d_id, str) and isinstance(position, dict):
            candidates_by_id[c_id].setdefault("positions", {})[d_id] = position

    return updated


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint compiling `editorial/` into `split/` (or legacy `--base` merge)."""
    parser = argparse.ArgumentParser(
        description="Compile canonical editorial/ workspace into validated v2 split/ JSON files."
    )
    parser.add_argument(
        "--editorial-dir",
        default="../editorial",
        help="Path to canonical editorial/ workspace (default: ../editorial).",
    )
    parser.add_argument(
        "--out",
        default="../web/src/data/split",
        help="Destination split/ directory (default: ../web/src/data/split).",
    )
    parser.add_argument("--version", default=None, help="Override datasetVersion in manifest/core.")
    parser.add_argument(
        "--date",
        default=None,
        help="Explicit ISO YYYY-MM-DD generatedAt date for reproducible builds.",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Compile in a temp directory and fail if --out differs, without modifying disk.",
    )
    parser.add_argument(
        "--include-real",
        action="store_true",
        help="Include parties_2027_real.json and candidates_2027_real.json in compiled output.",
    )
    # Legacy v1 options preserved for backwards-compatible invocations.
    parser.add_argument("--base", default=None, help="Legacy v1 base election JSON dataset.")
    parser.add_argument("--drafts-dir", default=None, help="Legacy directory containing *.json drafts.")
    args = parser.parse_args(argv)

    if args.base and args.drafts_dir:
        base = json.loads(Path(args.base).read_text(encoding="utf-8"))
        drafts = sorted(Path(args.drafts_dir).glob("*.json"))
        merged = merge_approved_drafts(base, drafts)
        errors = validate_dataset_dict(merged)
        if errors:
            formatted = "\n  - ".join(errors)
            raise ValueError(
                f"Merged dataset failed validation ({len(errors)} error(s)):\n  - {formatted}"
            )
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(merged, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Exported validated legacy dataset to {out_path}.")
        return 0

    if args.check:
        diffs = check_split_drift(
            args.editorial_dir,
            args.out,
            dataset_version=args.version,
            include_real_candidates=args.include_real,
            generated_at=args.date,
        )
        if diffs:
            print(
                f"Split drift detected ({len(diffs)} difference(s)):",
                file=sys.stderr,
            )
            for diff in diffs:
                print(f"  - {diff}", file=sys.stderr)
            return 1
        print(f"Check OK: {args.out} matches compiled editorial/ output.")
        return 0

    manifest = compile_split_dataset(
        args.editorial_dir,
        args.out,
        dataset_version=args.version,
        include_real_candidates=args.include_real,
        generated_at=args.date,
    )
    print(
        f"Exported validated v2 split dataset ({manifest['datasetVersion']}, "
        f"{len(manifest['candidateIds'])} candidates) to {args.out}."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
