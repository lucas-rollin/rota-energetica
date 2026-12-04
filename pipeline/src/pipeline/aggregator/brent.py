"""EIA Europe Brent spot weekly price CSV parser."""

from __future__ import annotations

from pathlib import Path

import polars as pl

from pipeline.models import PricePoint, round_half_up


def parse_brent_csv(file_path: Path) -> list[PricePoint]:
    """Parse EIA Europe Brent spot weekly price CSV series."""
    if not file_path.exists():
        return []

    df = (
        pl.read_csv(file_path, ignore_errors=True)
        .with_columns(
            pl.col("Date")
            .str.strptime(pl.Date, format="%Y-%m-%d", strict=False)
            .alias("date"),
            pl.col("Price").cast(pl.Float64, strict=False).alias("price"),
        )
        .filter(
            pl.col("date").is_not_null()
            & pl.col("price").is_not_null()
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
                sample_size=1,
            )
        )
    return points
