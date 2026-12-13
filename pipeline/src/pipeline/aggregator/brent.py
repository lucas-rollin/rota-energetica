"""EIA Europe Brent spot weekly price CSV parser."""

from __future__ import annotations

import io
from pathlib import Path

import polars as pl

from pipeline.aggregator.anp import detect_file_encoding
from pipeline.models import PricePoint, round_half_up


def parse_brent_csv(file_path: Path) -> list[PricePoint]:
    """Parse EIA Europe Brent spot weekly price CSV series."""
    if not file_path.exists():
        return []

    encoding = detect_file_encoding(file_path)
    if encoding in ("utf-8", "utf-8-sig"):
        raw_df = pl.read_csv(
            file_path,
            encoding="utf8",
            ignore_errors=False,
            infer_schema_length=0,
        )
    else:
        utf8_bytes = file_path.read_bytes().decode(encoding).encode("utf-8")
        raw_df = pl.read_csv(
            io.BytesIO(utf8_bytes),
            encoding="utf8",
            ignore_errors=False,
            infer_schema_length=0,
        )

    df = (
        raw_df.with_columns(
            pl.col("Date")
            .str.strip_chars()
            .str.strptime(pl.Date, format="%Y-%m-%d", strict=False)
            .alias("date"),
            pl.col("Price")
            .str.strip_chars()
            .cast(pl.Float64, strict=False)
            .alias("price"),
        )
        .filter(
            pl.col("date").is_not_null()
            & pl.col("price").is_not_null()
            & pl.col("price").is_finite()
            & (pl.col("price") > 0)
        )
        .with_columns(
            pl.col("date").dt.iso_year().alias("iso_year"),
            pl.col("date").dt.week().alias("iso_week"),
        )
        .with_columns(
            pl.concat_str(
                [
                    pl.col("iso_year").cast(pl.String),
                    pl.lit("-W"),
                    pl.col("iso_week").cast(pl.String).str.zfill(2),
                ]
            ).alias("week")
        )
        .group_by("week")
        .agg(
            pl.col("date").min().alias("date"),
            pl.col("price").median().alias("price"),
            pl.len().alias("sample_size"),
        )
        .sort("week")
    )

    points: list[PricePoint] = []
    for row in df.iter_rows(named=True):
        points.append(
            PricePoint(
                week=row["week"],
                date=str(row["date"]),
                price_nominal=round_half_up(float(row["price"]), 2),
                price_mj=None,
                is_fallback=False,
                sample_size=int(row["sample_size"]),
            )
        )
    return points
