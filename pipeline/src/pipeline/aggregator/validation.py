"""Data-quality validation gates for historical price series (Methodology §8.2)."""

from __future__ import annotations

import math
from datetime import date

from pipeline.aggregator.anp import AnpAggregationStats
from pipeline.config import PipelineConfig
from pipeline.models import PricesHistory, SourcesCatalog


def validate_prices_history_gates(
    history: PricesHistory,
    stats: AnpAggregationStats | None,
    config: PipelineConfig,
    sources_catalog: SourcesCatalog | None = None,
    reference_date: date | None = None,
) -> tuple[list[str], list[str]]:
    """Validate built PricesHistory and ingestion metrics against Methodology §8.2 gates.

    Returns ``(errors, warnings)``. Data-integrity violations are returned as errors;
    wall-clock dataset staleness is returned as a warning to keep builds reproducible.
    """
    errors: list[str] = []
    warnings: list[str] = []
    today = reference_date or date.today()

    if stats is not None:
        if stats.files_scanned == 0 or stats.kept_rows == 0:
            errors.append("No valid ANP rows ingested across input files.")
        elif stats.dropped_ratio > config.max_dropped_row_ratio:
            dropped = (
                stats.target_dropped_rows
                if stats.target_total_rows is not None
                else stats.dropped_rows
            )
            total = (
                stats.target_total_rows
                if stats.target_total_rows is not None
                else stats.total_rows
            )
            errors.append(
                f"ANP dropped-row ratio {stats.dropped_ratio:.2%} exceeds limit "
                f"{config.max_dropped_row_ratio:.2%} ({dropped}/{total})."
            )
        if stats.overlapping_file_pairs:
            pair_labels = ", ".join(
                f"{a} & {b}" for a, b in stats.overlapping_file_pairs
            )
            warnings.append(
                f"Overlapping ANP input date ranges detected: {pair_labels}."
            )

    known_sources = (
        {s.id for s in sources_catalog.sources} if sources_catalog is not None else None
    )

    for fuel_key in ("diesel_s10", "gnv"):
        series_obj = history.fuels.get(fuel_key)
        if not series_obj or not series_obj.series:
            errors.append(f"Missing weekly ANP series for '{fuel_key}'.")
            continue

        pts = series_obj.series
        if len(pts) < config.min_baseline_weeks:
            errors.append(
                f"Fuel '{fuel_key}' has only {len(pts)} weeks "
                f"(minimum {config.min_baseline_weeks} required)."
            )

        baseline_pts = pts[-config.baseline_window_weeks :]
        baseline_fb_ratio = sum(1 for pt in baseline_pts if pt.is_fallback) / len(
            baseline_pts
        )
        if baseline_fb_ratio > config.max_baseline_fallback_ratio:
            errors.append(
                f"Fuel '{fuel_key}' baseline fallback ratio {baseline_fb_ratio:.1%} "
                f"exceeds limit {config.max_baseline_fallback_ratio:.1%}."
            )

        overall_fb_ratio = sum(1 for pt in pts if pt.is_fallback) / len(pts)
        if overall_fb_ratio > config.max_overall_fallback_ratio:
            errors.append(
                f"Fuel '{fuel_key}' overall fallback ratio {overall_fb_ratio:.1%} "
                f"exceeds limit {config.max_overall_fallback_ratio:.1%}."
            )

        try:
            latest_date = date.fromisoformat(pts[-1].date)
            age_days = (today - latest_date).days
            if age_days > config.max_staleness_days:
                warnings.append(
                    f"Fuel '{fuel_key}' latest observation {pts[-1].date} is {age_days} days old "
                    f"(threshold {config.max_staleness_days} days)."
                )
        except ValueError:
            errors.append(
                f"Fuel '{fuel_key}' has invalid latest date '{pts[-1].date}'."
            )

    for fuel_key, series_obj in history.fuels.items():
        if known_sources is not None and series_obj.source_id not in known_sources:
            errors.append(
                f"Fuel '{fuel_key}' references unknown source_id '{series_obj.source_id}'."
            )
        if not series_obj.series:
            errors.append(f"Fuel '{fuel_key}' has an empty series.")
            continue
        prev_week: str | None = None
        for pt in series_obj.series:
            if not math.isfinite(pt.price_nominal) or (
                pt.price_mj is not None and not math.isfinite(pt.price_mj)
            ):
                errors.append(
                    f"Fuel '{fuel_key}' has non-finite price at week {pt.week}."
                )
                break
            if pt.price_nominal <= 0 or (pt.price_mj is not None and pt.price_mj <= 0):
                errors.append(
                    f"Fuel '{fuel_key}' has non-positive price at week {pt.week}."
                )
                break
            if prev_week is not None and pt.week <= prev_week:
                errors.append(
                    f"Fuel '{fuel_key}' has unsorted or duplicate week '{pt.week}' (previous '{prev_week}')."
                )
                break
            prev_week = pt.week
        bad_sample = next(
            (
                pt
                for pt in series_obj.series
                if pt.sample_size is not None
                and pt.sample_size < config.min_week_sample_size
            ),
            None,
        )
        if bad_sample is not None:
            errors.append(
                f"Fuel '{fuel_key}' has sample_size={bad_sample.sample_size} at week {bad_sample.week}."
            )

    return errors, warnings
