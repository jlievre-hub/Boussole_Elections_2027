"""Anti-hallucination verification gate for extracted candidate drafts."""

from __future__ import annotations

import copy
from dataclasses import dataclass, field
from difflib import SequenceMatcher
import re
from typing import Any
import unicodedata

from .schema import SourceChunk

_GUILLEMET_TRIM_RE = re.compile(r'^[«»"\'\s]+|[«»"\'\s]+$')
_SENTENCE_OR_WS_RE = re.compile(r"\s+")

_CHAR_NORM_MAP: dict[str, str] = {
    "\u00a0": " ",
    "\u202f": " ",
    "\u2009": " ",
    "«": '"',
    "»": '"',
    "“": '"',
    "”": '"',
    "„": '"',
    "’": "'",
    "‘": "'",
    "‚": "'",
    "–": "-",
    "—": "-",
    "−": "-",
    "…": "...",
}


@dataclass
class VerificationResult:
    """Structured verification report produced by `verify_draft()`."""

    passed: bool
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    verified_draft: dict[str, Any] = field(default_factory=dict)


def _normalize_with_offsets(text: str) -> tuple[str, list[int]]:
    """Normalize typography and whitespace while mapping indices back to `text`."""
    nfc_text = unicodedata.normalize("NFC", text)
    norm_chars: list[str] = []
    orig_indices: list[int] = []
    prev_space = False

    for idx, ch in enumerate(nfc_text):
        mapped = _CHAR_NORM_MAP.get(ch, ch)
        if mapped.isspace():
            if not prev_space and norm_chars:
                norm_chars.append(" ")
                orig_indices.append(idx)
            prev_space = True
            continue
        prev_space = False
        for sub_ch in mapped:
            norm_chars.append(sub_ch)
            orig_indices.append(idx)

    if norm_chars and norm_chars[-1] == " ":
        norm_chars.pop()
        orig_indices.pop()

    return "".join(norm_chars), orig_indices


def _normalize_quote(quote: str) -> str:
    """Normalize a quote string and strip surrounding quotation delimiters."""
    trimmed = _GUILLEMET_TRIM_RE.sub("", quote.strip())
    norm, _ = _normalize_with_offsets(trimmed)
    return norm


def locate_quote_in_chunk(
    quote: str,
    chunk_text: str,
    min_fuzzy_ratio: float = 0.95,
) -> tuple[bool, int | None, int | None, float, str]:
    """Verify whether `quote` appears verbatim or near-verbatim in `chunk_text`.

    Returns:
        Tuple of `(matched, char_start, char_end, similarity_ratio, match_mode)`
        where `match_mode` is `"exact"`, `"fuzzy"`, or `"none"`.
    """
    norm_quote = _normalize_quote(quote)
    if not norm_quote:
        return False, None, None, 0.0, "none"

    norm_chunk, orig_indices = _normalize_with_offsets(chunk_text)
    if not norm_chunk:
        return False, None, None, 0.0, "none"

    # 1. Fast path: exact substring after typography/whitespace normalization.
    exact_pos = norm_chunk.find(norm_quote)
    if exact_pos == -1:
        exact_pos = norm_chunk.lower().find(norm_quote.lower())
    if exact_pos != -1:
        end_pos = exact_pos + len(norm_quote) - 1
        char_start = orig_indices[exact_pos]
        char_end = orig_indices[end_pos] + 1
        return True, char_start, char_end, 1.0, "exact"

    # 2. Fuzzy sliding window anchored on word boundaries for >= 0.95 similarity.
    word_starts = [0] + [m.start() + 1 for m in re.finditer(r" ", norm_chunk)]
    q_len = len(norm_quote)
    min_win = max(1, int(q_len * 0.88))
    max_win = min(len(norm_chunk), int(q_len * 1.12) + 2)

    best_ratio = 0.0
    best_span: tuple[int, int] | None = None
    norm_quote_lower = norm_quote.lower()
    norm_chunk_lower = norm_chunk.lower()

    for start_i in word_starts:
        if start_i + min_win > len(norm_chunk):
            break
        # Check target length and modest slack around word ends near q_len.
        candidate_ends = set()
        for target in (q_len - 4, q_len, q_len + 4):
            end_i = min(len(norm_chunk), start_i + max(min_win, target))
            if end_i <= max_win + start_i:
                candidate_ends.add(end_i)
        # Snap to the nearest space boundary after q_len if available.
        space_after = norm_chunk.find(" ", start_i + min_win)
        if space_after != -1 and (space_after - start_i) <= max_win:
            candidate_ends.add(space_after)

        for end_i in candidate_ends:
            window = norm_chunk_lower[start_i:end_i]
            ratio = SequenceMatcher(None, norm_quote_lower, window).ratio()
            if ratio > best_ratio:
                best_ratio = ratio
                best_span = (start_i, end_i)

    if best_ratio >= min_fuzzy_ratio and best_span is not None:
        char_start = orig_indices[best_span[0]]
        char_end = orig_indices[best_span[1] - 1] + 1
        return True, char_start, char_end, best_ratio, "fuzzy"

    return False, None, None, best_ratio, "none"


