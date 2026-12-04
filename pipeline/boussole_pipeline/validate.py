"""CLI validator checking any election JSON file against the frontend schema."""

from __future__ import annotations

import json
from pathlib import Path
import sys

from .schema import validate_dataset_dict


def validate_file(path: str | Path) -> list[str]:
    """Load and validate a JSON dataset file, returning a list of error messages."""
    target = Path(path)
    if not target.exists():
        return [f"File not found: {target}"]
    try:
        payload = json.loads(target.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        return [f"Invalid JSON in {target}: {exc}"]
    return validate_dataset_dict(payload)


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint returning exit code 0 on valid dataset or 1 on errors."""
    args = argv if argv is not None else sys.argv[1:]
    if len(args) != 1:
        print("Usage: python3 -m boussole_pipeline.validate <dataset.json>", file=sys.stderr)
        return 2

    errors = validate_file(args[0])
    if errors:
        print(f"Validation failed with {len(errors)} error(s):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(f"Validation OK: {args[0]} is compatible with Boussole 2027 schema.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
