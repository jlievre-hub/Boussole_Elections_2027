"""Source ingestion utilities converting raw Markdown/HTML/PDF files into traceable chunks."""

from __future__ import annotations

from datetime import date
import hashlib
from html.parser import HTMLParser
from pathlib import Path
import re
from typing import Any
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener
import warnings

from .schema import SourceChunk, VALID_SOURCE_TYPES

MAX_HTTP_BYTES = 10 * 1024 * 1024  # 10 MiB safety cap on external HTTP fetches.
_DEFAULT_USER_AGENT = (
    "Boussole-Presidentielle-2027/0.2 "
    "(+https://github.com/jlievre-hub/Boussole_Elections_2027)"
)


class _HttpsOnlyRedirectHandler(HTTPRedirectHandler):
    """Reject HTTP downgrade redirects so HTTPS fetches cannot silently drop TLS."""

    def redirect_request(  # type: ignore[override]
        self,
        req: Request,
        fp: Any,
        code: int,
        msg: str,
        headers: Any,
        newurl: str,
    ) -> Request | None:
        parsed = urlparse(newurl)
        if parsed.scheme != "https" or not parsed.netloc:
            raise ValueError(f"Blocked insecure redirect to non-HTTPS URL: {newurl!r}")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def open_https_bounded(
    url: str,
    *,
    timeout: int = 20,
    max_bytes: int = MAX_HTTP_BYTES,
    user_agent: str = _DEFAULT_USER_AGENT,
) -> tuple[str, bytes]:
    """Fetch an HTTPS resource rejecting downgrade redirects and oversized payloads."""
    parsed = urlparse(url)
    if parsed.scheme != "https" or not parsed.netloc:
        raise ValueError(f"Expected a valid https:// URL, got: {url!r}")
    req = Request(url, headers={"User-Agent": user_agent})
    opener = build_opener(_HttpsOnlyRedirectHandler())
    with opener.open(req, timeout=timeout) as resp:  # nosec B310 - HTTPS & redirect guard enforced
        final_url = resp.geturl()
        if urlparse(final_url).scheme != "https":
            raise ValueError(f"Blocked non-HTTPS final URL after redirect: {final_url!r}")
        data = resp.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise ValueError(f"HTTP response exceeded {max_bytes} byte limit for {url!r}")
    return final_url, data

