from datetime import date
from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field, HttpUrl

from .ingestion.models import SourceEntry


class Observation(BaseModel):
    id: str
    title: str
    category: Literal["Ocean", "Weather", "Cryosphere", "Seismic"]
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    observed_at: AwareDatetime
    source: Literal["U.S. Geological Survey Earthquake Hazards Program",]
    detail: str


class Snapshot(BaseModel):
    type: Literal["snapshot"] = "snapshot"
    generated_at: AwareDatetime
    observations: list[Observation]


class IngestionRunSummary(BaseModel):
    status: Literal["running", "succeeded", "failed"]
    started_at: AwareDatetime
    completed_at: AwareDatetime | None
    retrieved_at: AwareDatetime | None
    accepted_count: int = Field(ge=0)
    quarantined_count: int = Field(ge=0)
    error: str | None = Field(default=None, max_length=2000)


class SourceCatalogEntry(BaseModel):
    source: SourceEntry
    latest_run: IngestionRunSummary | None = None


class PublicNewsArticle(BaseModel):
    id: str
    title: str
    publisher_url: HttpUrl
    publisher_domain: str
    source_seen_at: AwareDatetime | None
    language: str | None
    source_country: str | None
    retrieved_at: AwareDatetime
    provenance: str


class NewsSnapshot(BaseModel):
    type: Literal["news_snapshot"] = "news_snapshot"
    generated_at: AwareDatetime
    query: str | None
    source: SourceEntry
    latest_run: IngestionRunSummary | None
    articles: list[PublicNewsArticle]
    limitations: list[str]


class ConflictEvent(BaseModel):
    id: str
    source_id: str
    external_id: str
    relation_id: str
    dataset_version: str
    event_date_start: date
    event_date_end: date
    country: str
    region: str | None
    place: str | None
    conflict_name: str | None
    type_of_violence: int = Field(ge=1, le=3)
    code_status: str | None
    date_precision: int | None
    location_precision: int | None
    event_clarity: int | None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    deaths_estimate_best: int | None = Field(default=None, ge=0)
    deaths_estimate_low: int | None = Field(default=None, ge=0)
    deaths_estimate_high: int | None = Field(default=None, ge=0)
    retrieved_at: AwareDatetime


class ConflictSourceStatus(BaseModel):
    source: SourceEntry
    dataset_version: str | None
    last_successful_retrieved_at: AwareDatetime | None
    latest_run: IngestionRunSummary | None


class ConflictSnapshot(BaseModel):
    type: Literal["conflict_snapshot"] = "conflict_snapshot"
    generated_at: AwareDatetime
    year: int | None
    country: str | None
    region: str | None
    offset: int = Field(ge=0)
    total_count: int = Field(ge=0)
    sources: list[ConflictSourceStatus]
    events: list[ConflictEvent]
    limitations: list[str]


class ConflictTrendPoint(BaseModel):
    year: int = Field(ge=1989, le=2200)
    record_count: int = Field(ge=0)


class ConflictTrendSeries(BaseModel):
    source: SourceEntry
    dataset_version: str | None
    last_successful_retrieved_at: AwareDatetime | None
    latest_run: IngestionRunSummary | None
    points: list[ConflictTrendPoint]


class ConflictTrendSnapshot(BaseModel):
    type: Literal["conflict_trend_snapshot"] = "conflict_trend_snapshot"
    generated_at: AwareDatetime
    from_year: int = Field(ge=1989, le=2200)
    to_year: int = Field(ge=1989, le=2200)
    series: list[ConflictTrendSeries]
    limitations: list[str]


class CountryIndicator(BaseModel):
    id: str
    name: str
    value: int | float
    unit: str
    year: int = Field(ge=1900, le=2200)


class CountryProfile(BaseModel):
    retrieved_at: AwareDatetime
    natural_earth_name: str
    country_code: str
    country_name: str
    capital_city: str | None
    region: str | None
    income_level: str | None
    source: SourceEntry
    indicators: list[CountryIndicator]
    limitations: list[str]
