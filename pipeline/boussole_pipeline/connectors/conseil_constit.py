"""Conseil constitutionnel open-data parsers for 500-endorsement tracking."""

from __future__ import annotations

import csv
import io
import json
from typing import Any

from . import fetch_https_text, normalize_iso_date


def parse_parrainages_csv(csv_text: str) -> dict[str, dict[str, Any]]:
    """Aggregate Conseil constitutionnel parrainages CSV rows per candidate.

    Supports semicolon-delimited (official French open-data convention) and
    comma-delimited CSV files. Returns `{candidate_name: {endorsementsCount,
    endorsementsUpdatedAt, departmentsCount, meets500Threshold}}`.
    """
    sample = csv_text.strip()
    if not sample:
        return {}
    delimiter = ";" if ";" in sample.splitlines()[0] else ","
    reader = csv.DictReader(io.StringIO(sample), delimiter=delimiter)

    counts: dict[str, int] = {}
    departments: dict[str, set[str]] = {}
    latest_dates: dict[str, str] = {}

    for row in reader:
        cand = (
            row.get("Candidat")
            or row.get("candidat")
            or row.get("candidate")
            or ""
        ).strip()
        if not cand:
            continue
        counts[cand] = counts.get(cand, 0) + 1
        dept = (row.get("Département") or row.get("Departement") or row.get("departement") or "").strip()
        if dept:
            departments.setdefault(cand, set()).add(dept)
        iso_date = normalize_iso_date(
            row.get("Date de publication") or row.get("datePublication") or row.get("date")
        )
        if iso_date and iso_date > latest_dates.get(cand, ""):
            latest_dates[cand] = iso_date

    return {
        cand: {
            "endorsementsCount": total,
            "endorsementsUpdatedAt": latest_dates.get(cand),
            "departmentsCount": len(departments.get(cand, set())),
            "meets500Threshold": total >= 500 and len(departments.get(cand, set())) >= 30,
        }
        for cand, total in sorted(counts.items())
    }


def parse_parrainages_json(payload: dict[str, Any] | list[Any] | str) -> dict[str, dict[str, Any]]:
    """Parse Conseil constitutionnel JSON endorsement summaries per candidate."""
    data = json.loads(payload) if isinstance(payload, str) else payload
    rows: list[Any]
    if isinstance(data, list):
        rows = data
    elif isinstance(data, dict):
        rows = data.get("candidates") or data.get("parrainages") or []
    else:
        return {}

    summary: dict[str, dict[str, Any]] = {}
    for row in rows:
        if not isinstance(row, dict):
            continue
        cand = str(row.get("candidat") or row.get("candidate") or row.get("id") or "").strip()
        if not cand:
            continue
        count = int(row.get("endorsementsCount") or row.get("count") or 0)
        depts = int(row.get("departmentsCount") or row.get("departments") or 0)
        updated = normalize_iso_date(row.get("endorsementsUpdatedAt") or row.get("date"))
        summary[cand] = {
            "endorsementsCount": count,
            "endorsementsUpdatedAt": updated,
            "departmentsCount": depts,
            "meets500Threshold": count >= 500 and (depts == 0 or depts >= 30),
        }
    return summary


def fetch_parrainages(url: str) -> dict[str, dict[str, Any]]:
    """Download and parse Conseil constitutionnel parrainages over HTTPS."""
    text = fetch_https_text(url)
    stripped = text.lstrip()
    if stripped.startswith("{") or stripped.startswith("["):
        return parse_parrainages_json(text)
    return parse_parrainages_csv(text)
