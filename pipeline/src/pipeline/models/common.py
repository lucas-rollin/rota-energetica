"""Shared types, helpers, and base catalog model for pipeline schemas."""

from __future__ import annotations

import json
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Annotated, Literal, Self
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ConfigDict, StringConstraints

QualityBadge = Literal["Primária", "Adaptada", "Ilustrativa"]
SourceCategory = Literal["A", "B", "C", "D"]
SourceId = Annotated[str, StringConstraints(pattern=r"^[A-Z][0-9]{2}$")]
IsoDateStr = Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{2}-\d{2}$")]
IsoTimestampStr = Annotated[
    str,
    StringConstraints(
        pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$"
    ),
]


def get_current_iso_timestamp() -> str:
    """Return the current ISO timestamp in America/Sao_Paulo timezone."""
    return datetime.now(ZoneInfo("America/Sao_Paulo")).isoformat(timespec="seconds")


def round_half_up(value: float | Decimal, decimals: int = 2) -> float:
    """Round a positive or signed decimal number using exact decimal ROUND_HALF_UP."""
    dec = value if isinstance(value, Decimal) else Decimal(str(value))
    quantizer = Decimal("1") if decimals == 0 else Decimal(f"1e-{decimals}")
    return float(dec.quantize(quantizer, rounding=ROUND_HALF_UP))


class JsonCatalogModel(BaseModel):
    """Base Pydantic model providing strict JSON load/save for pipeline catalogs."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    @classmethod
    def load(cls, path: Path) -> Self:
        content = path.read_text(encoding="utf-8")
        data = json.loads(content)
        return cls.model_validate(data)

    def save(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        dump = self.model_dump(exclude_none=True, by_alias=True)
        path.write_text(
            json.dumps(dump, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )


def _strip_generated_at(payload: dict[str, object]) -> dict[str, object]:
    """Return a shallow copy excluding volatile `generated_at` timestamps."""
    return {k: v for k, v in payload.items() if k != "generated_at"}


def has_payload_changed(model: BaseModel, path: Path) -> bool:
    """Return True if serialized model content differs from existing JSON file modulo `generated_at`."""
    if not path.exists():
        return True
    try:
        existing = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return True
    if not isinstance(existing, dict):
        return True
    new_dump = model.model_dump(exclude_none=True, by_alias=True)
    return _strip_generated_at(existing) != _strip_generated_at(new_dump)


def save_if_payload_changed(model: BaseModel, path: Path) -> bool:
    """Write model JSON only when non-timestamp payload changes, preventing spurious git diffs."""
    if not has_payload_changed(model, path):
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    dump = model.model_dump(exclude_none=True, by_alias=True)
    path.write_text(
        json.dumps(dump, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    return True
