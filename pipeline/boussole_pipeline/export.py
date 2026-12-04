"""Compiles human-approved review drafts into the frontend static JSON dataset."""

from __future__ import annotations

import argparse
import copy
import json
from pathlib import Path
from typing import Any

from .schema import validate_dataset_dict


def merge_approved_drafts(
    base_dataset: dict[str, Any],
    draft_paths: list[Path],
) -> dict[str, Any]:
    """Merge only drafts marked `approved: true` into a copy of base_dataset.

    Unapproved drafts are skipped so unverified LLM output can never reach the UI.
    """
    updated = copy.deepcopy(base_dataset)
    candidates_by_id = {c["id"]: c for c in updated.get("candidates", []) if isinstance(c, dict)}

    for path in draft_paths:
        draft = json.loads(path.read_text(encoding="utf-8"))
        if not draft.get("approved", False):
            continue
        c_id = draft.get("candidateId")
        d_id = draft.get("dilemmaId")
        position = draft.get("position")
        if c_id in candidates_by_id and isinstance(d_id, str) and isinstance(position, dict):
            candidates_by_id[c_id].setdefault("positions", {})[d_id] = position

    return updated


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint to compile approved drafts into a validated output dataset."""
    parser = argparse.ArgumentParser(description="Export approved drafts into frontend JSON.")
    parser.add_argument("--base", required=True, help="Base election JSON dataset.")
    parser.add_argument("--drafts-dir", required=True, help="Directory containing *.json drafts.")
    parser.add_argument("--out", required=True, help="Destination JSON file.")
    args = parser.parse_args(argv)

    base = json.loads(Path(args.base).read_text(encoding="utf-8"))
    drafts = sorted(Path(args.drafts_dir).glob("*.json"))
    merged = merge_approved_drafts(base, drafts)

    errors = validate_dataset_dict(merged)
    if errors:
        raise ValueError(f"Merged dataset failed validation: {errors[0]}")

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(merged, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Exported validated dataset to {out_path}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
