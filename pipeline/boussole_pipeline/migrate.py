"""One-time migration tool converting v1 `election-2027.json` into canonical `editorial/` workspace."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from .export import (
    compute_candidate_axes,
    compute_coverage_stats,
    compute_option_scores_for_position,
)

# Pilot block party definitions aligned with the 6 initial profiles in election-2027.json.
_PILOT_PARTY_META: dict[str, dict[str, str]] = {
    "gauche-rupture": {
        "id": "bloc-gauche-rupture",
        "name": "Bloc Gauche de Rupture (Pilote)",
        "acronym": "BGR",
        "colorHex": "#B91C1C",
    },
    "ecolo-social": {
        "id": "bloc-ecolo-social",
        "name": "Bloc Écologiste & Social-Démocrate (Pilote)",
        "acronym": "BES",
        "colorHex": "#15803D",
    },
    "central-ref": {
        "id": "bloc-central-ref",
        "name": "Bloc Central Réformateur (Pilote)",
        "acronym": "BCR",
        "colorHex": "#B45309",
    },
    "droite-rep": {
        "id": "bloc-droite-rep",
        "name": "Bloc Droite Républicaine (Pilote)",
        "acronym": "BDR",
        "colorHex": "#1D4ED8",
    },
    "souverainiste-nat": {
        "id": "bloc-souverainiste-nat",
        "name": "Bloc National & Souverainiste (Pilote)",
        "acronym": "BNS",
        "colorHex": "#1E293B",
    },
    "territoires-indep": {
        "id": "bloc-territoires-indep",
        "name": "Bloc Territoires & Indépendants (Pilote)",
        "acronym": "BTI",
        "colorHex": "#0F766E",
    },
}


def _clean_v1_claim(raw_claim: Any) -> dict[str, Any]:
    """Normalize a v1 SourcedClaim dict into v2 SourcedClaim format."""
    if not isinstance(raw_claim, dict):
        return {}
    cleaned: dict[str, Any] = {
        "summary": str(raw_claim.get("summary") or "").strip(),
        "quote": str(raw_claim.get("quote") or "").strip(),
        "sourceTitle": str(raw_claim.get("sourceTitle") or "").strip(),
        "sourceType": str(raw_claim.get("sourceType") or "program"),
        "sourceDate": str(raw_claim.get("sourceDate") or "").strip(),
    }
    src_url = raw_claim.get("sourceUrl")
    if isinstance(src_url, str) and src_url.strip().startswith("https://"):
        cleaned["sourceUrl"] = src_url.strip()
    return cleaned


def migrate_v1_to_editorial(
    v1_dataset_path: str | Path,
    editorial_dir: str | Path,
    *,
    period_analyzed: str = "2022–2027",
) -> dict[str, int]:
    """Migrate a v1 `election-2027.json` dataset into canonical `editorial/` files.

    Returns counts of migrated axes, dilemmas, parties, candidates, and approved positions.
    """
    src = Path(v1_dataset_path)
    out = Path(editorial_dir)
    data = json.loads(src.read_text(encoding="utf-8"))

    registry_dir = out / "registry"
    approved_dir = out / "approved"
    programs_dir = out / "programs"
    registry_dir.mkdir(parents=True, exist_ok=True)
    approved_dir.mkdir(parents=True, exist_ok=True)
    programs_dir.mkdir(parents=True, exist_ok=True)

    axes = data.get("axes", [])
    dilemmas = data.get("dilemmas", [])
    dilemmas_by_id = {d["id"]: d for d in dilemmas if isinstance(d, dict) and "id" in d}
    generated_at = str(data.get("generatedAt") or "2026-12-06")

    (registry_dir / "axes.json").write_text(
        json.dumps(axes, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (registry_dir / "dilemmas.json").write_text(
        json.dumps(dilemmas, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (registry_dir / "metadata.json").write_text(
        json.dumps(
            {
                "datasetVersion": "2027.0-pilot.1",
                "periodAnalyzed": period_analyzed,
                "disclaimer": data.get("disclaimer", ""),
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    parties: list[dict[str, Any]] = []
    candidates_v2: list[dict[str, Any]] = []
    approved_count = 0

    for cand in data.get("candidates", []):
        c_id = cand["id"]
        party_info = _PILOT_PARTY_META.get(
            c_id,
            {
                "id": f"party-{c_id}",
                "name": cand.get("name", c_id),
                "acronym": str(cand.get("shortName", c_id))[:6].upper(),
                "colorHex": "#475569",
            },
        )
        parties.append(dict(party_info))

        cand_approved_dir = approved_dir / c_id
        cand_approved_dir.mkdir(parents=True, exist_ok=True)

        v2_positions: dict[str, dict[str, Any]] = {}
        raw_positions = cand.get("positions", {})
        for d_id, dilemma in dilemmas_by_id.items():
            old_pos = raw_positions.get(d_id, {})
            old_consistency = old_pos.get("consistency", "unaddressed")
            primary_opt = old_pos.get("primaryOptionId")

            if old_consistency == "unaddressed" or primary_opt is None:
                stance_status = "pending_program"
                consistency = "no_parliamentary_record"
                promises: list[dict[str, Any]] = []
                practices: list[dict[str, Any]] = []
                option_scores: dict[str, int] = {}
                old_promise_summary = str(old_pos.get("promise", {}).get("summary") or "").strip()
                absence_note = (
                    old_promise_summary
                    or "Position programmatique en attente et absence de vote parlementaire discriminant."
                )
            else:
                stance_status = "positioned"
                consistency = "gap_detected" if old_consistency == "contradiction" else old_consistency
                promises = [_clean_v1_claim(old_pos.get("promise"))] if old_pos.get("promise") else []
                practices = [_clean_v1_claim(old_pos.get("practice"))] if old_pos.get("practice") else []
                option_scores = compute_option_scores_for_position(dilemma, primary_opt)
                absence_note = None

            pos_v2: dict[str, Any] = {
                "approved": True,
                "dilemmaId": d_id,
                "stanceStatus": stance_status,
                "primaryOptionId": primary_opt if stance_status == "positioned" else None,
                "optionScores": option_scores,
                "promises": promises,
                "practices": practices,
                "consistency": consistency,
                "confidence": "medium",
                "lastVerifiedAt": generated_at,
            }
            if absence_note:
                pos_v2["absenceNote"] = absence_note

            v2_positions[d_id] = pos_v2
            (cand_approved_dir / f"{d_id}.json").write_text(
                json.dumps(pos_v2, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
            approved_count += 1

        recalculated_axes = compute_candidate_axes(dilemmas, v2_positions)
        coverage_stats = compute_coverage_stats(dilemmas, v2_positions)

        candidates_v2.append(
            {
                "id": c_id,
                "slug": c_id,
                "name": cand["name"],
                "shortName": cand["shortName"],
                "partyId": party_info["id"],
                "candidacyStatus": "pilot_sample",
                "statusLabel": cand.get("statusLabel", "Profil pilote pré-campagne"),
                "tagline": cand.get("tagline", ""),
                "axes": recalculated_axes,
                "coverageStats": coverage_stats,
                "lastVerifiedAt": generated_at,
            }
        )

        prog_file = programs_dir / f"{c_id}.json"
        if not prog_file.exists():
            prog_file.write_text(
                json.dumps(
                    {"schemaVersion": "2", "candidateId": c_id, "measures": []},
                    ensure_ascii=False,
                    indent=2,
                )
                + "\n",
                encoding="utf-8",
            )

    (registry_dir / "parties.json").write_text(
        json.dumps(parties, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (registry_dir / "candidates.json").write_text(
        json.dumps(candidates_v2, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    return {
        "axes": len(axes),
        "dilemmas": len(dilemmas),
        "parties": len(parties),
        "candidates": len(candidates_v2),
        "approvedPositions": approved_count,
    }


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint for v1 -> canonical `editorial/` migration."""
    parser = argparse.ArgumentParser(description="Migrate v1 election-2027.json to canonical editorial/.")
    parser.add_argument(
        "--in",
        dest="input_path",
        default="../web/src/data/election-2027.json",
        help="Path to v1 election JSON dataset.",
    )
    parser.add_argument(
        "--editorial-dir",
        default="../editorial",
        help="Destination canonical editorial workspace directory.",
    )
    args = parser.parse_args(argv)

    counts = migrate_v1_to_editorial(args.input_path, args.editorial_dir)
    print(f"Migrated v1 dataset into {args.editorial_dir}: {counts}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
