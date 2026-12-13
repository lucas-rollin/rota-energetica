"""CLI command to register downloaded raw data files into data/manifest.json."""

from __future__ import annotations

import argparse
import glob
import sys
from collections.abc import Sequence
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from pipeline.config import find_repo_root
from pipeline.inspector import compute_sha256, inspect_file
from pipeline.models import Entry, Manifest, SourcesCatalog


def configure_register_parser(parser: argparse.ArgumentParser) -> None:
    """Attach 'register' CLI arguments to an ArgumentParser or subparser."""
    parser.add_argument(
        "-s",
        "--source",
        dest="source_id",
        required=True,
        help="Source ID defined in docs/fontes.md (e.g. P01, P06).",
    )
    parser.add_argument(
        "-u",
        "--origin-url",
        "--source-page-url",
        dest="origin_url",
        required=True,
        help="URL of the source page or data download.",
    )
    parser.add_argument(
        "-f",
        "--file",
        dest="specified_file",
        help="Path or glob pattern of raw file(s) to register.",
    )
    parser.add_argument(
        "files",
        nargs="*",
        help="Additional file paths or glob patterns to register.",
    )
    parser.add_argument(
        "-a",
        "--acquisition",
        choices=["manual", "auto"],
        default="manual",
        help="Method of acquisition ('manual' or 'auto', default: 'manual').",
    )
    parser.add_argument(
        "-d",
        "--retrieved-at",
        default=datetime.now(ZoneInfo("America/Sao_Paulo")).date().isoformat(),
        help="Download date formatted as YYYY-MM-DD (default: today).",
    )
    parser.add_argument(
        "-n",
        "--notes",
        default=None,
        help="Optional note describing the file or dataset.",
    )
    parser.add_argument(
        "-m",
        "--manifest",
        dest="manifest_path",
        default=None,
        help="Path to manifest.json (default: <repo_root>/data/manifest.json).",
    )
    parser.add_argument(
        "--root",
        dest="root_dir",
        type=Path,
        default=None,
        help="Root directory to resolve relative manifest file paths (default: <repo_root>).",
    )
    parser.add_argument(
        "--prune-missing",
        action="store_true",
        help="Remove manifest entries for the given --source whose files no longer exist on disk.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Inspect files and print entries without saving to manifest.json.",
    )


