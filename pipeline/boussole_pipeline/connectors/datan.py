"""Datan.fr open-data CSV and JSON parsers for Assemblée nationale deputy votes."""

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
from .assemblee import map_an_vote_value


def _row_to_claim(
    row: dict[str, Any],
    *,
    window_start: str,
    window_end: str,
) -> dict[str, Any] | None:
    """Convert a normalized Datan row dict into a SourcedClaim + VoteRecord payload."""
    iso_date = normalize_iso_date(
        str(row.get("dateScrutin") or row.get("date") or row.get("vote_date") or "")
    )
    if not is_in_mandate_window(iso_date, window_start, window_end):
        return None

    num = str(row.get("scrutin_num") or row.get("voteNumero") or row.get("numero") or "").strip()
    legislature = str(row.get("legislature") or "17").strip()
    scrutin_ref = f"AN-{legislature}-scrutin-{num}" if num else str(row.get("voteId") or "datan-unknown")
    title = str(row.get("titre") or row.get("title") or f"Scrutin {scrutin_ref}").strip()
    raw_vote = str(row.get("vote") or row.get("position") or "absent")
    vote_val = map_an_vote_value(raw_vote)

    attribution = "personal"
    if str(row.get("attribution") or "").strip() == "group_majority":
        attribution = "group_majority"

    source_url = _safe_https_url(row.get("url") or row.get("sourceUrl")) or (
        f"https://datan.fr/votes/legislature-{legislature}/vote_{num}"
        if num
        else "https://datan.fr/"
    )

    return {
        "summary": f"Vote Datan ({vote_val}) sur le scrutin {scrutin_ref}.",
        "quote": title,
        "sourceTitle": f"Datan.fr · Scrutin AN n° {num or scrutin_ref}",
        "sourceType": "vote",
        "sourceDate": iso_date,
        "sourceUrl": source_url,
        "voteRecord": {
            "chamber": "assemblee_nationale",
            "scrutinRef": scrutin_ref,
            "voteValue": vote_val,
            "attribution": attribution,
        },
    }


def parse_datan_votes_csv(
    csv_text: str,
    *,
    candidate_id: str | None = None,
    window_start: str = DEFAULT_WINDOW_START,
    window_end: str = DEFAULT_WINDOW_END,
) -> list[dict[str, Any]]:
    """Parse a Datan.fr CSV vote export into normalized SourcedClaim payloads."""
    del candidate_id
    reader = csv.DictReader(io.StringIO(csv_text.strip()))
    claims: list[dict[str, Any]] = []
    for row in reader:
        claim = _row_to_claim(row, window_start=window_start, window_end=window_end)
        if claim:
            claims.append(claim)
    return claims


def parse_datan_votes_json(
    payload: dict[str, Any] | list[Any] | str,
    *,
    candidate_id: str | None = None,
    window_start: str = DEFAULT_WINDOW_START,
    window_end: str = DEFAULT_WINDOW_END,
) -> list[dict[str, Any]]:
    """Parse a Datan.fr JSON payload (list of votes or `{votes: [...]}`) into SourcedClaims."""
    del candidate_id
    data = json.loads(payload) if isinstance(payload, str) else payload
    rows: list[Any]
    if isinstance(data, list):
        rows = data
    elif isinstance(data, dict):
        rows = data.get("votes") or data.get("data") or []
    else:
        return []

    claims: list[dict[str, Any]] = []
    for row in rows:
        if isinstance(row, dict):
            claim = _row_to_claim(row, window_start=window_start, window_end=window_end)
            if claim:
                claims.append(claim)
    return claims


def fetch_datan_depute_votes(url: str, **kwargs: Any) -> list[dict[str, Any]]:
    """Fetch and parse a Datan.fr JSON or CSV vote export over HTTPS."""
    text = fetch_https_text(url)
    stripped = text.lstrip()
    if stripped.startswith("{") or stripped.startswith("["):
        return parse_datan_votes_json(text, **kwargs)
    return parse_datan_votes_csv(text, **kwargs)
