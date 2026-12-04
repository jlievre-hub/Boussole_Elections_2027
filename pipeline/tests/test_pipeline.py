"""Unit tests for the Boussole 2027 offline RAG pipeline."""

from __future__ import annotations

import json
from pathlib import Path
import tempfile
import unittest

from boussole_pipeline.export import merge_approved_drafts
from boussole_pipeline.extract import extract_mock
from boussole_pipeline.ingest import ingest_markdown_file
from boussole_pipeline.schema import validate_dataset_dict
from boussole_pipeline.validate import validate_file

PIPELINE_DIR = Path(__file__).resolve().parent.parent
SAMPLE_MD = PIPELINE_DIR / "samples" / "sample_source.md"
FRONTEND_DATASET = PIPELINE_DIR.parent / "web" / "src" / "data" / "election-2027.json"


class PipelineTests(unittest.TestCase):
    """Verify ingestion, deterministic mock extraction, validation, and export."""

    def test_ingest_markdown_extracts_provenance(self) -> None:
        chunks = ingest_markdown_file(SAMPLE_MD)
        self.assertEqual(len(chunks), 2)
        self.assertEqual(chunks[0].source_type, "program")
        self.assertEqual(chunks[0].source_date, "2026-10-12")
        self.assertEqual(chunks[1].source_type, "vote")

    def test_extract_mock_requires_human_approval(self) -> None:
        chunks = ingest_markdown_file(SAMPLE_MD)
        draft = extract_mock("central-ref", "d1", chunks)
        self.assertFalse(draft["approved"])
        self.assertEqual(draft["position"]["dilemmaId"], "d1")
        self.assertEqual(draft["position"]["promise"]["sourceType"], "program")
        self.assertEqual(draft["position"]["practice"]["sourceType"], "vote")

    def test_validate_frontend_dataset_passes(self) -> None:
        errors = validate_file(FRONTEND_DATASET)
        self.assertEqual(errors, [])

    def test_validate_rejects_invalid_unaddressed_primary_option(self) -> None:
        data = json.loads(FRONTEND_DATASET.read_text(encoding="utf-8"))
        data["candidates"][0]["positions"]["d1"]["consistency"] = "unaddressed"
        # primaryOptionId is still non-null, which must fail validation
        errors = validate_dataset_dict(data)
        self.assertTrue(len(errors) > 0)

    def test_merge_approved_drafts_ignores_unapproved(self) -> None:
        base = json.loads(FRONTEND_DATASET.read_text(encoding="utf-8"))
        chunks = ingest_markdown_file(SAMPLE_MD)
        draft = extract_mock("central-ref", "d1", chunks)

        with tempfile.TemporaryDirectory() as tmp:
            unapproved_path = Path(tmp) / "unapproved.json"
            unapproved_path.write_text(json.dumps(draft), encoding="utf-8")

            merged_skip = merge_approved_drafts(base, [unapproved_path])
            self.assertEqual(merged_skip, base)

            draft["approved"] = True
            draft["position"]["promise"]["summary"] = "Updated approved summary"
            approved_path = Path(tmp) / "approved.json"
            approved_path.write_text(json.dumps(draft), encoding="utf-8")

            merged_apply = merge_approved_drafts(base, [approved_path])
            central = next(c for c in merged_apply["candidates"] if c["id"] == "central-ref")
            self.assertEqual(
                central["positions"]["d1"]["promise"]["summary"],
                "Updated approved summary",
            )
            self.assertEqual(validate_dataset_dict(merged_apply), [])


if __name__ == "__main__":
    unittest.main()