_HEADER_RE = re.compile(
    r"^##\s+\[(?P<type>[a-z_]+)\]\s+(?P<title>.+?)(?:\s+\((?P<date>\d{4}-\d{2}-\d{2})\))?\s*$"
)
_META_LINE_RE = re.compile(
    r"^(?:<!--\s*)?(?P<key>url|source_url|archive_url|candidate|candidate_id|party|party_id|scrutin|scrutin_ref)\s*:\s*(?P<val>.+?)(?:\s*-->)?$",
    re.IGNORECASE,
)
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?…])\s+(?=[A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ«\"0-9])")


def build_wayback_save_url(url: str) -> str:
    """Build the Wayback Machine Save Page Now endpoint for an HTTPS source URL."""
    parsed = urlparse(url)
    if parsed.scheme != "https" or not parsed.netloc:
        raise ValueError(f"Expected a valid https:// URL for archiving, got: {url!r}")
    return f"https://web.archive.org/save/{url}"


def archive_url_wayback(url: str, timeout: int = 15) -> str:
    """Optionally submit a source URL to Wayback Machine (network call, never used in tests)."""
    save_url = build_wayback_save_url(url)
    final_url, _ = open_https_bounded(save_url, timeout=timeout, max_bytes=MAX_HTTP_BYTES)
    return final_url if final_url.startswith("https://web.archive.org/web/") else save_url


def _validate_source_date(raw_date: str | None, context: str, strict_dates: bool) -> str:
    """Enforce explicit YYYY-MM-DD provenance dates rather than silently fabricating one."""
    if raw_date:
        try:
            date.fromisoformat(raw_date)
            return raw_date
        except ValueError as exc:
            raise ValueError(f"{context}: invalid ISO date '{raw_date}'.") from exc

    msg = f"{context}: missing mandatory source date (YYYY-MM-DD)."
    if strict_dates:
        raise ValueError(msg)
    warnings.warn(msg, UserWarning, stacklevel=2)
    return ""


def chunk_text_sentences(
    text: str,
    max_chars: int = 800,
    overlap_chars: int = 120,
) -> list[tuple[str, int, int]]:
    """Split `text` into sentence-aware overlapping chunks without cutting mid-word.

    Returns:
        List of `(chunk_text, char_start, char_end)` tuples relative to `text`.
    """
    if max_chars <= 0:
        raise ValueError("max_chars must be positive.")
    overlap_chars = max(0, min(overlap_chars, max_chars // 2))

    stripped = text.strip()
    if not stripped:
        return []

    if len(text) <= max_chars:
        lead_ws = len(text) - len(text.lstrip())
        trail_ws = len(text.rstrip())
        return [(text[lead_ws:trail_ws], lead_ws, trail_ws)]

    # Build atomic spans (sentences, falling back to word boundaries if a sentence > max_chars).
    spans: list[tuple[int, int]] = []
    pos = 0
    for para_match in re.finditer(r"[^\n]+(?:\n(?!\n)[^\n]+)*", text):
        para_start, para_end = para_match.span()
        para_text = text[para_start:para_end]
        sent_pos = 0
        for split_match in _SENTENCE_SPLIT_RE.finditer(para_text):
            s_end = split_match.start()
            _append_bounded_spans(text, para_start + sent_pos, para_start + s_end, max_chars, spans)
            sent_pos = split_match.end()
        _append_bounded_spans(text, para_start + sent_pos, para_end, max_chars, spans)
        pos = para_end
    _ = pos

    if not spans:
        return []

    chunks: list[tuple[str, int, int]] = []
    idx = 0
    while idx < len(spans):
        start_char = spans[idx][0]
        end_idx = idx
        while end_idx + 1 < len(spans) and (spans[end_idx + 1][1] - start_char) <= max_chars:
            end_idx += 1
        end_char = spans[end_idx][1]
        slice_text = text[start_char:end_char].strip()
        if slice_text:
            chunks.append((slice_text, start_char, end_char))

        if end_idx >= len(spans) - 1:
            break

        # Walk backward from end_idx to carry up to `overlap_chars` of sentence context.
        next_idx = end_idx + 1
        if overlap_chars > 0:
            overlap_start = next_idx
            while overlap_start - 1 > idx and (end_char - spans[overlap_start - 1][0]) <= overlap_chars:
                overlap_start -= 1
            if overlap_start <= end_idx:
                next_idx = overlap_start
        idx = next_idx

    return chunks


def _append_bounded_spans(
    text: str,
    start: int,
    end: int,
    max_chars: int,
    out: list[tuple[int, int]],
) -> None:
    """Append span `(start, end)`, splitting at whitespace if longer than `max_chars`."""
    while start < end and text[start].isspace():
        start += 1
    while end > start and text[end - 1].isspace():
        end -= 1
    if start >= end:
        return
    if end - start <= max_chars:
        out.append((start, end))
        return

    cursor = start
    while cursor < end:
        limit = min(end, cursor + max_chars)
        if limit < end:
            ws = text.rfind(" ", cursor, limit + 1)
            if ws > cursor:
                limit = ws
        seg_start = cursor
        seg_end = limit
        while seg_start < seg_end and text[seg_start].isspace():
            seg_start += 1
        while seg_end > seg_start and text[seg_end - 1].isspace():
            seg_end -= 1
        if seg_end > seg_start:
            out.append((seg_start, seg_end))
        cursor = limit + 1 if limit < end and text[limit].isspace() else limit


def ingest_markdown_file(
    file_path: str | Path,
    max_chars: int = 800,
    overlap_chars: int = 120,
    strict_dates: bool = True,
    default_source_date: str | None = None,
    candidate_id: str | None = None,
    party_id: str | None = None,
    source_url: str | None = None,
    archive_url: str | None = None,
) -> list[SourceChunk]:
    """Parse a structured Markdown/text document into traceable SourceChunk objects.

    Sections starting with `## [program|vote|interview|bill|official_response] Title (YYYY-MM-DD)`
    attach explicit provenance metadata to every chunk produced from that section.
    Optional per-section metadata lines (`url:`, `archive_url:`, `candidate:`,
    `party:`, `scrutin:`) immediately following the header are also captured.
    """
    path = Path(file_path)
    raw_bytes = path.read_bytes()
    doc_sha256 = hashlib.sha256(raw_bytes).hexdigest()
    content = raw_bytes.decode("utf-8")

    current_title = path.stem
    current_type = "program"
    current_date: str | None = default_source_date
    current_meta: dict[str, str | None] = {
        "source_url": source_url,
        "archive_url": archive_url,
        "candidate_id": candidate_id,
        "party_id": party_id,
        "scrutin_ref": None,
    }
    buffer: list[str] = []
    sections: list[dict[str, Any]] = []

    def _flush_section() -> None:
        text = "\n".join(buffer).strip()
        if not text:
            return
        validated_date = _validate_source_date(
            current_date, f"{path.name} ({current_title})", strict_dates=strict_dates
        )
        sections.append(
            {
                "title": current_title,
                "type": current_type,
                "date": validated_date,
                "text": text,
                **current_meta,
            }
        )

    for raw_line in content.splitlines():
        match = _HEADER_RE.match(raw_line.strip())
        if match:
            _flush_section()
            buffer = []
            parsed_type = match.group("type")
            current_type = parsed_type if parsed_type in VALID_SOURCE_TYPES else "program"
            current_title = match.group("title").strip()
            current_date = match.group("date") or default_source_date
            current_meta = {
                "source_url": source_url,
                "archive_url": archive_url,
                "candidate_id": candidate_id,
                "party_id": party_id,
                "scrutin_ref": None,
            }
            continue

        # Capture optional metadata lines immediately after section header before body text.
        if not buffer:
            meta_match = _META_LINE_RE.match(raw_line.strip())
            if meta_match:
                key = meta_match.group("key").lower()
                val = meta_match.group("val").strip()
                if key in ("url", "source_url"):
                    current_meta["source_url"] = val
                elif key == "archive_url":
                    current_meta["archive_url"] = val
                elif key in ("candidate", "candidate_id"):
                    current_meta["candidate_id"] = val
                elif key in ("party", "party_id"):
                    current_meta["party_id"] = val
                elif key in ("scrutin", "scrutin_ref"):
                    current_meta["scrutin_ref"] = val
                continue

        buffer.append(raw_line)

    _flush_section()

    chunks: list[SourceChunk] = []
    counter = 1
    for sec in sections:
        for slice_text, c_start, c_end in chunk_text_sentences(
            sec["text"], max_chars=max_chars, overlap_chars=overlap_chars
        ):
            chunks.append(
                SourceChunk(
                    chunk_id=f"{path.stem}_c{counter}",
                    source_title=sec["title"],
                    source_type=sec["type"],
                    source_date=sec["date"],
                    text=slice_text,
                    source_url=sec["source_url"],
                    archive_url=sec["archive_url"],
                    document_sha256=doc_sha256,
                    page_num=None,
                    char_start=c_start,
                    char_end=c_end,
                    candidate_id=sec["candidate_id"],
                    party_id=sec["party_id"],
                    scrutin_ref=sec["scrutin_ref"],
                )
            )
            counter += 1

    return chunks


class _ReadableHTMLParser(HTMLParser):
    """Minimal stdlib HTML-to-text extractor skipping boilerplate tags."""

    _SKIP_TAGS = {"script", "style", "noscript", "nav", "footer", "header", "aside"}
    _BLOCK_TAGS = {"p", "div", "section", "article", "li", "h1", "h2", "h3", "h4", "br", "tr"}

    def __init__(self) -> None:
        super().__init__()
        self._skip_depth = 0
        self._in_title = False
        self.title_parts: list[str] = []
        self.text_parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        del attrs
        lower = tag.lower()
        if lower in self._SKIP_TAGS:
            self._skip_depth += 1
        elif lower == "title":
            self._in_title = True
        elif lower in self._BLOCK_TAGS and self._skip_depth == 0:
            self.text_parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        lower = tag.lower()
        if lower in self._SKIP_TAGS and self._skip_depth > 0:
            self._skip_depth -= 1
        elif lower == "title":
            self._in_title = False
        elif lower in self._BLOCK_TAGS and self._skip_depth == 0:
            self.text_parts.append("\n")

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title_parts.append(data)
        elif self._skip_depth == 0:
            self.text_parts.append(data)


def ingest_html_text(
    html_text: str,
    *,
    source_id: str,
    source_title: str | None = None,
    source_type: str = "program",
    source_date: str | None = None,
    source_url: str | None = None,
    archive_url: str | None = None,
    candidate_id: str | None = None,
    party_id: str | None = None,
    max_chars: int = 800,
    overlap_chars: int = 120,
    strict_dates: bool = True,
) -> list[SourceChunk]:
    """Extract clean readable text from HTML using `trafilatura` or stdlib HTMLParser."""
    if source_type not in VALID_SOURCE_TYPES:
        raise ValueError(f"Invalid source_type: {source_type!r}")
    validated_date = _validate_source_date(
        source_date, f"HTML source '{source_id}'", strict_dates=strict_dates
    )
    doc_sha256 = hashlib.sha256(html_text.encode("utf-8")).hexdigest()

    parser = _ReadableHTMLParser()
    parser.feed(html_text)
    extracted_title = "".join(parser.title_parts).strip()
    resolved_title = source_title or extracted_title or source_id

    extracted_body: str | None = None
    try:
        import trafilatura  # type: ignore[import-not-found]

        extracted_body = trafilatura.extract(html_text)
    except ImportError:
        extracted_body = None

    if not extracted_body:
        raw_joined = "".join(parser.text_parts)
        extracted_body = re.sub(r"\n{3,}", "\n\n", raw_joined)
        extracted_body = re.sub(r"[ \t]+", " ", extracted_body).strip()

    chunks: list[SourceChunk] = []
    for idx, (slice_text, c_start, c_end) in enumerate(
        chunk_text_sentences(extracted_body, max_chars=max_chars, overlap_chars=overlap_chars),
        start=1,
    ):
        chunks.append(
            SourceChunk(
                chunk_id=f"{source_id}_c{idx}",
                source_title=resolved_title,
                source_type=source_type,
                source_date=validated_date,
                text=slice_text,
                source_url=source_url,
                archive_url=archive_url,
                document_sha256=doc_sha256,
                page_num=None,
                char_start=c_start,
                char_end=c_end,
                candidate_id=candidate_id,
                party_id=party_id,
            )
        )
    return chunks


def ingest_html_file(file_path: str | Path, **kwargs: Any) -> list[SourceChunk]:
    """Load an HTML file from disk and convert it into traceable SourceChunk objects."""
    path = Path(file_path)
    html_text = path.read_text(encoding="utf-8")
    kwargs.setdefault("source_id", path.stem)
    return ingest_html_text(html_text, **kwargs)


def ingest_pdf_file(
    file_path: str | Path,
    *,
    source_title: str | None = None,
    source_type: str = "program",
    source_date: str | None = None,
    source_url: str | None = None,
    archive_url: str | None = None,
    candidate_id: str | None = None,
    party_id: str | None = None,
    max_chars: int = 800,
    overlap_chars: int = 120,
    strict_dates: bool = True,
) -> list[SourceChunk]:
    """Extract per-page chunks from a PDF file using optional `pymupdf` (`fitz`)."""
    if source_type not in VALID_SOURCE_TYPES:
        raise ValueError(f"Invalid source_type: {source_type!r}")
    path = Path(file_path)
    validated_date = _validate_source_date(
        source_date, f"PDF source '{path.name}'", strict_dates=strict_dates
    )

    try:
        import fitz  # type: ignore[import-not-found]
    except ImportError as exc:
        raise RuntimeError(
            "PDF ingestion requires optional dependency 'pymupdf' (pip install pymupdf)."
        ) from exc

    raw_bytes = path.read_bytes()
    doc_sha256 = hashlib.sha256(raw_bytes).hexdigest()
    resolved_title = source_title or path.stem

    chunks: list[SourceChunk] = []
    counter = 1
    with fitz.open(path) as doc:
        for page_idx, page in enumerate(doc, start=1):
            page_text = page.get_text("text") or ""
            for slice_text, c_start, c_end in chunk_text_sentences(
                page_text, max_chars=max_chars, overlap_chars=overlap_chars
            ):
                chunks.append(
                    SourceChunk(
                        chunk_id=f"{path.stem}_p{page_idx}_c{counter}",
                        source_title=resolved_title,
                        source_type=source_type,
                        source_date=validated_date,
                        text=slice_text,
                        source_url=source_url,
                        archive_url=archive_url,
                        document_sha256=doc_sha256,
                        page_num=page_idx,
                        char_start=c_start,
                        char_end=c_end,
                        candidate_id=candidate_id,
                        party_id=party_id,
                    )
                )
                counter += 1
    return chunks


def ingest_file(file_path: str | Path, **kwargs: Any) -> list[SourceChunk]:
    """Dispatch ingestion by file extension (`.md`, `.txt`, `.html`, `.htm`, `.pdf`)."""
    path = Path(file_path)
    suffix = path.suffix.lower()
    if suffix in (".md", ".txt"):
        return ingest_markdown_file(path, **kwargs)
    if suffix in (".html", ".htm"):
        return ingest_html_file(path, **kwargs)
    if suffix == ".pdf":
        return ingest_pdf_file(path, **kwargs)
    raise ValueError(f"Unsupported source extension '{suffix}' for {path}.")
