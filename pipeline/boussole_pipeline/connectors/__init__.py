"""Pure-stdlib French open-data connectors for parliamentary votes, endorsements, and speeches."""

from __future__ import annotations

from datetime import date
from typing import Any

from ..ingest import MAX_HTTP_BYTES, open_https_bounded

DEFAULT_WINDOW_START = "2022-01-01"
DEFAULT_WINDOW_END = "2027-12-31"
USER_AGENT = "Boussole-Presidentielle-2027/0.2 (+https://github.com/jlievre-hub/Boussole_Elections_2027)"


def normalize_iso_date(raw_date: str | None) -> str | None:
    """Normalize common French/ISO date formats (`YYYY-MM-DD`, `DD/MM/YYYY`, ISO timestamps) to `YYYY-MM-DD`."""
    if not raw_date or not isinstance(raw_date, str):
        return None
    cleaned = raw_date.strip()
    if len(cleaned) >= 10 and cleaned[4] == "-" and cleaned[7] == "-":
        candidate = cleaned[:10]
        try:
            date.fromisoformat(candidate)
            return candidate
        except ValueError:
            return None
    if len(cleaned) >= 10 and cleaned[2] == "/" and cleaned[5] == "/":
        day, month, year = cleaned[:2], cleaned[3:5], cleaned[6:10]
        candidate = f"{year}-{month}-{day}"
        try:
            date.fromisoformat(candidate)
            return candidate
        except ValueError:
            return None
    return None


def is_in_mandate_window(
    iso_date: str | None,
    window_start: str = DEFAULT_WINDOW_START,
    window_end: str = DEFAULT_WINDOW_END,
) -> bool:
    """Return True when `iso_date` falls within the 2022–2027 reference window."""
    if not iso_date:
        return False
    return window_start <= iso_date <= window_end


def fetch_https_text(
    url: str,
    timeout: int = 20,
    max_bytes: int = MAX_HTTP_BYTES,
) -> str:
    """Fetch bounded UTF-8 text from an HTTPS endpoint without HTTP downgrade redirects."""
    _, raw_bytes = open_https_bounded(
        url, timeout=timeout, max_bytes=max_bytes, user_agent=USER_AGENT
    )
    return raw_bytes.decode("utf-8", errors="replace")


def _safe_https_url(url: Any) -> str | None:
    """Return stripped URL only if it uses valid `https://` scheme."""
    if isinstance(url, str) and url.strip().startswith("https://"):
        return url.strip()
    return None


from .assemblee import fetch_assemblee_scrutin, map_an_vote_value, parse_assemblee_scrutin_json
from .conseil_constit import fetch_parrainages, parse_parrainages_csv, parse_parrainages_json
from .datan import fetch_datan_depute_votes, parse_datan_votes_csv, parse_datan_votes_json
from .europarl import fetch_europarl_votes, parse_europarl_votes_csv, parse_europarl_votes_json
from .senat import fetch_senat_scrutins, parse_senat_scrutins_csv, parse_senat_scrutins_json
from .vie_publique import fetch_vie_publique_feed, parse_vie_publique_html, parse_vie_publique_rss

__all__ = [
    "DEFAULT_WINDOW_START",
    "DEFAULT_WINDOW_END",
    "fetch_assemblee_scrutin",
    "fetch_datan_depute_votes",
    "fetch_europarl_votes",
    "fetch_https_text",
    "fetch_parrainages",
    "fetch_senat_scrutins",
    "fetch_vie_publique_feed",
    "is_in_mandate_window",
    "map_an_vote_value",
    "normalize_iso_date",
    "parse_assemblee_scrutin_json",
    "parse_datan_votes_csv",
    "parse_datan_votes_json",
    "parse_europarl_votes_csv",
    "parse_europarl_votes_json",
    "parse_parrainages_csv",
    "parse_parrainages_json",
    "parse_senat_scrutins_csv",
    "parse_senat_scrutins_json",
    "parse_vie_publique_html",
    "parse_vie_publique_rss",
]
