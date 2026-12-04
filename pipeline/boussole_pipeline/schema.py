"""Domain schema and pure-stdlib validator mirroring `web/src/types/election.ts`."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

REQUIRED_AXES: tuple[str, ...] = (
    "services",
    "ecologie",
    "fiscalite",
    "economie",
    "europe",
    "institutions",
)

VALID_CONSISTENCY: tuple[str, ...] = (
    "aligned",
    "nuanced",
    "contradiction",
    "unaddressed",
)

VALID_SOURCE_TYPES: tuple[str, ...] = ("program", "vote", "interview", "bill")


@dataclass(frozen=True)
class SourceChunk:
    """Traceable text fragment produced during source ingestion."""

    chunk_id: str
    source_title: str
    source_type: str
    source_date: str
    text: str


def _is_score(value: Any) -> bool:
    """Return True if value is a finite number between 0 and 100 inclusive."""
    return isinstance(value, (int, float)) and not isinstance(value, bool) and 0 <= value <= 100


def _validate_claim(claim: Any, context: str, errors: list[str]) -> None:
    """Validate a SourcedClaim dictionary structure."""
    if not isinstance(claim, dict):
        errors.append(f"{context}: claim must be an object.")
        return
    for field in ("summary", "quote", "sourceTitle", "sourceDate"):
        if not isinstance(claim.get(field), str) or not claim[field].strip():
            errors.append(f"{context}: missing or empty '{field}'.")
    if claim.get("sourceType") not in VALID_SOURCE_TYPES:
        errors.append(f"{context}: invalid sourceType '{claim.get('sourceType')}'.")


def validate_dataset_dict(data: Any) -> list[str]:
    """Validate an ElectionDataset JSON object and return a list of human-readable errors.

    An empty list indicates full compatibility with the frontend TypeScript schema.
    """
    errors: list[str] = []
    if not isinstance(data, dict):
        return ["Root payload must be a JSON object."]

    axes = data.get("axes")
    if not isinstance(axes, list) or len(axes) != len(REQUIRED_AXES):
        errors.append("Dataset must define exactly 6 axes.")
        axis_ids: set[str] = set()
    else:
        axis_ids = {a.get("id") for a in axes if isinstance(a, dict)}
        for req in REQUIRED_AXES:
            if req not in axis_ids:
                errors.append(f"Missing required axis '{req}'.")

    dilemmas = data.get("dilemmas")
    dilemma_options: dict[str, set[str]] = {}
    if not isinstance(dilemmas, list) or not dilemmas:
        errors.append("Dataset must contain at least one dilemma.")
    else:
        for dilemma in dilemmas:
            if not isinstance(dilemma, dict):
                errors.append("Each dilemma must be an object.")
                continue
            d_id = dilemma.get("id")
            if not isinstance(d_id, str) or not d_id:
                errors.append("Dilemma missing string id.")
                continue
            if d_id in dilemma_options:
                errors.append(f"Duplicate dilemma id '{d_id}'.")
            if dilemma.get("axisId") not in axis_ids:
                errors.append(f"Dilemma '{d_id}' references unknown axisId '{dilemma.get('axisId')}'.")

            options = dilemma.get("options")
            if not isinstance(options, list) or len(options) < 3:
                errors.append(f"Dilemma '{d_id}' must define at least 3 options.")
                continue
            opt_ids: set[str] = set()
            for opt in options:
                if not isinstance(opt, dict) or not isinstance(opt.get("id"), str):
                    errors.append(f"Dilemma '{d_id}' contains an option without string id.")
                    continue
                o_id = opt["id"]
                if o_id in opt_ids:
                    errors.append(f"Duplicate option id '{o_id}' in dilemma '{d_id}'.")
                weights = opt.get("axisWeights", {})
                if not isinstance(weights, dict):
                    errors.append(f"Option '{d_id}/{o_id}' missing axisWeights object.")
                else:
                    for req in REQUIRED_AXES:
                        if not _is_score(weights.get(req)):
                            errors.append(f"Option '{d_id}/{o_id}' has invalid axisWeight for '{req}'.")
                opt_ids.add(o_id)
            dilemma_options[d_id] = opt_ids

    candidates = data.get("candidates")
    if not isinstance(candidates, list) or not candidates:
        errors.append("Dataset must contain at least one candidate.")
        return errors

    for cand in candidates:
        if not isinstance(cand, dict) or not isinstance(cand.get("id"), str):
            errors.append("Each candidate must be an object with string id.")
            continue
        c_id = cand["id"]
        c_axes = cand.get("axes", {})
        if not isinstance(c_axes, dict):
            errors.append(f"Candidate '{c_id}' missing axes object.")
        else:
            for req in REQUIRED_AXES:
                if not _is_score(c_axes.get(req)):
                    errors.append(f"Candidate '{c_id}' has invalid axis score for '{req}'.")

        positions = cand.get("positions")
        if not isinstance(positions, dict):
            errors.append(f"Candidate '{c_id}' missing positions map.")
            continue

        for d_id, valid_opts in dilemma_options.items():
            pos = positions.get(d_id)
            if not isinstance(pos, dict):
                errors.append(f"Candidate '{c_id}' missing position for dilemma '{d_id}'.")
                continue
            consistency = pos.get("consistency")
            if consistency not in VALID_CONSISTENCY:
                errors.append(f"Candidate '{c_id}/{d_id}' has invalid consistency '{consistency}'.")
            primary_opt = pos.get("primaryOptionId")
            if consistency == "unaddressed":
                if primary_opt is not None:
                    errors.append(
                        f"Candidate '{c_id}/{d_id}' is unaddressed so primaryOptionId must be null."
                    )
                opt_scores = pos.get("optionScores")
                if isinstance(opt_scores, dict) and len(opt_scores) > 0:
                    errors.append(
                        f"Candidate '{c_id}/{d_id}' is unaddressed so optionScores must be empty."
                    )
            else:
                if not isinstance(primary_opt, str) or primary_opt not in valid_opts:
                    errors.append(
                        f"Candidate '{c_id}/{d_id}' references invalid primaryOptionId '{primary_opt}'."
                    )
                opt_scores = pos.get("optionScores", {})
                if not isinstance(opt_scores, dict):
                    errors.append(f"Candidate '{c_id}/{d_id}' missing optionScores.")
                else:
                    for opt_id in valid_opts:
                        if not _is_score(opt_scores.get(opt_id)):
                            errors.append(
                                f"Candidate '{c_id}/{d_id}' missing/invalid score for '{opt_id}'."
                            )

            _validate_claim(pos.get("promise"), f"{c_id}/{d_id}.promise", errors)
            _validate_claim(pos.get("practice"), f"{c_id}/{d_id}.practice", errors)

    return errors
