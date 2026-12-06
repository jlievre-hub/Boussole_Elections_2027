"""Stratified hybrid retrieval separating campaign promises from public practices."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from .schema import SourceChunk
from .store import PipelineStore

PROGRAM_SOURCE_TYPES: tuple[str, ...] = ("program", "official_response")
PRACTICE_SOURCE_TYPES: tuple[str, ...] = ("vote", "bill", "interview")


@dataclass(frozen=True)
class StratifiedRetrievalResult:
    """Balanced retrieval bucket keeping promise and practice sources separated."""

    dilemma_id: str
    query: str
    program_chunks: list[SourceChunk]
    practice_chunks: list[SourceChunk]

    @property
    def all_chunks(self) -> list[SourceChunk]:
        """Return combined deduplicated list preserving program-then-practice order."""
        seen: set[str] = set()
        merged: list[SourceChunk] = []
        for chunk in (*self.program_chunks, *self.practice_chunks):
            if chunk.chunk_id not in seen:
                seen.add(chunk.chunk_id)
                merged.append(chunk)
        return merged


def build_dilemma_query(dilemma: dict[str, Any]) -> str:
    """Construct a keyword-rich query string from a Dilemma registry entry."""
    parts: list[str] = []
    for key in ("themeLabel", "title", "context"):
        val = dilemma.get(key)
        if isinstance(val, str) and val.strip():
            parts.append(val.strip())
    for opt in dilemma.get("options", []):
        if isinstance(opt, dict) and isinstance(opt.get("label"), str):
            parts.append(opt["label"].strip())
    return " ".join(parts)


def retrieve_stratified(
    store: PipelineStore,
    query: str,
    *,
    dilemma_id: str = "",
    candidate_id: str | None = None,
    k_program: int = 4,
    k_practice: int = 4,
) -> StratifiedRetrievalResult:
    """Retrieve top-k program chunks independently from top-k practice chunks.

    Stratification guarantees that long campaign manifestos never crowd out
    shorter parliamentary roll-call votes or vice versa.
    """
    program_chunks = store.search_chunks(
        query,
        candidate_id=candidate_id,
        source_types=PROGRAM_SOURCE_TYPES,
        limit=k_program,
    )
    practice_chunks = store.search_chunks(
        query,
        candidate_id=candidate_id,
        source_types=PRACTICE_SOURCE_TYPES,
        limit=k_practice,
    )
    return StratifiedRetrievalResult(
        dilemma_id=dilemma_id,
        query=query,
        program_chunks=program_chunks,
        practice_chunks=practice_chunks,
    )
