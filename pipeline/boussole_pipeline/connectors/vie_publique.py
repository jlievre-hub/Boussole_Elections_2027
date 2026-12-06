"""Vie-publique.fr RSS/XML and HTML parsers for official declarations and programs."""

from __future__ import annotations

from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
import re
from typing import Any
import xml.etree.ElementTree as ET

from . import (
    DEFAULT_WINDOW_END,
    DEFAULT_WINDOW_START,
    _safe_https_url,
    fetch_https_text,
    is_in_mandate_window,
    normalize_iso_date,
)

_TAG_RE = re.compile(r"<[^>]+>")
_WS_RE = re.compile(r"\s+")


def _strip_html(raw: str) -> str:
    """Remove HTML tags and collapse whitespace cleanly."""
    return _WS_RE.sub(" ", _TAG_RE.sub(" ", raw or "")).strip()


def _parse_pub_date(raw: str | None) -> str | None:
    """Convert RFC-2822 or ISO RSS timestamps into `YYYY-MM-DD`."""
    if not raw:
        return None
    iso = normalize_iso_date(raw)
    if iso:
        return iso
    try:
        dt = parsedate_to_datetime(raw.strip())
        return dt.date().isoformat()
    except (TypeError, ValueError):
        return None


def parse_vie_publique_rss(
    xml_text: str,
    *,
    source_type: str = "interview",
    window_start: str = DEFAULT_WINDOW_START,
    window_end: str = DEFAULT_WINDOW_END,
) -> list[dict[str, Any]]:
    """Parse a Vie-publique.fr RSS/Atom XML feed into normalized SourcedClaim payloads."""
    root = ET.fromstring(xml_text)
    claims: list[dict[str, Any]] = []

    for item in root.findall(".//item"):
        title = (item.findtext("title") or "").strip()
        link = _safe_https_url(item.findtext("link"))
        pub_date = _parse_pub_date(item.findtext("pubDate"))
        desc = _strip_html(item.findtext("description") or "")

        if not title or not is_in_mandate_window(pub_date, window_start, window_end):
            continue

        claim: dict[str, Any] = {
            "summary": desc[:280] if desc else title,
            "quote": desc or title,
            "sourceTitle": f"Vie-publique.fr · {title}",
            "sourceType": source_type,
            "sourceDate": pub_date,
        }
        if link:
            claim["sourceUrl"] = link
        claims.append(claim)

    return claims


class _ViePubliqueHTMLParser(HTMLParser):
    """Extract main title, publication date meta, and paragraph text from Vie-publique HTML."""

    def __init__(self) -> None:
        super().__init__()
        self._in_title = False
        self._in_p = False
        self._skip = 0
        self.title_parts: list[str] = []
        self.paragraphs: list[str] = []
        self.current_p: list[str] = []
        self.meta_date: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        lower = tag.lower()
        attr_map = dict(attrs)
        if lower in ("script", "style", "nav", "footer"):
            self._skip += 1
        elif lower == "title":
            self._in_title = True
        elif lower == "p" and self._skip == 0:
            self._in_p = True
            self.current_p = []
        elif lower in ("meta", "time"):
            dt = attr_map.get("datetime") or attr_map.get("content")
            prop = (attr_map.get("property") or attr_map.get("name") or "").lower()
            if dt and (lower == "time" or "date" in prop or "published" in prop):
                norm = normalize_iso_date(dt)
                if norm and not self.meta_date:
                    self.meta_date = norm

    def handle_endtag(self, tag: str) -> None:
        lower = tag.lower()
        if lower in ("script", "style", "nav", "footer") and self._skip > 0:
            self._skip -= 1
        elif lower == "title":
            self._in_title = False
        elif lower == "p" and self._in_p:
            self._in_p = False
            joined = _WS_RE.sub(" ", "".join(self.current_p)).strip()
            if joined:
                self.paragraphs.append(joined)

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title_parts.append(data)
        elif self._in_p and self._skip == 0:
            self.current_p.append(data)


def parse_vie_publique_html(
    html_text: str,
    *,
    url: str = "",
    source_type: str = "interview",
    fallback_date: str | None = None,
    window_start: str = DEFAULT_WINDOW_START,
    window_end: str = DEFAULT_WINDOW_END,
) -> dict[str, Any] | None:
    """Parse a Vie-publique.fr declaration/speech HTML page into a SourcedClaim."""
    parser = _ViePubliqueHTMLParser()
    parser.feed(html_text)
    iso_date = parser.meta_date or normalize_iso_date(fallback_date)
    if not is_in_mandate_window(iso_date, window_start, window_end):
        return None

    title = _WS_RE.sub(" ", "".join(parser.title_parts)).strip() or "Déclaration Vie-publique.fr"
    quote = parser.paragraphs[0] if parser.paragraphs else title
    claim: dict[str, Any] = {
        "summary": quote[:280],
        "quote": quote,
        "sourceTitle": f"Vie-publique.fr · {title}",
        "sourceType": source_type,
        "sourceDate": iso_date,
    }
    safe_url = _safe_https_url(url)
    if safe_url:
        claim["sourceUrl"] = safe_url
    return claim


def fetch_vie_publique_feed(url: str, **kwargs: Any) -> list[dict[str, Any]]:
    """Fetch and parse a Vie-publique.fr RSS XML feed over HTTPS."""
    return parse_vie_publique_rss(fetch_https_text(url), **kwargs)