def parse_args(args: Sequence[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="pipeline.register",
        description="Register downloaded raw data files in data/manifest.json.",
    )
    configure_register_parser(parser)
    return parser.parse_args(args)


def resolve_file_paths(file_inputs: list[str], repo_root: Path) -> list[Path]:
    """Resolve file arguments and glob patterns to concrete existing paths."""
    resolved_paths: list[Path] = []
    for pattern in file_inputs:
        matched = glob.glob(pattern)
        if not matched:
            # Check relative to repo_root as well
            pattern_from_root = str(repo_root / pattern)
            matched = glob.glob(pattern_from_root)

        if matched:
            for m in matched:
                path = Path(m).resolve()
                if path.is_file() and path not in resolved_paths:
                    resolved_paths.append(path)
        else:
            candidate = Path(pattern)
            if not candidate.is_file():
                candidate = repo_root / pattern
            path = candidate.resolve()
            if path.is_file() and path not in resolved_paths:
                resolved_paths.append(path)
            else:
                print(
                    f"Warning: File or pattern not found: '{pattern}'", file=sys.stderr
                )

    return sorted(resolved_paths)


def run_register(parsed: argparse.Namespace) -> int:
    """Execute the register workflow from parsed CLI arguments."""
    repo_root = (
        Path(parsed.root_dir).resolve()
        if getattr(parsed, "root_dir", None)
        else find_repo_root()
    )

    manifest_path = (
        Path(parsed.manifest_path).resolve()
        if parsed.manifest_path
        else (repo_root / "data" / "manifest.json")
    )

    # Collect all input files
    raw_file_inputs = []
    if parsed.specified_file:
        raw_file_inputs.append(parsed.specified_file)
    raw_file_inputs.extend(parsed.files)

    if not raw_file_inputs:
        print(
            "Error: No files specified to register. Use --file or pass files as arguments.",
            file=sys.stderr,
        )
        return 1

    file_paths = resolve_file_paths(raw_file_inputs, repo_root)
    if not file_paths:
        print("Error: None of the specified files exist.", file=sys.stderr)
        return 1

    sources_path = repo_root / "data" / "sources.json"
    if sources_path.exists():
        known_ids = {s.id for s in SourcesCatalog.load(sources_path).sources}
        if parsed.source_id not in known_ids:
            print(
                f"Error: Unknown source_id '{parsed.source_id}'; not found in '{sources_path}'.",
                file=sys.stderr,
            )
            return 1

    print(f"Manifest location: {manifest_path}")
    print(f"Registering {len(file_paths)} file(s) for source {parsed.source_id}...")

    manifest = Manifest.load(manifest_path)

    registered_count = 0
    updated_count = 0

    resolved_root = repo_root.resolve()
    for path in file_paths:
        try:
            rel_path = path.resolve().relative_to(resolved_root).as_posix()
        except ValueError:
            print(
                f"Error: File '{path}' is outside repository root '{resolved_root}'. "
                "Refusing to record an external or absolute path in manifest.json.",
                file=sys.stderr,
            )
            return 1

        print(f"\nProcessing: {rel_path}")
        sha256, rows, date_range = inspect_file(path)

        entry = Entry(
            source_id=parsed.source_id,
            file=rel_path,
            origin_url=parsed.origin_url,
            acquisition=parsed.acquisition,
            retrieved_at=parsed.retrieved_at,
            sha256=sha256,
            rows=rows,
            date_range=date_range,
            notes=parsed.notes,
        )

        is_new, msg = manifest.upsert_entry(entry)
        if is_new:
            registered_count += 1
        else:
            updated_count += 1

        print(f"  SHA-256:    {sha256[:16]}...")
        if rows is not None:
            print(f"  Rows:       {rows:,}")
        if date_range:
            print(f"  Date range: {date_range[0]} -> {date_range[1]}")
        print(f"  Status:     {msg}")

    pruned_files: list[str] = []
    if getattr(parsed, "prune_missing", False):
        kept_entries: list[Entry] = []
        for existing in manifest.entries:
            if (
                existing.source_id == parsed.source_id
                and not (resolved_root / existing.file).is_file()
            ):
                pruned_files.append(existing.file)
                continue
            kept_entries.append(existing)
        if pruned_files:
            manifest.entries = kept_entries
            from pipeline.models import get_current_iso_timestamp

            manifest.generated_at = get_current_iso_timestamp()
            for removed in pruned_files:
                print(f"\nPruned missing entry: {removed} [{parsed.source_id}]")

    if parsed.dry_run:
        print("\n[Dry run] Changes were not saved to disk.")
    else:
        manifest.save(manifest_path)
        prune_suffix = f", {len(pruned_files)} pruned" if pruned_files else ""
        print(
            f"\nSuccessfully saved {manifest_path} ({registered_count} added, {updated_count} refreshed{prune_suffix})."
        )

    return 0


def configure_verify_parser(parser: argparse.ArgumentParser) -> None:
    """Attach 'verify' CLI arguments to an ArgumentParser or subparser."""
    parser.add_argument(
        "-m",
        "--manifest",
        dest="manifest_path",
        type=Path,
        default=None,
        help="Path to manifest.json (default: <repo_root>/data/manifest.json).",
    )
    parser.add_argument(
        "--root",
        dest="root_dir",
        type=Path,
        default=None,
        help="Root directory to resolve manifest file paths (default: <repo_root>).",
    )


def verify_manifest(manifest_path: Path, root_dir: Path) -> tuple[int, int, list[str]]:
    """Verify every manifest entry exists under root_dir and matches its SHA-256 digest."""
    if not manifest_path.exists():
        return 0, 0, [f"Manifest file not found: '{manifest_path}'"]

    try:
        manifest = Manifest.load(manifest_path)
    except ValueError as e:
        return 0, 0, [f"Invalid manifest '{manifest_path}': {e}"]

    if not manifest.entries:
        return 0, 0, [f"Manifest '{manifest_path}' contains no entries."]

    resolved_root = root_dir.resolve()
    verified = 0
    errors: list[str] = []
    for entry in manifest.entries:
        file_path = (resolved_root / entry.file).resolve()
        if not file_path.is_relative_to(resolved_root):
            errors.append(
                f"Invalid path for {entry.source_id}: '{entry.file}' escapes root '{root_dir}'."
            )
            continue
        if not file_path.is_file():
            errors.append(
                f"Missing file for {entry.source_id}: '{entry.file}' (expected at '{file_path}')"
            )
            continue

        actual_sha = compute_sha256(file_path)
        if actual_sha != entry.sha256:
            errors.append(
                f"SHA-256 mismatch for '{entry.file}': expected {entry.sha256}, got {actual_sha}"
            )
            continue

        verified += 1

    return verified, len(manifest.entries), errors


def run_verify(parsed: argparse.Namespace) -> int:
    """Execute the verify workflow from parsed CLI arguments."""
    repo_root = find_repo_root()
    root_dir = parsed.root_dir.resolve() if parsed.root_dir else repo_root
    manifest_path = (
        parsed.manifest_path.resolve()
        if parsed.manifest_path
        else (repo_root / "data" / "manifest.json")
    )

    verified, total, errors = verify_manifest(manifest_path, root_dir)
    if errors:
        for err in errors:
            print(f"Error: {err}", file=sys.stderr)
        return 1

    print(f"Verified {verified}/{total} manifest entries.")
    return 0


def main(args: Sequence[str] | None = None) -> int:
    return run_register(parse_args(args))


if __name__ == "__main__":
    sys.exit(main())
