"""Sénat open-data scrutin parsers (JSON & CSV) for senatorial votes."""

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


def _senat_row_to_claim(
    row: dict[str, Any],
    *,
    senator_id: str | None,
    window_start: str,
    window_end: str,
) -> dict[str, Any] | None:
    """Normalize a Sénat scrutin JSON/CSV entry into a SourcedClaim with VoteRecord."""
    if senator_id:
        row_sen = str(row.get("senateurId") or row.get("matricule") or "").strip()
        if row_sen and row_sen != senator_id:
            return None

    iso_date = normalize_iso_date(str(row.get("date") or row.get("dateScrutin") or ""))
    if not is_in_mandate_window(iso_date, window_start, window_end):
        return None

    num = str(row.get("numero") or row.get("scrutin_num") or row.get("id") or "").strip()
    session = str(row.get("session") or (iso_date[:4] if iso_date else "2025")).strip()
    scrutin_ref = f"SENAT-{session}-scrutin-{num}" if num else "SENAT-unknown"
    title = str(row.get("intitule") or row.get("titre") or row.get("title") or scrutin_ref).strip()
    vote_val = map_an_vote_value(str(row.get("vote") or row.get("position") or "absent"))

    attribution = "personal"
    if str(row.get("attribution") or "").strip() == "group_majority":
        attribution = "group_majority"

    source_url = _safe_https_url(row.get("url") or row.get("sourceUrl")) or (
        "https://www.senat.fr/scrutins.html"
    )

    return {
        "summary": f"Vote au Sénat ({vote_val}) lors du scrutin {scrutin_ref}.",
        "quote": title,
        "sourceTitle": f"Sénat · Scrutin public n° {num or scrutin_ref}",
        "sourceType": "vote",
        "sourceDate": iso_date,
        "sourceUrl": source_url,
        "voteRecord": {
            "chamber": "senat",
            "scrutinRef": scrutin_ref,
            "voteValue": vote_val,
            "attribution": attribution,
        },
    }


def parse_senat_scrutins_json(
    payload: dict[str, Any] | list[Any] | str,
    *,
    senator_id: str | None = None,
    window_start: str = DEFAULT_WINDOW_START,
    window_end: str = DEFAULT_WINDOW_END,
) -> list[dict[str, Any]]:
    """Parse a Sénat open-data JSON scrutin payload into SourcedClaims."""
    data = json.loads(payload) if isinstance(payload, str) else payload
    rows: list[Any]
    if isinstance(data, list):
        rows = data
    elif isinstance(data, dict):
        rows = data.get("scrutins") or data.get("results") or []
    else:
        return []

    claims: list[dict[str, Any]] = []
    for row in rows:
        if isinstance(row, dict):
            claim = _senat_row_to_claim(
                row,
                senator_id=senator_id,
                window_start=window_start,
                window_end=window_end,
            )
            if claim:
                claims.append(claim)
    return claims


def parse_senat_scrutins_csv(
    csv_text: str,
    *,
    senator_id: str | None = None,
    window_start: str = DEFAULT_WINDOW_START,
    window_end: str = DEFAULT_WINDOW_END,
) -> list[dict[str, Any]]:
    """Parse a Sénat CSV scrutin export into SourcedClaims."""
    reader = csv.DictReader(io.StringIO(csv_text.strip()))
    claims: list[dict[str, Any]] = []
    for row in reader:
        claim = _senat_row_to_claim(
            row,
            senator_id=senator_id,
            window_start=window_start,
            window_end=window_end,
        )
        if claim:
            claims.append(claim)
    return claims


def fetch_senat_scrutins(url: str, **kwargs: Any) -> list[dict[str, Any]]:
    """Download and parse Sénat scrutin open data over HTTPS."""
    text = fetch_https_text(url)
    stripped = text.lstrip()
    if stripped.startswith("{") or stripped.startswith("["):
        return parse_senat_scrutins_json(text, **kwargs)
    return parse_senat_scrutins_csv(text, **kwargs)