def _verify_single_claim(
    claim: Any,
    claim_ctx: str,
    chunks_by_id: dict[str, SourceChunk],
    votes_by_ref: dict[str, dict[str, Any]],
    fallback_chunk_id: str | None,
    errors: list[str],
    warnings: list[str],
) -> dict[str, Any] | None:
    """Verify a single extracted claim and inject authoritative chunk metadata."""
    if not isinstance(claim, dict):
        errors.append(f"{claim_ctx}: claim must be a JSON object.")
        return None

    chunk_id = claim.get("chunkId") or claim.get("chunk_id") or fallback_chunk_id
    if not isinstance(chunk_id, str) or chunk_id not in chunks_by_id:
        errors.append(
            f"{claim_ctx}: references unknown or missing chunk_id '{chunk_id}'."
        )
        return None

    chunk = chunks_by_id[chunk_id]
    quote = claim.get("quote", "")
    if not isinstance(quote, str) or not quote.strip():
        errors.append(f"{claim_ctx}: empty verbatim quote.")
        return None

    matched, char_start, char_end, ratio, mode = locate_quote_in_chunk(quote, chunk.text)
    if not matched:
        errors.append(
            f"{claim_ctx}: quote not grounded in chunk '{chunk_id}' "
            f"(best similarity={ratio:.3f} < 0.95)."
        )
        return None

    if mode == "fuzzy":
        warnings.append(
            f"{claim_ctx}: quote matched chunk '{chunk_id}' via fuzzy match "
            f"(ratio={ratio:.3f})."
        )
        # Preserve verbatim source integrity by storing the exact slice from the chunk.
        stored_quote = (
            chunk.text[char_start:char_end]
            if char_start is not None and char_end is not None
            else quote.strip()
        )
    else:
        stored_quote = quote.strip()

    summary = claim.get("summary")
    if not isinstance(summary, str) or not summary.strip():
        errors.append(f"{claim_ctx}: missing non-empty summary.")
        return None

    # Deterministically inject stored chunk/vote metadata rather than trusting LLM output.
    verified: dict[str, Any] = {
        "chunkId": chunk.chunk_id,
        "charStart": char_start,
        "charEnd": char_end,
        "summary": _SENTENCE_OR_WS_RE.sub(" ", summary.strip()),
        "quote": stored_quote,
        "sourceTitle": chunk.source_title,
        "sourceType": chunk.source_type,
        "sourceDate": chunk.source_date,
    }
    if chunk.source_url:
        verified["sourceUrl"] = chunk.source_url
    if chunk.archive_url:
        verified["archiveUrl"] = chunk.archive_url

    if chunk.scrutin_ref and chunk.scrutin_ref in votes_by_ref:
        verified["voteRecord"] = copy.deepcopy(votes_by_ref[chunk.scrutin_ref])

    return verified


def verify_draft(
    draft: dict[str, Any],
    chunks_by_id: dict[str, SourceChunk],
    votes_by_ref: dict[str, dict[str, Any]] | None = None,
) -> VerificationResult:
    """Verify an extracted review draft against stored SourceChunks and vote records.

    Checks that every quote exists verbatim (or >= 0.95 fuzzy similarity) inside
    its cited `chunk_id`, records `charStart`/`charEnd` offsets, and overwrites
    all provenance metadata (`sourceTitle`, `sourceDate`, `sourceType`,
    `sourceUrl`, `archiveUrl`, `voteRecord`) deterministically from stored chunks.
    """
    errors: list[str] = []
    warnings: list[str] = []
    verified = copy.deepcopy(draft)
    votes_lookup = votes_by_ref or {}

    if not isinstance(verified, dict):
        return VerificationResult(
            passed=False,
            errors=["Draft payload must be a JSON object."],
            warnings=[],
            verified_draft={},
        )

    # Guardrail: forbid LLM-invented optionScores or consistency in v2 extraction payloads.
    for forbidden_key in ("optionScores", "consistency"):
        if forbidden_key in verified and verified[forbidden_key] is not None:
            warnings.append(
                f"Removed disallowed LLM field '{forbidden_key}' from draft root."
            )
            verified.pop(forbidden_key, None)

    source_chunk_ids = verified.get("sourceChunkIds") or []
    fallback_id = source_chunk_ids[0] if len(source_chunk_ids) == 1 else None

    for list_field in ("promises", "practices"):
        raw_claims = verified.get(list_field)
        if raw_claims is None:
            continue
        if not isinstance(raw_claims, list):
            errors.append(f"'{list_field}' must be a list.")
            continue
        clean_claims: list[dict[str, Any]] = []
        for idx, raw_claim in enumerate(raw_claims):
            res = _verify_single_claim(
                raw_claim,
                f"{list_field}[{idx}]",
                chunks_by_id,
                votes_lookup,
                fallback_id,
                errors,
                warnings,
            )
            if res is not None:
                clean_claims.append(res)
        verified[list_field] = clean_claims

    # Also support drafts wrapping claims inside `position` (e.g., legacy/hybrid mocks).
    pos = verified.get("position")
    if isinstance(pos, dict):
        for list_field in ("promises", "practices"):
            raw_claims = pos.get(list_field)
            if isinstance(raw_claims, list):
                clean_claims = []
                for idx, raw_claim in enumerate(raw_claims):
                    res = _verify_single_claim(
                        raw_claim,
                        f"position.{list_field}[{idx}]",
                        chunks_by_id,
                        votes_lookup,
                        fallback_id,
                        errors,
                        warnings,
                    )
                    if res is not None:
                        clean_claims.append(res)
                pos[list_field] = clean_claims

        for single_field in ("promise", "practice"):
            raw_single = pos.get(single_field)
            if isinstance(raw_single, dict) and (
                raw_single.get("chunkId") or raw_single.get("chunk_id")
            ):
                res = _verify_single_claim(
                    raw_single,
                    f"position.{single_field}",
                    chunks_by_id,
                    votes_lookup,
                    fallback_id,
                    errors,
                    warnings,
                )
                if res is not None:
                    pos[single_field] = res

    passed = len(errors) == 0
    verified["verificationPassed"] = passed
    verified["verificationErrors"] = errors
    verified["verificationWarnings"] = warnings

    return VerificationResult(
        passed=passed,
        errors=errors,
        warnings=warnings,
        verified_draft=verified,
    )
