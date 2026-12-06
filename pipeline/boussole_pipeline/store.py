"""Local SQLite + FTS5 BM25 storage layer for ingested chunks and raw parliamentary votes."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3
from typing import Any, Iterable

from .schema import SourceChunk

_FTS_TOKEN_RE = re.compile(r"[0-9A-Za-zÀ-ÖØ-öø-ÿ]{2,}")


def _row_to_chunk(row: sqlite3.Row) -> SourceChunk:
    """Hydrate a SourceChunk dataclass from a SQLite `chunks` row."""
    return SourceChunk(
        chunk_id=row["chunk_id"],
        source_title=row["source_title"],
        source_type=row["source_type"],
        source_date=row["source_date"],
        text=row["text"],
        source_url=row["source_url"],
        archive_url=row["archive_url"],
        document_sha256=row["document_sha256"] or "",
        page_num=row["page_num"],
        char_start=row["char_start"] or 0,
        char_end=row["char_end"] or 0,
        candidate_id=row["candidate_id"],
        party_id=row["party_id"],
        scrutin_ref=row["scrutin_ref"],
    )


class PipelineStore:
    """Persistent SQLite store indexing documents, source chunks, and raw vote records."""

    def __init__(self, db_path: str | Path = ":memory:") -> None:
        self.db_path = str(db_path)
        if self.db_path != ":memory:":
            Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(self.db_path)
        self.conn.row_factory = sqlite3.Row
        self.fts_enabled = False
        self._init_schema()

    def __enter__(self) -> "PipelineStore":
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.close()

    def close(self) -> None:
        """Close the underlying SQLite connection."""
        self.conn.close()

    def _init_schema(self) -> None:
        """Create relational tables and optional FTS5 full-text index."""
        with self.conn:
            self.conn.execute(
                """
                CREATE TABLE IF NOT EXISTS documents (
                    document_sha256 TEXT PRIMARY KEY,
                    source_path TEXT,
                    source_title TEXT NOT NULL,
                    source_type TEXT NOT NULL,
                    source_date TEXT NOT NULL,
                    source_url TEXT,
                    archive_url TEXT,
                    candidate_id TEXT,
                    party_id TEXT,
                    ingested_at TEXT NOT NULL
                )
                """
            )
            self.conn.execute(
                """
                CREATE TABLE IF NOT EXISTS chunks (
                    chunk_id TEXT PRIMARY KEY,
                    document_sha256 TEXT NOT NULL,
                    source_title TEXT NOT NULL,
                    source_type TEXT NOT NULL,
                    source_date TEXT NOT NULL,
                    source_url TEXT,
                    archive_url TEXT,
                    page_num INTEGER,
                    char_start INTEGER NOT NULL DEFAULT 0,
                    char_end INTEGER NOT NULL DEFAULT 0,
                    candidate_id TEXT,
                    party_id TEXT,
                    scrutin_ref TEXT,
                    text TEXT NOT NULL
                )
                """
            )
            self.conn.execute(
                """
                CREATE TABLE IF NOT EXISTS votes_raw (
                    scrutin_ref TEXT NOT NULL,
                    chamber TEXT NOT NULL,
                    vote_date TEXT NOT NULL,
                    title TEXT NOT NULL,
                    candidate_id TEXT NOT NULL,
                    party_id TEXT,
                    vote_value TEXT NOT NULL,
                    attribution TEXT NOT NULL,
                    source_url TEXT,
                    payload_json TEXT NOT NULL,
                    PRIMARY KEY (scrutin_ref, candidate_id)
                )
                """
            )
            self.conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_chunks_cand_type ON chunks(candidate_id, source_type)"
            )

        try:
            with self.conn:
                self.conn.execute(
                    """
                    CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
                        chunk_id UNINDEXED,
                        source_title,
                        text
                    )
                    """
                )
            self.fts_enabled = True
        except sqlite3.OperationalError:
            # Some minimal SQLite builds omit FTS5; search_chunks falls back to LIKE.
            self.fts_enabled = False

    def upsert_document(
        self,
        *,
        document_sha256: str,
        source_path: str | None = None,
        source_title: str,
        source_type: str,
        source_date: str,
        source_url: str | None = None,
        archive_url: str | None = None,
        candidate_id: str | None = None,
        party_id: str | None = None,
    ) -> None:
        """Insert or update a source document metadata row."""
        ingested_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        with self.conn:
            self.conn.execute(
                """
                INSERT INTO documents (
                    document_sha256, source_path, source_title, source_type,
                    source_date, source_url, archive_url, candidate_id, party_id, ingested_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(document_sha256) DO UPDATE SET
                    source_path = excluded.source_path,
                    source_title = excluded.source_title,
                    source_type = excluded.source_type,
                    source_date = excluded.source_date,
                    source_url = excluded.source_url,
                    archive_url = excluded.archive_url,
                    candidate_id = excluded.candidate_id,
                    party_id = excluded.party_id,
                    ingested_at = excluded.ingested_at
                """,
                (
                    document_sha256,
                    source_path,
                    source_title,
                    source_type,
                    source_date,
                    source_url,
                    archive_url,
                    candidate_id,
                    party_id,
                    ingested_at,
                ),
            )

    def add_chunks(self, chunks: Iterable[SourceChunk]) -> int:
        """Persist a batch of SourceChunk instances and synchronize the FTS index."""
        chunk_list = list(chunks)
        if not chunk_list:
            return 0
        with self.conn:
            for chunk in chunk_list:
                self.conn.execute(
                    """
                    INSERT INTO chunks (
                        chunk_id, document_sha256, source_title, source_type, source_date,
                        source_url, archive_url, page_num, char_start, char_end,
                        candidate_id, party_id, scrutin_ref, text
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(chunk_id) DO UPDATE SET
                        document_sha256 = excluded.document_sha256,
                        source_title = excluded.source_title,
                        source_type = excluded.source_type,
                        source_date = excluded.source_date,
                        source_url = excluded.source_url,
                        archive_url = excluded.archive_url,
                        page_num = excluded.page_num,
                        char_start = excluded.char_start,
                        char_end = excluded.char_end,
                        candidate_id = excluded.candidate_id,
                        party_id = excluded.party_id,
                        scrutin_ref = excluded.scrutin_ref,
                        text = excluded.text
                    """,
                    (
                        chunk.chunk_id,
                        chunk.document_sha256,
                        chunk.source_title,
                        chunk.source_type,
                        chunk.source_date,
                        chunk.source_url,
                        chunk.archive_url,
                        chunk.page_num,
                        chunk.char_start,
                        chunk.char_end,
                        chunk.candidate_id,
                        chunk.party_id,
                        chunk.scrutin_ref,
                        chunk.text,
                    ),
                )
                if self.fts_enabled:
                    self.conn.execute(
                        "DELETE FROM chunks_fts WHERE chunk_id = ?", (chunk.chunk_id,)
                    )
                    self.conn.execute(
                        "INSERT INTO chunks_fts (chunk_id, source_title, text) VALUES (?, ?, ?)",
                        (chunk.chunk_id, chunk.source_title, chunk.text),
                    )
        return len(chunk_list)

    def get_chunk(self, chunk_id: str) -> SourceChunk | None:
        """Fetch a single SourceChunk by its primary ID."""
        row = self.conn.execute(
            "SELECT * FROM chunks WHERE chunk_id = ?", (chunk_id,)
        ).fetchone()
        return _row_to_chunk(row) if row else None

    def get_chunks_by_ids(self, chunk_ids: Iterable[str]) -> dict[str, SourceChunk]:
        """Fetch multiple SourceChunks mapped by `chunk_id`."""
        ids = list(chunk_ids)
        if not ids:
            return {}
        placeholders = ",".join("?" for _ in ids)
        rows = self.conn.execute(
            f"SELECT * FROM chunks WHERE chunk_id IN ({placeholders})", ids
        ).fetchall()
        return {row["chunk_id"]: _row_to_chunk(row) for row in rows}

    def list_chunks(
        self,
        *,
        candidate_id: str | None = None,
        source_types: Iterable[str] | None = None,
        limit: int = 100,
    ) -> list[SourceChunk]:
        """List chunks optionally filtered by candidate and source types."""
        clauses: list[str] = []
        params: list[Any] = []
        if candidate_id is not None:
            clauses.append("candidate_id = ?")
            params.append(candidate_id)
        if source_types:
            types_list = list(source_types)
            placeholders = ",".join("?" for _ in types_list)
            clauses.append(f"source_type IN ({placeholders})")
            params.extend(types_list)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.append(limit)
        rows = self.conn.execute(
            f"SELECT * FROM chunks {where_sql} ORDER BY source_date DESC, chunk_id ASC LIMIT ?",
            params,
        ).fetchall()
        return [_row_to_chunk(row) for row in rows]

    def search_chunks(
        self,
        query: str,
        *,
        candidate_id: str | None = None,
        source_types: Iterable[str] | None = None,
        limit: int = 8,
    ) -> list[SourceChunk]:
        """Retrieve relevant chunks ranked via FTS5 BM25 (or token LIKE fallback)."""
        tokens = list(dict.fromkeys(_FTS_TOKEN_RE.findall(query)))
        types_list = list(source_types) if source_types else []
        if not tokens:
            return self.list_chunks(
                candidate_id=candidate_id, source_types=types_list or None, limit=limit
            )

        if self.fts_enabled:
            # Build an OR query of sanitized tokens so partial keyword matches still surface.
            fts_query = " OR ".join(f'"{tok}"' for tok in tokens[:12])
            clauses = ["chunks_fts MATCH ?"]
            params: list[Any] = [fts_query]
            if candidate_id is not None:
                clauses.append("c.candidate_id = ?")
                params.append(candidate_id)
            if types_list:
                placeholders = ",".join("?" for _ in types_list)
                clauses.append(f"c.source_type IN ({placeholders})")
                params.extend(types_list)
            params.append(limit)
            sql = (
                "SELECT c.* FROM chunks_fts f "
                "JOIN chunks c ON c.chunk_id = f.chunk_id "
                f"WHERE {' AND '.join(clauses)} "
                "ORDER BY bm25(chunks_fts) ASC, c.source_date DESC LIMIT ?"
            )
            try:
                rows = self.conn.execute(sql, params).fetchall()
                if rows:
                    return [_row_to_chunk(r) for r in rows]
            except sqlite3.OperationalError:
                pass

        # LIKE fallback when FTS5 is unavailable or returns no match.
        clauses = []
        params = []
        if candidate_id is not None:
            clauses.append("candidate_id = ?")
            params.append(candidate_id)
        if types_list:
            placeholders = ",".join("?" for _ in types_list)
            clauses.append(f"source_type IN ({placeholders})")
            params.extend(types_list)

        like_parts = []
        for tok in tokens[:8]:
            like_parts.append("(text LIKE ? OR source_title LIKE ?)")
            pattern = f"%{tok}%"
            params.extend([pattern, pattern])
        if like_parts:
            clauses.append(f"({' OR '.join(like_parts)})")

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.append(limit)
        rows = self.conn.execute(
            f"SELECT * FROM chunks {where_sql} ORDER BY source_date DESC, chunk_id ASC LIMIT ?",
            params,
        ).fetchall()
        return [_row_to_chunk(row) for row in rows]

    def upsert_vote(
        self,
        *,
        scrutin_ref: str,
        chamber: str,
        vote_date: str,
        title: str,
        candidate_id: str,
        vote_value: str,
        attribution: str,
        party_id: str | None = None,
        source_url: str | None = None,
        payload: dict[str, Any] | None = None,
    ) -> None:
        """Persist a raw parliamentary vote record for deterministic claim verification."""
        payload_json = json.dumps(payload or {}, ensure_ascii=False)
        with self.conn:
            self.conn.execute(
                """
                INSERT INTO votes_raw (
                    scrutin_ref, chamber, vote_date, title, candidate_id,
                    party_id, vote_value, attribution, source_url, payload_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(scrutin_ref, candidate_id) DO UPDATE SET
                    chamber = excluded.chamber,
                    vote_date = excluded.vote_date,
                    title = excluded.title,
                    party_id = excluded.party_id,
                    vote_value = excluded.vote_value,
                    attribution = excluded.attribution,
                    source_url = excluded.source_url,
                    payload_json = excluded.payload_json
                """,
                (
                    scrutin_ref,
                    chamber,
                    vote_date,
                    title,
                    candidate_id,
                    party_id,
                    vote_value,
                    attribution,
                    source_url,
                    payload_json,
                ),
            )

    def get_vote(self, scrutin_ref: str, candidate_id: str | None = None) -> dict[str, Any] | None:
        """Fetch a normalized VoteRecord dict by `scrutin_ref` (and optional candidate)."""
        if candidate_id is not None:
            row = self.conn.execute(
                "SELECT * FROM votes_raw WHERE scrutin_ref = ? AND candidate_id = ?",
                (scrutin_ref, candidate_id),
            ).fetchone()
        else:
            row = self.conn.execute(
                "SELECT * FROM votes_raw WHERE scrutin_ref = ? LIMIT 1",
                (scrutin_ref,),
            ).fetchone()
        if not row:
            return None
        return {
            "chamber": row["chamber"],
            "scrutinRef": row["scrutin_ref"],
            "voteValue": row["vote_value"],
            "attribution": row["attribution"],
        }

    def get_votes_for_candidate(self, candidate_id: str) -> dict[str, dict[str, Any]]:
        """Return `{scrutin_ref: VoteRecord}` map for a candidate."""
        rows = self.conn.execute(
            "SELECT * FROM votes_raw WHERE candidate_id = ?", (candidate_id,)
        ).fetchall()
        return {
            row["scrutin_ref"]: {
                "chamber": row["chamber"],
                "scrutinRef": row["scrutin_ref"],
                "voteValue": row["vote_value"],
                "attribution": row["attribution"],
            }
            for row in rows
        }
