"""European Parliament / HowTheyVote.eu roll-call vote parsers."""

from __future__ import annotations

import csv
import io
import json
from typing import Any

from . import (
    DEFAULT_WINDOW_END,
    DEFAULT_WINDOW_START,
    _safe_https_url,
    fetch_https_text,
    is_in_mandate_window,
    normalize_iso_date,
)

_EP_VOTE_MAP: dict[str, str] = {
    "for": "for",
    "pour": "for",
    "+": "for",
    "against": "against",
    "contre": "against",
    "-": "against",
    "abstain": "abstain",
    "abstention": "abstain",
    "0": "abstain",
    "did_not_vote": "non_voting",
    "non_voting": "non_voting",
    "absent": "absent",
}


def _map_ep_vote(raw_pos: str) -> str:
    """Normalize European Parliament roll-call vote labels into VoteValue."""
    return _EP_VOTE_MAP.get((raw_pos or "").strip().lower(), "absent")


def _ep_row_to_claim(
    row: dict[str, Any],
    *,
    mep_id: str | None,
    window_start: str,
    window_end: str,
) -> dict[str, Any] | None:
    """Convert an EP roll-call vote row into a SourcedClaim with VoteRecord."""
    if mep_id:
        row_mep = str(row.get("mep_id") or row.get("mepId") or "").strip()
        if row_mep and row_mep != mep_id:
            return None

    iso_date = normalize_iso_date(str(row.get("timestamp") or row.get("date") or ""))
    if not is_in_mandate_window(iso_date, window_start, window_end):
        return None

    vote_id = str(row.get("id") or row.get("vote_id") or row.get("scrutinRef") or "").strip()
    scrutin_ref = f"EP-{vote_id}" if vote_id and not vote_id.startswith("EP-") else (vote_id or "EP-unknown")
    title = str(row.get("display_title") or row.get("title") or scrutin_ref).strip()
    vote_val = _map_ep_vote(str(row.get("position") or row.get("vote") or "absent"))

    source_url = _safe_https_url(row.get("url") or row.get("sourceUrl")) or (
        f"https://howtheyvote.eu/votes/{vote_id}" if vote_id else "https://www.europarl.europa.eu/"
    )

    return {
        "summary": f"Vote au Parlement européen ({vote_val}) sur {scrutin_ref}.",
        "quote": title,
        "sourceTitle": f"Parlement européen · Vote {scrutin_ref}",
        "sourceType": "vote",
        "sourceDate": iso_date,
        "sourceUrl": source_url,
        "voteRecord": {
            "chamber": "parlement_europeen",
            "scrutinRef": scrutin_ref,
            "voteValue": vote_val,
            "attribution": "personal",
        },
    }


def parse_europarl_votes_json(
    payload: dict[str, Any] | list[Any] | str,
    *,
    mep_id: str | None = None,
    window_start: str = DEFAULT_WINDOW_START,
    window_end: str = DEFAULT_WINDOW_END,
) -> list[dict[str, Any]]:
    """Parse European Parliament / HowTheyVote JSON votes into SourcedClaims."""
    data = json.loads(payload) if isinstance(payload, str) else payload
    rows: list[Any]
    if isinstance(data, list):
        rows = data
    elif isinstance(data, dict):
        rows = data.get("results") or data.get("votes") or []
    else:
        return []

    claims: list[dict[str, Any]] = []
    for row in rows:
        if isinstance(row, dict):
            claim = _ep_row_to_claim(
                row, mep_id=mep_id, window_start=window_start, window_end=window_end
            )
            if claim:
                claims.append(claim)
    return claims


def parse_europarl_votes_csv(
    csv_text: str,
    *,
    mep_id: str | None = None,
    window_start: str = DEFAULT_WINDOW_START,
    window_end: str = DEFAULT_WINDOW_END,
) -> list[dict[str, Any]]:
    """Parse European Parliament / HowTheyVote CSV votes into SourcedClaims."""
    reader = csv.DictReader(io.StringIO(csv_text.strip()))
    claims: list[dict[str, Any]] = []
    for row in reader:
        claim = _ep_row_to_claim(
            row, mep_id=mep_id, window_start=window_start, window_end=window_end
        )
        if claim:
            claims.append(claim)
    return claims


def fetch_europarl_votes(url: str, **kwargs: Any) -> list[dict[str, Any]]:
    """Download and parse European Parliament roll-call votes over HTTPS."""
    text = fetch_https_text(url)
    stripped = text.lstrip()
    if stripped.startswith("{") or stripped.startswith("["):
        return parse_europarl_votes_json(text, **kwargs)
    return parse_europarl_votes_csv(text, **kwargs)
