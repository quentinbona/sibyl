from datetime import datetime
from typing import Any, Literal

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    field_validator,
    model_validator,
)


class SourceEntry(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: str = Field(min_length=1, max_length=100, pattern=r"^[a-z0-9][a-z0-9-]*$")
    name: str = Field(min_length=1, max_length=200)
    provider: str = Field(min_length=1, max_length=200)
    kind: Literal["synthetic_fixture", "public_dataset"]
    provenance: str = Field(min_length=1, max_length=300)
    synthetic_only: bool
    spatial_reference: Literal["EPSG:4326"]
    license_or_access: str = Field(min_length=1)
    attribution: str = Field(min_length=1)
    retrieval_reference: HttpUrl
    spatial_coverage: str = Field(min_length=1)
    temporal_coverage: str = Field(min_length=1)
    access_method: str = Field(min_length=1)
    refresh_policy: str | None
    validation_status: Literal["approved", "rejected", "pending_review"]
    review_notes: str = Field(min_length=1)
    adapter_version: str | None = None

    @field_validator("synthetic_only")
    @classmethod
    def validate_source_kind(cls, value: bool, info):
        kind = info.data.get("kind")
        if kind == "public_dataset" and value:
            raise ValueError("public datasets cannot be marked synthetic")
        if kind == "synthetic_fixture" and not value:
            raise ValueError("synthetic fixtures must be marked synthetic")
        return value

    @model_validator(mode="after")
    def validate_provenance_class(self):
        synthetic_provenance = "SIBYL synthetic dataset"
        if self.synthetic_only and self.provenance != synthetic_provenance:
            raise ValueError("synthetic fixtures must use SIBYL synthetic provenance")
        if not self.synthetic_only and self.provenance == synthetic_provenance:
            raise ValueError("public datasets cannot use SIBYL synthetic provenance")
        return self


class GeospatialEvent(BaseModel):
    model_config = ConfigDict(frozen=True)

    model_version: Literal[1] = 1
    id: str = Field(min_length=1, max_length=220)
    source_id: str = Field(min_length=1, max_length=100)
    external_id: str = Field(min_length=1, max_length=160)
    event_type: Literal["earthquake"]
    title: str = Field(min_length=1, max_length=500)
    place: str = Field(min_length=1, max_length=500)
    observed_at: AwareDatetime
    source_updated_at: AwareDatetime
    retrieved_at: AwareDatetime
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    depth_km: float = Field(allow_inf_nan=False)
    magnitude: float | None = Field(default=None, ge=-10, le=15, allow_inf_nan=False)
    event_url: HttpUrl
    status: str = Field(min_length=1, max_length=100)
    provenance: str = Field(min_length=1, max_length=300)
    source_payload: dict[str, Any]

    @model_validator(mode="after")
    def validate_source_timestamps(self):
        if self.source_updated_at < self.observed_at:
            raise ValueError("source_updated_at cannot precede observed_at")
        return self


class QuarantinedRecord(BaseModel):
    model_config = ConfigDict(frozen=True)

    source_id: str
    external_id: str | None
    record_hash: str = Field(pattern=r"^[a-f0-9]{64}$")
    reason: str = Field(min_length=1)
    payload: dict[str, Any]
    quarantined_at: AwareDatetime


class NormalizedBatch(BaseModel):
    model_config = ConfigDict(frozen=True)

    source_revision: str | None
    retrieved_at: AwareDatetime
    events: list[GeospatialEvent]
    quarantined: list[QuarantinedRecord]


class IngestionResult(BaseModel):
    model_config = ConfigDict(frozen=True)

    run_id: str
    source_id: str
    status: Literal["succeeded"]
    retrieved_at: datetime
    accepted_count: int = Field(ge=0)
    quarantined_count: int = Field(ge=0)
