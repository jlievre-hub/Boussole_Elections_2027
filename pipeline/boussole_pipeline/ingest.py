"""Source ingestion utilities converting raw Markdown/text files into traceable chunks."""

from __future__ import annotations

from pathlib import Path
import re

from .schema import SourceChunk, VALID_SOURCE_TYPES

_HEADER_RE = re.compile(
    r"^##\s+\[(?P<type>[a-z]+)\]\s+(?P<title>.+?)\s+\((?P<date>\d{4}-\d{2}-\d{2})\)\s*$"
)


def ingest_markdown_file(file_path: str | Path, max_chars: int = 800) -> list[SourceChunk]:
    """Parse a structured Markdown/text document into traceable SourceChunk objects.

    Sections starting with `## [program|vote|interview|bill] Title (YYYY-MM-DD)`
    attach explicit provenance metadata to every chunk produced from that section.
    """
    path = Path(file_path)
    content = path.read_text(encoding="utf-8")

    current_title = path.stem
    current_type = "program"
    current_date = "2026-01-01"
    buffer: list[str] = []
    sections: list[tuple[str, str, str, str]] = []

    for raw_line in content.splitlines():
        match = _HEADER_RE.match(raw_line.strip())
        if match:
            if buffer:
                text = "\n".join(buffer).strip()
                if text:
                    sections.append((current_title, current_type, current_date, text))
                buffer = []
            parsed_type = match.group("type")
            current_type = parsed_type if parsed_type in VALID_SOURCE_TYPES else "program"
            current_title = match.group("title").strip()
            current_date = match.group("date")
        else:
            buffer.append(raw_line)

    if buffer:
        text = "\n".join(buffer).strip()
        if text:
            sections.append((current_title, current_type, current_date, text))

    chunks: list[SourceChunk] = []
    counter = 1
    for title, s_type, s_date, body in sections:
        start = 0
        while start < len(body):
            slice_text = body[start : start + max_chars].strip()
            if slice_text:
                chunks.append(
                    SourceChunk(
                        chunk_id=f"{path.stem}_c{counter}",
                        source_title=title,
                        source_type=s_type,
                        source_date=s_date,
                        text=slice_text,
                    )
                )
                counter += 1
            start += max_chars

    return chunks
