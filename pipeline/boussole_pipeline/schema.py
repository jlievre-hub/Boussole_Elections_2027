"""Domain schema v2 and pure-stdlib validators mirroring `web/src/types/election.ts`."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
import json
from pathlib import Path
import re
from typing import Any
from urllib.parse import urlparse

from .models import (
    CandidacyStatus,
    Chamber,
    ConfidenceLevel,
    ConsistencyStatus,
    MeasureStatus,
    REQUIRED_AXES,
    ShiftType,
    SourceType,
    StanceStatus,
    VoteAttribution,
    VoteValue,
)

VALID_STANCE_STATUSES: tuple[str, ...] = tuple(e.value for e in StanceStatus)
ACTIVE_STANCE_STATUSES: tuple[str, ...] = (
    StanceStatus.POSITIONED.value,
    StanceStatus.COMPROMISE.value,
)
INACTIVE_STANCE_STATUSES: tuple[str, ...] = (
    StanceStatus.DIVIDED.value,
    StanceStatus.SILENT.value,
    StanceStatus.PENDING_PROGRAM.value,
)
VALID_CONSISTENCY_V2: tuple[str, ...] = tuple(e.value for e in ConsistencyStatus)
VALID_CONSISTENCY_V1: tuple[str, ...] = (
    "aligned",
    "nuanced",
    "contradiction",
    "unaddressed",
)
# Keep VALID_CONSISTENCY as v1 alias for existing callers inspecting v1 datasets.
VALID_CONSISTENCY: tuple[str, ...] = VALID_CONSISTENCY_V1
VALID_SOURCE_TYPES: tuple[str, ...] = tuple(e.value for e in SourceType)
VALID_CANDIDACY_STATUSES: tuple[str, ...] = tuple(e.value for e in CandidacyStatus)
VALID_CHAMBERS: tuple[str, ...] = tuple(e.value for e in Chamber)
VALID_VOTE_VALUES: tuple[str, ...] = tuple(e.value for e in VoteValue)
VALID_VOTE_ATTRIBUTIONS: tuple[str, ...] = tuple(e.value for e in VoteAttribution)
VALID_SHIFT_TYPES: tuple[str, ...] = tuple(e.value for e in ShiftType)
VALID_CONFIDENCE_LEVELS: tuple[str, ...] = tuple(e.value for e in ConfidenceLevel)
VALID_MEASURE_STATUSES: tuple[str, ...] = tuple(e.value for e in MeasureStatus)
VALID_FRAMING_ANGLES: tuple[str, ...] = (
    "budget",
    "territoire",
    "quotidien",
    "fiscal",
    "reglementation",
    "long-terme",
)

_COLOR_VAR_RE = re.compile(r"^--[a-z0-9-]+$")
_HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


@dataclass(frozen=True)
class SourceChunk:
    """Traceable text fragment produced during source ingestion."""

    chunk_id: str
    source_title: str
    source_type: str
    source_date: str
    text: str
    source_url: str | None = None
    archive_url: str | None = None
    document_sha256: str = ""
    page_num: int | None = None
    char_start: int = 0
    char_end: int = 0
    candidate_id: str | None = None
    party_id: str | None = None
    scrutin_ref: str | None = None


def _is_score(value: Any) -> bool:
    """Return True if value is a finite number between 0 and 100 inclusive."""
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and 0 <= value <= 100
    )


def _is_non_empty_str(value: Any) -> bool:
    """Return True if value is a string containing non-whitespace characters."""
    return isinstance(value, str) and bool(value.strip())


def _is_valid_iso_date(value: Any) -> bool:
    """Return True when value is a valid calendar ISO date formatted as YYYY-MM-DD."""
    if not isinstance(value, str) or not _ISO_DATE_RE.match(value):
        return False
    try:
        date.fromisoformat(value)
    except ValueError:
        return False
    return True


def _is_valid_https_url(value: Any) -> bool:
    """Return True when value is a well-formed HTTPS URL with a real network host."""
    if not isinstance(value, str) or not value.startswith("https://"):
        return False
    if any(ch.isspace() for ch in value):
        return False
    parsed = urlparse(value)
    return parsed.scheme == "https" and bool(parsed.netloc) and "." in parsed.netloc


def _validate_optional_https(
    obj: dict[str, Any],
    field: str,
    context: str,
    errors: list[str],
    required: bool = False,
) -> None:
    """Validate an HTTPS URL field when present or mandatory."""
    val = obj.get(field)
    if val is None or val == "":
        if required:
            errors.append(f"{context}: missing mandatory https:// '{field}'.")
        return
    if not _is_valid_https_url(val):
        errors.append(f"{context}: '{field}' must be a valid https:// URL (got {val!r}).")


def _validate_vote_record(vote_rec: Any, context: str, errors: list[str]) -> None:
    """Validate a parliamentary VoteRecord object."""
    if not isinstance(vote_rec, dict):
        errors.append(f"{context}.voteRecord: must be an object.")
        return
    if vote_rec.get("chamber") not in VALID_CHAMBERS:
        errors.append(f"{context}.voteRecord: invalid chamber '{vote_rec.get('chamber')}'.")
    if not _is_non_empty_str(vote_rec.get("scrutinRef")):
        errors.append(f"{context}.voteRecord: missing or empty 'scrutinRef'.")
    if vote_rec.get("voteValue") not in VALID_VOTE_VALUES:
        errors.append(f"{context}.voteRecord: invalid voteValue '{vote_rec.get('voteValue')}'.")
    if vote_rec.get("attribution") not in VALID_VOTE_ATTRIBUTIONS:
        errors.append(
            f"{context}.voteRecord: invalid attribution '{vote_rec.get('attribution')}'."
        )


def _validate_claim(
    claim: Any,
    context: str,
    errors: list[str],
    require_source_url: bool = False,
) -> None:
    """Validate a SourcedClaim dictionary structure (v1 or v2)."""
    if not isinstance(claim, dict):
        errors.append(f"{context}: claim must be an object.")
        return
    for field in ("summary", "quote", "sourceTitle"):
        if not _is_non_empty_str(claim.get(field)):
            errors.append(f"{context}: missing or empty '{field}'.")
    if not _is_valid_iso_date(claim.get("sourceDate")):
        errors.append(
            f"{context}: 'sourceDate' must be a valid YYYY-MM-DD date (got {claim.get('sourceDate')!r})."
        )
    if claim.get("sourceType") not in VALID_SOURCE_TYPES:
        errors.append(f"{context}: invalid sourceType '{claim.get('sourceType')}'.")

    _validate_optional_https(claim, "sourceUrl", context, errors, required=require_source_url)
    _validate_optional_https(claim, "archiveUrl", context, errors, required=False)

    if "voteRecord" in claim and claim["voteRecord"] is not None:
        _validate_vote_record(claim["voteRecord"], context, errors)


def _validate_axes_and_dilemmas(
    axes: Any,
    dilemmas: Any,
    errors: list[str],
    strict_v2: bool,
) -> tuple[set[str], dict[str, set[str]]]:
    """Validate the 6 canonical axes and all dilemma definitions."""
    axis_ids: set[str] = set()
    if not isinstance(axes, list) or len(axes) != len(REQUIRED_AXES):
        errors.append("Dataset must define exactly 6 axes.")
    else:
        for idx, axis in enumerate(axes):
            if not isinstance(axis, dict):
                errors.append(f"axes[{idx}]: must be an object.")
                continue
            a_id = axis.get("id")
            if not _is_non_empty_str(a_id):
                errors.append(f"axes[{idx}]: missing string id.")
                continue
            if a_id in axis_ids:
                errors.append(f"Duplicate axis id '{a_id}'.")
            axis_ids.add(a_id)
            if strict_v2:
                for field in ("label", "shortLabel", "emoji", "description", "leftPole", "rightPole"):
                    if not _is_non_empty_str(axis.get(field)):
                        errors.append(f"Axis '{a_id}': missing or empty '{field}'.")
                color_var = axis.get("colorVar")
                if not isinstance(color_var, str) or not _COLOR_VAR_RE.match(color_var):
                    errors.append(
                        f"Axis '{a_id}': colorVar must match ^--[a-z0-9-]+$ (got {color_var!r})."
                    )
        for req in REQUIRED_AXES:
            if req not in axis_ids:
                errors.append(f"Missing required axis '{req}'.")

    dilemma_options: dict[str, set[str]] = {}
    if not isinstance(dilemmas, list) or not dilemmas:
        errors.append("Dataset must contain at least one dilemma.")
    else:
        for idx, dilemma in enumerate(dilemmas):
            if not isinstance(dilemma, dict):
                errors.append(f"dilemmas[{idx}]: must be an object.")
                continue
            d_id = dilemma.get("id")
            if not _is_non_empty_str(d_id):
                errors.append(f"dilemmas[{idx}]: missing string id.")
                continue
            if d_id in dilemma_options:
                errors.append(f"Duplicate dilemma id '{d_id}'.")
            if dilemma.get("axisId") not in axis_ids:
                errors.append(
                    f"Dilemma '{d_id}' references unknown axisId '{dilemma.get('axisId')}'."
                )
            sec_axis = dilemma.get("secondaryAxisId")
            if sec_axis is not None and sec_axis not in axis_ids:
                errors.append(
                    f"Dilemma '{d_id}' references unknown secondaryAxisId '{sec_axis}'."
                )
            if strict_v2:
                for field in ("themeLabel", "title", "context"):
                    if not _is_non_empty_str(dilemma.get(field)):
                        errors.append(f"Dilemma '{d_id}': missing or empty '{field}'.")
                if dilemma.get("framingAngle") not in VALID_FRAMING_ANGLES:
                    errors.append(
                        f"Dilemma '{d_id}': invalid framingAngle '{dilemma.get('framingAngle')}'."
                    )

            options = dilemma.get("options")
            if not isinstance(options, list) or len(options) < 3:
                errors.append(f"Dilemma '{d_id}' must define at least 3 options.")
                continue
            opt_ids: set[str] = set()
            for opt in options:
                if not isinstance(opt, dict) or not _is_non_empty_str(opt.get("id")):
                    errors.append(f"Dilemma '{d_id}' contains an option without string id.")
                    continue
                o_id = opt["id"]
                if o_id in opt_ids:
                    errors.append(f"Duplicate option id '{o_id}' in dilemma '{d_id}'.")
                if strict_v2 and not _is_non_empty_str(opt.get("label")):
                    errors.append(f"Option '{d_id}/{o_id}' missing non-empty label.")
                weights = opt.get("axisWeights")
                if not isinstance(weights, dict):
                    errors.append(f"Option '{d_id}/{o_id}' missing axisWeights object.")
                else:
                    for req in REQUIRED_AXES:
                        if not _is_score(weights.get(req)):
                            errors.append(
                                f"Option '{d_id}/{o_id}' has invalid axisWeight for '{req}'."
                            )
                opt_ids.add(o_id)
            dilemma_options[d_id] = opt_ids

    return axis_ids, dilemma_options


def validate_core_dict(data: Any) -> list[str]:
    """Validate a v2 CoreDataset payload and return all human-readable errors."""
    errors: list[str] = []
    if not isinstance(data, dict):
        return ["Core dataset root must be a JSON object."]

    if data.get("schemaVersion") != "2":
        errors.append(f"Core dataset schemaVersion must be '2' (got {data.get('schemaVersion')!r}).")
    for field in ("version", "periodAnalyzed", "disclaimer"):
        if not _is_non_empty_str(data.get(field)):
            errors.append(f"Core dataset missing or empty '{field}'.")
    if not _is_valid_iso_date(data.get("generatedAt")):
        errors.append(
            f"Core dataset 'generatedAt' must be YYYY-MM-DD (got {data.get('generatedAt')!r})."
        )

    _, dilemma_options = _validate_axes_and_dilemmas(
        data.get("axes"), data.get("dilemmas"), errors, strict_v2=True
    )

    parties = data.get("parties")
    party_ids: set[str] = set()
    if not isinstance(parties, list) or not parties:
        errors.append("Core dataset must contain at least one political party.")
    else:
        for idx, party in enumerate(parties):
            if not isinstance(party, dict) or not _is_non_empty_str(party.get("id")):
                errors.append(f"parties[{idx}]: must be an object with non-empty string id.")
                continue
            p_id = party["id"]
            if p_id in party_ids:
                errors.append(f"Duplicate party id '{p_id}'.")
            party_ids.add(p_id)
            for field in ("name", "acronym"):
                if not _is_non_empty_str(party.get(field)):
                    errors.append(f"Party '{p_id}': missing or empty '{field}'.")
            color_hex = party.get("colorHex")
            if not isinstance(color_hex, str) or not _HEX_COLOR_RE.match(color_hex):
                errors.append(f"Party '{p_id}': invalid colorHex '{color_hex}'.")
            _validate_optional_https(party, "officialUrl", f"Party '{p_id}'", errors, required=False)

    candidates = data.get("candidates")
    candidate_ids: set[str] = set()
    candidate_slugs: set[str] = set()
    if not isinstance(candidates, list) or not candidates:
        errors.append("Core dataset must contain at least one candidate.")
        return errors

    for idx, cand in enumerate(candidates):
        if not isinstance(cand, dict) or not _is_non_empty_str(cand.get("id")):
            errors.append(f"candidates[{idx}]: must be an object with non-empty string id.")
            continue
        c_id = cand["id"]
        if c_id in candidate_ids:
            errors.append(f"Duplicate candidate id '{c_id}'.")
        candidate_ids.add(c_id)

        slug = cand.get("slug")
        if not _is_non_empty_str(slug):
            errors.append(f"Candidate '{c_id}': missing or empty 'slug'.")
        elif slug in candidate_slugs:
            errors.append(f"Duplicate candidate slug '{slug}'.")
        else:
            candidate_slugs.add(slug)

        for field in ("name", "shortName", "statusLabel", "tagline"):
            if not _is_non_empty_str(cand.get(field)):
                errors.append(f"Candidate '{c_id}': missing or empty '{field}'.")

        party_id = cand.get("partyId")
        if not _is_non_empty_str(party_id) or (party_ids and party_id not in party_ids):
            errors.append(f"Candidate '{c_id}': unknown partyId '{party_id}'.")

        supporting = cand.get("supportingPartyIds")
        if supporting is not None:
            if not isinstance(supporting, list):
                errors.append(f"Candidate '{c_id}': supportingPartyIds must be a list.")
            else:
                for sp in supporting:
                    if not _is_non_empty_str(sp) or (party_ids and sp not in party_ids):
                        errors.append(f"Candidate '{c_id}': unknown supportingPartyId '{sp}'.")

        c_status = cand.get("candidacyStatus")
        if c_status not in VALID_CANDIDACY_STATUSES:
            errors.append(f"Candidate '{c_id}': invalid candidacyStatus '{c_status}'.")

        if not _is_valid_iso_date(cand.get("lastVerifiedAt")):
            errors.append(
                f"Candidate '{c_id}': 'lastVerifiedAt' must be YYYY-MM-DD (got {cand.get('lastVerifiedAt')!r})."
            )
        if cand.get("endorsementsUpdatedAt") is not None and not _is_valid_iso_date(
            cand.get("endorsementsUpdatedAt")
        ):
            errors.append(f"Candidate '{c_id}': invalid endorsementsUpdatedAt date.")
        _validate_optional_https(
            cand, "officialProgramUrl", f"Candidate '{c_id}'", errors, required=False
        )

        c_axes = cand.get("axes")
        if not isinstance(c_axes, dict):
            errors.append(f"Candidate '{c_id}': missing axes object.")
        else:
            for req in REQUIRED_AXES:
                val = c_axes.get(req)
                if val is not None and not _is_score(val):
                    errors.append(
                        f"Candidate '{c_id}': axis '{req}' must be null or in [0, 100] (got {val!r})."
                    )

        stats = cand.get("coverageStats")
        if not isinstance(stats, dict):
            errors.append(f"Candidate '{c_id}': missing coverageStats object.")
        else:
            for stat_key in (
                "positionedCount",
                "totalDilemmas",
                "withParliamentaryRecord",
                "gapDetectedCount",
            ):
                s_val = stats.get(stat_key)
                if not isinstance(s_val, int) or isinstance(s_val, bool) or s_val < 0:
                    errors.append(
                        f"Candidate '{c_id}': coverageStats.{stat_key} must be a non-negative integer."
                    )
            if (
                dilemma_options
                and isinstance(stats.get("totalDilemmas"), int)
                and stats["totalDilemmas"] != len(dilemma_options)
            ):
                errors.append(
                    f"Candidate '{c_id}': coverageStats.totalDilemmas ({stats['totalDilemmas']}) "
                    f"does not match dilemmas count ({len(dilemma_options)})."
                )

        replies = cand.get("rightOfReply")
        if replies is not None:
            if not isinstance(replies, list):
                errors.append(f"Candidate '{c_id}': rightOfReply must be a list.")
            else:
                for r_idx, rep in enumerate(replies):
                    r_ctx = f"Candidate '{c_id}'.rightOfReply[{r_idx}]"
                    if not isinstance(rep, dict):
                        errors.append(f"{r_ctx}: must be an object.")
                        continue
                    if not _is_valid_iso_date(rep.get("date")):
                        errors.append(f"{r_ctx}: invalid ISO date '{rep.get('date')}'.")
                    for r_field in ("author", "text"):
                        if not _is_non_empty_str(rep.get(r_field)):
                            errors.append(f"{r_ctx}: missing or empty '{r_field}'.")
                    _validate_optional_https(rep, "sourceUrl", r_ctx, errors, required=False)

    return errors


def _js_round(value: float) -> int:
    """Round non-negative numbers half-up to match JavaScript `Math.round()`."""
    return int(value + 0.5)


def compute_option_scores_for_position(
    dilemma: dict[str, Any],
    primary_option_id: str,
) -> dict[str, int]:
    """Compute unbiased optionScores via max-distance normalization on `dilemma.axisId`.

    Formula: `round(100 * (1 - |w_u - w_c| / max_v |w_v - w_c|))` (exact match=100, min=0).
    """
    axis_id = dilemma["axisId"]
    options = dilemma.get("options", [])
    chosen = next((o for o in options if o.get("id") == primary_option_id), None)
    if chosen is None:
        raise ValueError(
            f"Primary option '{primary_option_id}' not found in dilemma '{dilemma.get('id')}'."
        )

    w_c = float(chosen["axisWeights"][axis_id])
    max_dist = max(abs(float(o["axisWeights"][axis_id]) - w_c) for o in options)

    scores: dict[str, int] = {}
    for opt in options:
        o_id = opt["id"]
        if o_id == primary_option_id or max_dist == 0:
            scores[o_id] = 100
        else:
            w_u = float(opt["axisWeights"][axis_id])
            raw = 100.0 * (1.0 - abs(w_u - w_c) / max_dist)
            scores[o_id] = max(0, min(100, _js_round(raw)))
    return scores


def compute_candidate_axes(
    dilemmas: list[dict[str, Any]],
    positions: dict[str, dict[str, Any]],
) -> dict[str, int | None]:
    """Derive 6 bipolar axis scores strictly from active (`positioned`/`compromise`) choices."""
    dilemmas_by_id = {d["id"]: d for d in dilemmas if isinstance(d, dict) and "id" in d}
    sums: dict[str, float] = {axis: 0.0 for axis in REQUIRED_AXES}
    counts: dict[str, int] = {axis: 0 for axis in REQUIRED_AXES}

    for d_id, dilemma in dilemmas_by_id.items():
        pos = positions.get(d_id)
        if not isinstance(pos, dict) or pos.get("stanceStatus") not in ACTIVE_STANCE_STATUSES:
            continue
        primary_opt_id = pos.get("primaryOptionId")
        if not primary_opt_id:
            continue
        chosen = next(
            (o for o in dilemma.get("options", []) if o.get("id") == primary_opt_id),
            None,
        )
        if chosen is None:
            continue
        axis_id = dilemma["axisId"]
        sums[axis_id] += float(chosen["axisWeights"][axis_id])
        counts[axis_id] += 1

    return {
        axis: (_js_round(sums[axis] / counts[axis]) if counts[axis] > 0 else None)
        for axis in REQUIRED_AXES
    }


def compute_coverage_stats(
    dilemmas: list[dict[str, Any]],
    positions: dict[str, dict[str, Any]],
) -> dict[str, int]:
    """Compute candidate coverage counters from canonical dilemma positions."""
    positioned = 0
    with_record = 0
    gaps = 0

    for dilemma in dilemmas:
        d_id = dilemma["id"]
        pos = positions.get(d_id, {})
        if pos.get("stanceStatus") in ACTIVE_STANCE_STATUSES:
            positioned += 1
        if pos.get("consistency") != ConsistencyStatus.NO_PARLIAMENTARY_RECORD.value:
            with_record += 1
        if pos.get("consistency") == ConsistencyStatus.GAP_DETECTED.value:
            gaps += 1

    return {
        "positionedCount": positioned,
        "totalDilemmas": len(dilemmas),
        "withParliamentaryRecord": with_record,
        "gapDetectedCount": gaps,
    }


def _validate_position_scores(
    pos: dict[str, Any],
    context: str,
    valid_opts: set[str] | None,
    errors: list[str],
) -> None:
    """Validate stanceStatus, primaryOptionId, and optionScores coherence."""
    stance = pos.get("stanceStatus")
    if stance not in VALID_STANCE_STATUSES:
        errors.append(f"{context}: invalid stanceStatus '{stance}'.")

    consistency = pos.get("consistency")
    if consistency not in VALID_CONSISTENCY_V2:
        errors.append(f"{context}: invalid consistency '{consistency}'.")

    confidence = pos.get("confidence")
    if confidence not in VALID_CONFIDENCE_LEVELS:
        errors.append(f"{context}: invalid confidence '{confidence}'.")

    primary_opt = pos.get("primaryOptionId")
    opt_scores = pos.get("optionScores")
    if not isinstance(opt_scores, dict):
        errors.append(f"{context}: optionScores must be an object.")
        return

    for o_id, score in opt_scores.items():
        if not _is_score(score):
            errors.append(f"{context}: invalid optionScore for '{o_id}' ({score!r}).")

    if stance in ACTIVE_STANCE_STATUSES:
        if not _is_non_empty_str(primary_opt):
            errors.append(f"{context}: '{stance}' stance requires non-null primaryOptionId.")
        elif valid_opts is not None and primary_opt not in valid_opts:
            errors.append(f"{context}: primaryOptionId '{primary_opt}' not in dilemma options.")
        if _is_non_empty_str(primary_opt) and opt_scores.get(primary_opt) != 100:
            errors.append(
                f"{context}: optionScores['{primary_opt}'] must equal 100 when '{stance}'."
            )
        if valid_opts is not None:
            for o_id in valid_opts:
                if o_id not in opt_scores:
                    errors.append(f"{context}: missing optionScore for '{o_id}'.")
    elif stance in INACTIVE_STANCE_STATUSES:
        if primary_opt is not None:
            errors.append(f"{context}: '{stance}' stance must have primaryOptionId=null.")
        if len(opt_scores) > 0:
            errors.append(f"{context}: '{stance}' stance must have empty optionScores.")


def validate_scoring_matrix_dict(
    data: Any,
    core: dict[str, Any] | None = None,
) -> list[str]:
    """Validate a v2 ScoringMatrix payload against optional CoreDataset metadata."""
    errors: list[str] = []
    if not isinstance(data, dict):
        return ["ScoringMatrix root must be a JSON object."]

    if data.get("schemaVersion") != "2":
        errors.append(
            f"ScoringMatrix schemaVersion must be '2' (got {data.get('schemaVersion')!r})."
        )
    if not _is_non_empty_str(data.get("version")):
        errors.append("ScoringMatrix missing or empty 'version'.")

    entries = data.get("entries")
    if not isinstance(entries, dict) or not entries:
        errors.append("ScoringMatrix 'entries' must be a non-empty object.")
        return errors

    dilemma_options: dict[str, set[str]] = {}
    expected_candidates: set[str] = set()
    if isinstance(core, dict):
        for d in core.get("dilemmas", []):
            if isinstance(d, dict) and isinstance(d.get("id"), str):
                dilemma_options[d["id"]] = {
                    o["id"] for o in d.get("options", []) if isinstance(o, dict) and isinstance(o.get("id"), str)
                }
        expected_candidates = {
            c["id"] for c in core.get("candidates", []) if isinstance(c, dict) and isinstance(c.get("id"), str)
        }

    for c_id in expected_candidates:
        if c_id not in entries:
            errors.append(f"ScoringMatrix missing candidate '{c_id}'.")

    for c_id, d_map in entries.items():
        if not isinstance(d_map, dict):
            errors.append(f"ScoringMatrix['{c_id}'] must be an object.")
            continue
        for d_id in dilemma_options:
            if d_id not in d_map:
                errors.append(f"ScoringMatrix['{c_id}'] missing dilemma '{d_id}'.")
        for d_id, entry in d_map.items():
            if not isinstance(entry, dict):
                errors.append(f"ScoringMatrix['{c_id}']['{d_id}'] must be an object.")
                continue
            valid_opts = dilemma_options.get(d_id)
            _validate_position_scores(entry, f"matrix:{c_id}/{d_id}", valid_opts, errors)

    return errors


def validate_positions_dict(
    data: Any,
    candidate: dict[str, Any] | None = None,
    core: dict[str, Any] | None = None,
) -> list[str]:
    """Validate a Tier-2 candidate `positions.json` payload."""
    errors: list[str] = []
    if not isinstance(data, dict):
        return ["Candidate positions payload must be a JSON object."]

    if data.get("schemaVersion") != "2":
        errors.append(
            f"Positions schemaVersion must be '2' (got {data.get('schemaVersion')!r})."
        )
    c_id = data.get("candidateId")
    if not _is_non_empty_str(c_id):
        errors.append("Positions payload missing or empty 'candidateId'.")
        c_id = "<unknown>"

    if candidate and candidate.get("id") != c_id:
        errors.append(
            f"Positions candidateId '{c_id}' does not match candidate '{candidate.get('id')}'."
        )

    require_urls = bool(
        candidate and candidate.get("candidacyStatus") != CandidacyStatus.PILOT_SAMPLE.value
    )

    positions = data.get("positions")
    if not isinstance(positions, dict):
        errors.append(f"Positions '{c_id}': missing 'positions' object.")
        return errors

    dilemma_options: dict[str, set[str]] = {}
    if isinstance(core, dict):
        for d in core.get("dilemmas", []):
            if isinstance(d, dict) and isinstance(d.get("id"), str):
                dilemma_options[d["id"]] = {
                    o["id"] for o in d.get("options", []) if isinstance(o, dict) and isinstance(o.get("id"), str)
                }
        for d_id in dilemma_options:
            if d_id not in positions:
                errors.append(f"Positions '{c_id}': missing entry for dilemma '{d_id}'.")

    for d_id, pos in positions.items():
        ctx = f"{c_id}/{d_id}"
        if not isinstance(pos, dict):
            errors.append(f"{ctx}: position must be an object.")
            continue
        if pos.get("dilemmaId") != d_id:
            errors.append(f"{ctx}: dilemmaId '{pos.get('dilemmaId')}' does not match key '{d_id}'.")
        if not _is_valid_iso_date(pos.get("lastVerifiedAt")):
            errors.append(f"{ctx}: invalid lastVerifiedAt '{pos.get('lastVerifiedAt')}'.")

        _validate_position_scores(pos, ctx, dilemma_options.get(d_id), errors)

        for list_field in ("promises", "practices"):
            claims = pos.get(list_field)
            if not isinstance(claims, list):
                errors.append(f"{ctx}: '{list_field}' must be a list.")
            else:
                for idx, claim in enumerate(claims):
                    _validate_claim(
                        claim,
                        f"{ctx}.{list_field}[{idx}]",
                        errors,
                        require_source_url=require_urls,
                    )

        if pos.get("absenceNote") is not None and not _is_non_empty_str(pos.get("absenceNote")):
            errors.append(f"{ctx}: absenceNote must be non-empty when provided.")

        timeline = pos.get("timeline")
        if timeline is not None:
            if not isinstance(timeline, list):
                errors.append(f"{ctx}: timeline must be a list.")
            else:
                for t_idx, rev in enumerate(timeline):
                    t_ctx = f"{ctx}.timeline[{t_idx}]"
                    if not isinstance(rev, dict):
                        errors.append(f"{t_ctx}: must be an object.")
                        continue
                    if not _is_valid_iso_date(rev.get("date")):
                        errors.append(f"{t_ctx}: invalid date '{rev.get('date')}'.")
                    if rev.get("shiftType") not in VALID_SHIFT_TYPES:
                        errors.append(f"{t_ctx}: invalid shiftType '{rev.get('shiftType')}'.")
                    for r_field in ("summary", "sourceTitle"):
                        if not _is_non_empty_str(rev.get(r_field)):
                            errors.append(f"{t_ctx}: missing or empty '{r_field}'.")
                    _validate_optional_https(rev, "sourceUrl", t_ctx, errors, required=False)

    return errors


def validate_program_dict(
    data: Any,
    candidate: dict[str, Any] | None = None,
    core: dict[str, Any] | None = None,
) -> list[str]:
    """Validate a Tier-3 candidate `program.json` payload."""
    errors: list[str] = []
    if not isinstance(data, dict):
        return ["Program payload must be a JSON object."]

    if data.get("schemaVersion") != "2":
        errors.append(f"Program schemaVersion must be '2' (got {data.get('schemaVersion')!r}).")
    c_id = data.get("candidateId")
    if not _is_non_empty_str(c_id):
        errors.append("Program payload missing or empty 'candidateId'.")
        c_id = "<unknown>"

    if candidate and candidate.get("id") != c_id:
        errors.append(
            f"Program candidateId '{c_id}' does not match candidate '{candidate.get('id')}'."
        )

    measures = data.get("measures")
    if not isinstance(measures, list):
        errors.append(f"Program '{c_id}': 'measures' must be a list.")
        return errors

    dilemma_ids: set[str] = set()
    if isinstance(core, dict):
        dilemma_ids = {
            d["id"] for d in core.get("dilemmas", []) if isinstance(d, dict) and isinstance(d.get("id"), str)
        }

    require_urls = bool(
        candidate and candidate.get("candidacyStatus") != CandidacyStatus.PILOT_SAMPLE.value
    )
    seen_measure_ids: set[str] = set()
    for idx, measure in enumerate(measures):
        ctx = f"Program '{c_id}'.measures[{idx}]"
        if not isinstance(measure, dict):
            errors.append(f"{ctx}: must be an object.")
            continue
        m_id = measure.get("id")
        if not _is_non_empty_str(m_id):
            errors.append(f"{ctx}: missing or empty 'id'.")
        elif m_id in seen_measure_ids:
            errors.append(f"{ctx}: duplicate measure id '{m_id}'.")
        else:
            seen_measure_ids.add(m_id)

        if measure.get("candidateId") != c_id:
            errors.append(
                f"{ctx}: measure.candidateId '{measure.get('candidateId')}' != '{c_id}'."
            )
        if measure.get("axisId") not in REQUIRED_AXES:
            errors.append(f"{ctx}: invalid axisId '{measure.get('axisId')}'.")
        if measure.get("status") not in VALID_MEASURE_STATUSES:
            errors.append(f"{ctx}: invalid status '{measure.get('status')}'.")
        for field in ("subTheme", "title", "summary", "sourceTitle"):
            if not _is_non_empty_str(measure.get(field)):
                errors.append(f"{ctx}: missing or empty '{field}'.")
        linked = measure.get("linkedDilemmaIds")
        if not isinstance(linked, list):
            errors.append(f"{ctx}: linkedDilemmaIds must be a list.")
        elif dilemma_ids:
            for d_id in linked:
                if d_id not in dilemma_ids:
                    errors.append(f"{ctx}: linkedDilemmaId '{d_id}' not found in core dilemmas.")
        _validate_optional_https(measure, "sourceUrl", ctx, errors, required=require_urls)
        _validate_optional_https(measure, "archiveUrl", ctx, errors, required=False)

    return errors


def validate_split_directory(split_dir: str | Path) -> list[str]:
    """Validate an entire v2 3-tier split directory (`manifest.json`, `core.json`, etc.)."""
    root = Path(split_dir)
    if not root.is_dir():
        return [f"Split directory not found: {root}"]

    errors: list[str] = []

    def _load_json(path: Path) -> Any | None:
        if not path.exists():
            errors.append(f"Missing required file: {path}")
            return None
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            errors.append(f"Invalid JSON in {path}: {exc}")
            return None

    manifest = _load_json(root / "manifest.json")
    core = _load_json(root / "core.json")
    matrix = _load_json(root / "scoring-matrix.json")

    if isinstance(manifest, dict):
        if manifest.get("schemaVersion") != "2":
            errors.append("manifest.json: schemaVersion must be '2'.")
        for field in ("datasetVersion", "periodAnalyzed"):
            if not _is_non_empty_str(manifest.get(field)):
                errors.append(f"manifest.json: missing or empty '{field}'.")
        if not _is_valid_iso_date(manifest.get("generatedAt")):
            errors.append("manifest.json: invalid generatedAt date.")
        if not isinstance(manifest.get("candidateIds"), list) or not manifest["candidateIds"]:
            errors.append("manifest.json: candidateIds must be a non-empty list.")
    elif manifest is not None:
        errors.append("manifest.json: root must be a JSON object.")

    if core is not None:
        errors.extend(validate_core_dict(core))
    if matrix is not None:
        errors.extend(validate_scoring_matrix_dict(matrix, core if isinstance(core, dict) else None))

    if isinstance(manifest, dict) and isinstance(core, dict):
        core_cand_ids = [
            c["id"] for c in core.get("candidates", []) if isinstance(c, dict) and isinstance(c.get("id"), str)
        ]
        manifest_ids = manifest.get("candidateIds", [])
        if isinstance(manifest_ids, list) and set(manifest_ids) != set(core_cand_ids):
            errors.append("manifest.json candidateIds do not match core.json candidates.")
        if isinstance(core.get("version"), str) and manifest.get("datasetVersion") != core.get("version"):
            errors.append("manifest.json datasetVersion does not match core.json version.")

    candidates_by_id = {
        c["id"]: c
        for c in (core.get("candidates", []) if isinstance(core, dict) else [])
        if isinstance(c, dict) and isinstance(c.get("id"), str)
    }

    cand_ids_to_check = (
        manifest.get("candidateIds", [])
        if isinstance(manifest, dict) and isinstance(manifest.get("candidateIds"), list)
        else list(candidates_by_id.keys())
    )
    matrix_entries = matrix.get("entries", {}) if isinstance(matrix, dict) else {}

    for c_id in cand_ids_to_check:
        if not isinstance(c_id, str):
            continue
        cand_obj = candidates_by_id.get(c_id)
        pos_data = _load_json(root / "candidates" / c_id / "positions.json")
        prog_data = _load_json(root / "candidates" / c_id / "program.json")
        if pos_data is not None:
            errors.extend(
                validate_positions_dict(
                    pos_data,
                    candidate=cand_obj,
                    core=core if isinstance(core, dict) else None,
                )
            )
            # Cross-check scoring-matrix entries match full Tier-2 positions,
            # optionScores normalization, and recomputed candidate.axes.
            if isinstance(pos_data, dict) and isinstance(pos_data.get("positions"), dict):
                positions_map = pos_data["positions"]
                m_cand = matrix_entries.get(c_id, {})
                dilemmas_list = core.get("dilemmas", []) if isinstance(core, dict) else []
                dilemmas_by_id = {
                    d["id"]: d
                    for d in dilemmas_list
                    if isinstance(d, dict) and isinstance(d.get("id"), str)
                }

                for d_id, pos in positions_map.items():
                    m_entry = m_cand.get(d_id) if isinstance(m_cand, dict) else None
                    if isinstance(pos, dict) and isinstance(m_entry, dict):
                        for key in (
                            "stanceStatus",
                            "primaryOptionId",
                            "optionScores",
                            "consistency",
                            "confidence",
                        ):
                            if pos.get(key) != m_entry.get(key):
                                errors.append(
                                    f"Mismatch between scoring-matrix and positions.json for {c_id}/{d_id}.{key}."
                                )

                    dilemma = dilemmas_by_id.get(d_id)
                    if (
                        isinstance(pos, dict)
                        and isinstance(dilemma, dict)
                        and pos.get("stanceStatus") in ACTIVE_STANCE_STATUSES
                    ):
                        primary_opt = pos.get("primaryOptionId")
                        opt_scores = pos.get("optionScores")
                        if (
                            isinstance(primary_opt, str)
                            and isinstance(opt_scores, dict)
                            and any(o.get("id") == primary_opt for o in dilemma.get("options", []))
                        ):
                            axis_id = dilemma.get("axisId")
                            chosen = next(
                                o for o in dilemma["options"] if o.get("id") == primary_opt
                            )
                            w_c = float(chosen["axisWeights"][axis_id])
                            max_dist = max(
                                abs(float(o["axisWeights"][axis_id]) - w_c)
                                for o in dilemma["options"]
                            )
                            if max_dist > 0 and opt_scores and min(opt_scores.values()) != 0:
                                errors.append(
                                    f"{c_id}/{d_id}: optionScores normalization invalid (expected min=0 for distinct axisWeights)."
                                )
                            expected_scores = compute_option_scores_for_position(dilemma, primary_opt)
                            if opt_scores != expected_scores:
                                errors.append(
                                    f"{c_id}/{d_id}: optionScores {opt_scores!r} do not match normalized scores {expected_scores!r}."
                                )

                if isinstance(cand_obj, dict) and dilemmas_list and isinstance(cand_obj.get("axes"), dict):
                    expected_axes = compute_candidate_axes(dilemmas_list, positions_map)
                    for req in REQUIRED_AXES:
                        actual_val = cand_obj["axes"].get(req)
                        exp_val = expected_axes.get(req)
                        if actual_val != exp_val:
                            errors.append(
                                f"Candidate '{c_id}': axes['{req}'] ({actual_val!r}) does not match recomputed axis ({exp_val!r})."
                            )
        if prog_data is not None:
            errors.extend(
                validate_program_dict(
                    prog_data,
                    candidate=cand_obj,
                    core=core if isinstance(core, dict) else None,
                )
            )

    return errors


def _validate_legacy_v1_dict(data: dict[str, Any]) -> list[str]:
    """Validate a legacy v1 single-file ElectionDataset JSON payload."""
    errors: list[str] = []
    _, dilemma_options = _validate_axes_and_dilemmas(
        data.get("axes"), data.get("dilemmas"), errors, strict_v2=False
    )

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
            if consistency not in VALID_CONSISTENCY_V1:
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


def validate_dataset_dict(data: Any) -> list[str]:
    """Validate either a v2 dataset artifact or a v1 legacy ElectionDataset JSON object.

    An empty list indicates full compatibility with the frontend TypeScript schema.
    """
    if not isinstance(data, dict):
        return ["Root payload must be a JSON object."]

    if data.get("schemaVersion") == "2":
        if "entries" in data:
            return validate_scoring_matrix_dict(data)
        if "positions" in data and "candidateId" in data:
            return validate_positions_dict(data)
        if "measures" in data and "candidateId" in data:
            return validate_program_dict(data)
        return validate_core_dict(data)

    return _validate_legacy_v1_dict(data)
