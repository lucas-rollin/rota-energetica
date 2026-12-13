"""Source provenance and raw-file manifest models."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from pipeline.models.common import (
    IsoDateStr,
    IsoTimestampStr,
    JsonCatalogModel,
    QualityBadge,
    SourceCategory,
    SourceId,
    get_current_iso_timestamp,
)


class Source(BaseModel):
    """Metadata and provenance for a project data source."""

    model_config = ConfigDict(extra="forbid")

    id: SourceId = Field(
        ...,
        description="ID unívoco da fonte (ex.: P01, E01, V01, I01).",
        title="Id",
    )
    name: str = Field(
        ...,
        min_length=1,
        description="Nome formal do conjunto de dados, publicação ou norma.",
        title="Name",
    )
    publisher: str = Field(
        ...,
        min_length=1,
        description="Órgão, entidade, empresa ou fabricante responsável.",
        title="Publisher",
    )
    description: str = Field(
        ...,
        min_length=1,
        description="Descrição sucinta do dado utilizado no simulador.",
        title="Description",
    )
    url: str | None = Field(
        default=None,
        description="Página oficial ou link institucional de referência.",
        title="Url",
    )
    badge: QualityBadge = Field(
        ...,
        description="Selo de qualidade técnica do dado no simulador.",
        title="Badge",
    )
    category: SourceCategory = Field(
        ...,
        description="Classificação jurídica (A: ato oficial, B: dado aberto, C: privado/setorial, D: imprensa/ficha).",
        title="Category",
    )
    terms: str = Field(
        ...,
        min_length=1,
        description="Licença ou termos de uso aplicáveis.",
        title="Terms",
    )
    terms_url: str | None = Field(
        default=None,
        description="Link oficial para os termos de uso ou licença.",
        title="Terms Url",
    )
    attribution: str | None = Field(
        default=None,
        description="Texto sugerido para atribuição de autoria.",
        title="Attribution",
    )
    notes: str | None = Field(
        default=None,
        description="Notas metodológicas, conversões ou ressalvas técnicas.",
        title="Notes",
    )
    accessed_at: IsoDateStr | None = Field(
        default=None,
        description="Data de última verificação ou acesso da referência (AAAA-MM-DD).",
        title="Accessed At",
    )
    archive_url: str | None = Field(
        default=None,
        description="Link arquivado (Wayback Machine / Zenodo) para preservação de longo prazo.",
        title="Archive Url",
    )


class SourcesCatalog(JsonCatalogModel):
    """Catalog of all data sources used across the project."""

    dollar_schema: str | None = Field(
        default="../schemas/sources.schema.json",
        alias="$schema",
        title="$schema",
    )
    schema_version: Literal[1] = Field(
        default=1,
        title="Schema Version",
    )
    sources: list[Source] = Field(
        default_factory=list,
        title="Sources",
    )


class Entry(BaseModel):
    """Metadata for a raw downloaded file registered in the manifest."""

    model_config = ConfigDict(extra="forbid")

    source_id: SourceId = Field(
        ...,
        description="ID da fonte em docs/fontes.md (ex.: P01).",
        title="Source Id",
    )
    file: Annotated[str, StringConstraints(min_length=1)] = Field(
        ...,
        description="Caminho do arquivo, relativo à raiz do repositório, com '/'.",
        title="File",
    )

    @field_validator("file")
    @classmethod
    def _validate_relative_posix_file(cls, value: str) -> str:
        if value.strip() != value:
            raise ValueError(
                f"Entry 'file' must not have leading/trailing whitespace: '{value}'"
            )
        if "\\" in value or value.startswith("/"):
            raise ValueError(
                f"Entry 'file' must be a relative POSIX path using '/': '{value}'"
            )
        parts = value.split("/")
        if any(part in ("", ".", "..") for part in parts):
            raise ValueError(
                f"Entry 'file' must not contain empty, '.', or '..' segments: '{value}'"
            )
        return value

    origin_url: Annotated[str, StringConstraints(min_length=1)] = Field(
        ...,
        description="Página ou endereço do arquivo de onde veio.",
        title="Origin Url",
    )
    acquisition: Literal["manual", "auto"] = Field(
        ...,
        description="'manual' (baixado à mão) ou 'auto' (baixado pelo pipeline).",
        title="Acquisition",
    )
    retrieved_at: IsoDateStr = Field(
        ...,
        description="Data do download (AAAA-MM-DD).",
        title="Retrieved At",
    )
    sha256: Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")] = Field(
        ...,
        description="Impressão digital (SHA-256) do conteúdo do arquivo.",
        title="Sha256",
    )
    rows: int | None = Field(
        default=None,
        ge=0,
        description="Linhas de dados, sem o cabeçalho (arquivos tabulares).",
        title="Rows",
    )
    date_range: list[IsoDateStr] | None = Field(
        default=None,
        min_length=2,
        max_length=2,
        description="Primeira e última data presentes nos dados.",
        title="Date Range",
    )
    notes: str | None = Field(
        default=None,
        description="Observação livre.",
        title="Notes",
    )


class Manifest(JsonCatalogModel):
    """Manifest tracking all acquired raw data files."""

    dollar_schema: str | None = Field(
        default="../schemas/manifest.schema.json",
        alias="$schema",
        title="$schema",
    )
    schema_version: Literal[1] = Field(
        default=1,
        title="Schema Version",
    )
    generated_at: IsoTimestampStr = Field(
        ...,
        description="Data da última alteração do manifest.",
        title="Generated At",
    )
    entries: list[Entry] = Field(
        default_factory=list,
        title="Entries",
    )

    @classmethod
    def load(cls, path: Path) -> Manifest:
        """Load manifest from JSON file, initializing empty one if missing."""
        if not path.exists():
            return cls(
                schema_version=1,
                generated_at=get_current_iso_timestamp(),
                entries=[],
            )

        content = path.read_text(encoding="utf-8").strip()
        if not content:
            return cls(
                schema_version=1,
                generated_at=get_current_iso_timestamp(),
                entries=[],
            )

        data = json.loads(content)
        try:
            return cls.model_validate(data)
        except Exception as e:
            raise ValueError(
                f"Failed to validate '{path}' against schema: {e}\n"
                "If this is an initial placeholder file, you can reset it to empty: "
                '{"schema_version": 1, "generated_at": "'
                + get_current_iso_timestamp()
                + '", "entries": []}'
            ) from e

    def upsert_entry(self, entry: Entry) -> tuple[bool, str]:
        """Add or update an entry by relative file path.

        Returns (is_new, message).
        """
        for i, existing in enumerate(self.entries):
            if existing.file == entry.file:
                sha_changed = existing.sha256 != entry.sha256
                source_changed = existing.source_id != entry.source_id
                self.entries[i] = entry
                if source_changed:
                    self.entries.sort(key=lambda e: (e.source_id, e.file))
                self.generated_at = get_current_iso_timestamp()
                if sha_changed:
                    msg = f"Updated '{entry.file}' (SHA-256 changed: {existing.sha256[:8]}... -> {entry.sha256[:8]}...)"
                else:
                    msg = f"Refreshed '{entry.file}' (SHA-256 identical: {entry.sha256[:8]}...)"
                return False, msg

        self.entries.append(entry)
        self.entries.sort(key=lambda e: (e.source_id, e.file))
        self.generated_at = get_current_iso_timestamp()
        return True, f"Added new entry '{entry.file}' [{entry.source_id}]"
