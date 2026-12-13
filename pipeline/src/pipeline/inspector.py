"""Inspection tools to compute checksums, row counts, and date ranges for raw files."""

from __future__ import annotations

import csv
import hashlib
import io
from datetime import date
from pathlib import Path

import polars as pl

from pipeline.aggregator.anp import detect_file_encoding


def compute_sha256(file_path: Path) -> str:
    """Calculate SHA-256 checksum of a file streaming chunks to save memory."""
    hasher = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            hasher.update(chunk)
    return hasher.hexdigest().lower()


def detect_csv_dialect(file_path: Path) -> tuple[str, str]:
    """Detect CSV delimiter (semicolon or comma) and encoding."""
    encoding = detect_file_encoding(file_path)
    with open(file_path, "rb") as f:
        sample_bytes = f.read(4096)

    text_sample = sample_bytes.decode(encoding, errors="replace")
    try:
        dialect = csv.Sniffer().sniff(text_sample, delimiters=";,")
        delimiter = dialect.delimiter
    except Exception:
        # Fallback: count occurrences in first line
        first_line = text_sample.splitlines()[0] if text_sample else ""
        delimiter = ";" if first_line.count(";") > first_line.count(",") else ","

    return delimiter, encoding


def _scan_csv_lazy(file_path: Path, delimiter: str, encoding: str) -> pl.LazyFrame:
    """Scan CSV lazily while transcoding non-UTF-8 files cleanly."""
    if encoding in ("utf-8", "utf-8-sig"):
        return pl.scan_csv(
            file_path,
            separator=delimiter,
            encoding="utf8",
            infer_schema_length=0,
            ignore_errors=True,
        )
    utf8_bytes = file_path.read_text(encoding=encoding, errors="replace").encode(
        "utf-8"
    )
    return pl.scan_csv(
        io.BytesIO(utf8_bytes),
        separator=delimiter,
        encoding="utf8",
        infer_schema_length=0,
        ignore_errors=True,
    )


def _parse_date_expr(col_name: str) -> pl.Expr:
    """Parse common Brazilian and ISO date strings into pl.Date."""
    return pl.coalesce(
        [
            pl.col(col_name)
            .cast(pl.String)
            .str.strip_chars()
            .str.to_date("%d/%m/%Y", strict=False),
            pl.col(col_name)
            .cast(pl.String)
            .str.strip_chars()
            .str.to_date("%Y-%m-%d", strict=False),
            pl.col(col_name)
            .cast(pl.String)
            .str.strip_chars()
            .str.to_date("%Y/%m/%d", strict=False),
        ]
    )


def inspect_csv(file_path: Path) -> tuple[int | None, list[str] | None]:
    """Inspect CSV file to compute row count and date range if applicable.

    Returns:
        (rows, date_range)
    """
    delimiter, encoding = detect_csv_dialect(file_path)

    # 1. Row count
    lf: pl.LazyFrame | None = None
    try:
        lf = _scan_csv_lazy(file_path, delimiter, encoding)
        schema = lf.collect_schema()
        columns = list(schema.names())
        total_rows = lf.select(pl.len()).collect().item()
    except Exception:
        # Fallback to line counting
        try:
            with open(file_path, "rb") as f:
                lines = sum(1 for _ in f)
            total_rows = max(0, lines - 1)
            columns = []
        except Exception:
            return None, None

    if total_rows == 0 or not columns or lf is None:
        return total_rows, None

    # 2. Date range detection (including ANEEL DatInicioVigencia / DatFimVigencia)
    col_by_lower = {c.lower(): c for c in columns}
    ini_col = col_by_lower.get("datiniciovigencia")
    fim_col = col_by_lower.get("datfimvigencia")
    if ini_col or fim_col:
        target_cols = [c for c in (ini_col, fim_col) if c is not None]
        try:
            dates_df = (
                lf.select(target_cols)
                .select(
                    [
                        _parse_date_expr(c).alias(f"d_{i}")
                        for i, c in enumerate(target_cols)
                    ]
                )
                .collect()
            )
            parsed_mins: list[date] = []
            parsed_maxs: list[date] = []
            for col in dates_df.columns:
                non_null = dates_df[col].drop_nulls()
                if len(non_null) > 0:
                    c_min = non_null.min()
                    c_max = non_null.max()
                    if isinstance(c_min, date):
                        parsed_mins.append(c_min)
                    if isinstance(c_max, date):
                        parsed_maxs.append(c_max)
            if parsed_mins and parsed_maxs:
                return total_rows, [
                    min(parsed_mins).strftime("%Y-%m-%d"),
                    max(parsed_maxs).strftime("%Y-%m-%d"),
                ]
        except Exception:
            return total_rows, None
        return total_rows, None

    candidate_date_cols = [
        "Data da Coleta",
        "data da coleta",
        "Data",
        "data",
        "Date",
        "date",
        "Timestamp",
        "timestamp",
        "datetime",
    ]

    date_col = next((c for c in candidate_date_cols if c in columns), None)
    if not date_col:
        date_col = next(
            (c for c in columns if any(k in c.lower() for k in ["data", "date"])),
            None,
        )

    if not date_col:
        return total_rows, None

    date_range = None
    try:
        dates_df = (
            lf.select(date_col)
            .select(_parse_date_expr(date_col).alias("parsed_date"))
            .filter(pl.col("parsed_date").is_not_null())
            .collect()
        )

        if dates_df.height > 0:
            min_d = dates_df["parsed_date"].min()
            max_d = dates_df["parsed_date"].max()
            if min_d is not None and max_d is not None:
                # pyrefly: ignore [missing-attribute]
                date_range = [min_d.strftime("%Y-%m-%d"), max_d.strftime("%Y-%m-%d")]
    except Exception:
        date_range = None

    return total_rows, date_range


def inspect_file(file_path: Path) -> tuple[str, int | None, list[str] | None]:
    """Inspect any raw data file.

    Returns:
        (sha256, rows, date_range)
    """
    sha256 = compute_sha256(file_path)

    if file_path.suffix.lower() == ".csv":
        rows, date_range = inspect_csv(file_path)
    else:
        rows, date_range = None, None

    return sha256, rows, date_range
