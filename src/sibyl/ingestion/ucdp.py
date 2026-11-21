import asyncio
import csv
import hashlib
import io
import logging
import math
import zipfile
from datetime import UTC, date, datetime
from typing import Any, TextIO

import httpx
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, ValidationError

from .models import IngestionResult, SourceEntry
from .repository import IngestionRepository
from .ucdp_registry import (
    UCDP_CANDIDATE_SOURCE,
    UCDP_CANDIDATE_SOURCE_ID,
    UCDP_CSV_URL,
    UCDP_DATASET_VERSION,
    UCDP_GED_DATASET_VERSION,
    UCDP_GED_MIN_POLL_INTERVAL_SECONDS,
    UCDP_GED_SOURCE,
    UCDP_GED_SOURCE_ID,
    UCDP_GED_ZIP_URL,
    UCDP_MIN_POLL_INTERVAL_SECONDS,
)

log = logging.getLogger("sibyl.ingestion.ucdp")
MAX_CSV_BYTES = 8 * 1024 * 1024
MAX_RECORDS = 50_000
MAX_GED_ZIP_BYTES = 50 * 1024 * 1024
MAX_GED_CSV_BYTES = 300 * 1024 * 1024
MAX_GED_RECORDS = 500_000
WORKER_RETRY_SECONDS = 60 * 60
REQUIRED_COLUMNS = {
    "id",
    "relid",
    "type_of_violence",
    "code_status",
    "where_prec",
    "where_description",
    "country",
    "region",
    "event_clarity",
    "date_prec",
    "date_start",
    "date_end",
    "latitude",
    "longitude",
    "best",
    "high",
    "low",
}


class UCDPError(RuntimeError):
    pass


class UCDPEvent(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: str
    source_id: str
    external_id: str
    relation_id: str = Field(max_length=128)
    dataset_version: str
    event_date_start: date
    event_date_end: date
    country: str = Field(min_length=1, max_length=120)
    region: str | None = Field(default=None, max_length=120)
    place: str | None = Field(default=None, max_length=500)
    conflict_name: str | None = Field(default=None, max_length=500)
    type_of_violence: int = Field(ge=1, le=3)
    code_status: str | None = Field(default=None, max_length=80)
    date_precision: int | None = Field(default=None, ge=0)
    location_precision: int | None = Field(default=None, ge=0)
    event_clarity: int | None = Field(default=None, ge=0)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    deaths_estimate_best: int | None = Field(default=None, ge=0)
    deaths_estimate_low: int | None = Field(default=None, ge=0)
    deaths_estimate_high: int | None = Field(default=None, ge=0)


class UCDPRejectedRecord(BaseModel):
    model_config = ConfigDict(frozen=True)

    external_id: str | None = Field(default=None, max_length=128)
    record_hash: str = Field(min_length=64, max_length=64)
    reason: str = Field(min_length=1, max_length=500)


class UCDPBatch(BaseModel):
    model_config = ConfigDict(frozen=True)

    retrieved_at: AwareDatetime
    source_id: str
    dataset_version: str
    events: list[UCDPEvent]
    rejected: list[UCDPRejectedRecord]


class _UCDPAdapter:
    source_id: str
    dataset_version: str
    url: str
    source_prefix: str
    max_bytes: int
    max_records: int
    accept_header: str

    def __init__(
        self,
        *,
        timeout_seconds: float = 30,
        client: httpx.AsyncClient | None = None,
    ):
        if timeout_seconds <= 0 or timeout_seconds > 60:
            raise ValueError("timeout_seconds must be greater than 0 and at most 60")
        self.timeout_seconds = timeout_seconds
        self.client = client

    async def fetch(self) -> UCDPBatch:
        self._validate_endpoint()
        if self.client is not None:
            content = await self._download(self.client)
        else:
            async with httpx.AsyncClient(follow_redirects=False) as client:
                content = await self._download(client)
        return self.normalize(content)

    def normalize(self, content: bytes, *, retrieved_at: datetime | None = None) -> UCDPBatch:
        return self._normalize_content(content, retrieved_at or datetime.now(UTC))

    async def _download(self, client: httpx.AsyncClient) -> bytes:
        try:
            async with client.stream(
                "GET",
                self.url,
                timeout=self.timeout_seconds,
                headers={"Accept": self.accept_header},
                follow_redirects=False,
            ) as response:
                if response.status_code in (301, 302, 303, 307, 308):
                    raise UCDPError("UCDP dataset returned an unexpected redirect")
                if not response.is_success:
                    raise UCDPError(f"UCDP dataset returned HTTP {response.status_code}")
                content_length = response.headers.get("Content-Length")
                if (
                    content_length
                    and content_length.isdigit()
                    and int(content_length) > self.max_bytes
                ):
                    raise UCDPError("UCDP dataset exceeded the configured download size limit")
                chunks = []
                total_bytes = 0
                async for chunk in response.aiter_bytes():
                    total_bytes += len(chunk)
                    if total_bytes > self.max_bytes:
                        raise UCDPError("UCDP dataset exceeded the configured download size limit")
                    chunks.append(chunk)
        except httpx.TimeoutException as exc:
            raise UCDPError("UCDP dataset request timed out") from exc
        except httpx.TransportError as exc:
            raise UCDPError("UCDP dataset transport failure") from exc
        return b"".join(chunks)

    def _normalize_content(self, content: bytes, retrieved_at: datetime) -> UCDPBatch:
        if retrieved_at.tzinfo is None or retrieved_at.utcoffset() is None:
            raise ValueError("retrieved_at must be timezone-aware")
        if not content or len(content) > self.max_bytes:
            raise UCDPError("UCDP dataset is empty or exceeds the configured size limit")
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise UCDPError("UCDP dataset CSV is not valid UTF-8") from exc
        return self._normalize_reader(io.StringIO(text, newline=""), retrieved_at)

    def _normalize_reader(self, stream: TextIO, retrieved_at: datetime) -> UCDPBatch:
        reader = csv.DictReader(stream)
        if not reader.fieldnames or not REQUIRED_COLUMNS.issubset(reader.fieldnames):
            raise UCDPError("UCDP dataset CSV has an unexpected schema")
        events: list[UCDPEvent] = []
        rejected: list[UCDPRejectedRecord] = []
        for index, row in enumerate(reader, start=1):
            if index > self.max_records:
                raise UCDPError("UCDP dataset exceeded the configured row limit")
            try:
                events.append(self._normalize_row(row))
            except (TypeError, ValueError) as exc:
                raw_id = row.get("id")
                raw_id = raw_id.strip() if isinstance(raw_id, str) else ""
                external_id = raw_id if raw_id.isdigit() else None
                digest = hashlib.sha256(
                    "\x1f".join(row.get(key, "") or "" for key in reader.fieldnames).encode("utf-8")
                ).hexdigest()
                rejected.append(
                    UCDPRejectedRecord(
                        external_id=external_id,
                        record_hash=digest,
                        reason=(
                            "record failed event model validation"
                            if isinstance(exc, ValidationError)
                            else str(exc)[:500] or "invalid UCDP event record"
                        ),
                    )
                )
        if not events and not rejected:
            raise UCDPError("UCDP dataset CSV contains no records")
        return UCDPBatch(
            retrieved_at=retrieved_at,
            source_id=self.source_id,
            dataset_version=self.dataset_version,
            events=events,
            rejected=rejected,
        )

    def _normalize_row(self, row: dict[str, Any]) -> UCDPEvent:
        raw_id = row.get("id")
        external_id = raw_id.strip() if isinstance(raw_id, str) else ""
        if not external_id.isdigit() or int(external_id) <= 0:
            raise ValueError("invalid UCDP event identifier")
        raw_relation_id = row.get("relid")
        relation_id = raw_relation_id.strip() if isinstance(raw_relation_id, str) else ""
        if not relation_id:
            raise ValueError("missing UCDP relation identifier")
        raw_country = row.get("country")
        country = raw_country.strip() if isinstance(raw_country, str) else ""
        if not country:
            raise ValueError("missing country")
        start = self._parse_date(row.get("date_start", ""))
        end = self._parse_date(row.get("date_end", ""))
        if end < start:
            raise ValueError("event end date precedes start date")
        type_code = self._required_int(row.get("type_of_violence", ""), "type_of_violence")
        latitude, longitude = self._parse_coordinates(
            row.get("latitude", ""), row.get("longitude", "")
        )
        return UCDPEvent(
            id=f"{self.source_prefix}:{external_id}",
            source_id=self.source_id,
            external_id=external_id,
            relation_id=relation_id,
            dataset_version=self.dataset_version,
            event_date_start=start,
            event_date_end=end,
            country=country,
            region=self._optional_text(row.get("region")),
            place=self._optional_text(row.get("where_description")),
            conflict_name=self._optional_text(row.get("conflict_name")),
            type_of_violence=type_code,
            code_status=self._optional_text(row.get("code_status")),
            date_precision=self._optional_nonnegative_int(row.get("date_prec", "")),
            location_precision=self._optional_nonnegative_int(row.get("where_prec", "")),
            event_clarity=self._optional_nonnegative_int(row.get("event_clarity", "")),
            latitude=latitude,
            longitude=longitude,
            deaths_estimate_best=self._optional_nonnegative_int(row.get("best", "")),
            deaths_estimate_low=self._optional_nonnegative_int(row.get("low", "")),
            deaths_estimate_high=self._optional_nonnegative_int(row.get("high", "")),
        )

    @staticmethod
    def _parse_date(value: str) -> date:
        if not isinstance(value, str) or len(value) < 10:
            raise ValueError("invalid event date")
        try:
            return date.fromisoformat(value[:10])
        except ValueError as exc:
            raise ValueError("invalid event date") from exc

    @staticmethod
    def _required_int(value: str, field: str) -> int:
        try:
            return int(value)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"invalid {field}") from exc

    @classmethod
    def _optional_nonnegative_int(cls, value: str) -> int | None:
        if not value or value.strip() == "":
            return None
        parsed = cls._required_int(value, "integer field")
        return parsed if parsed >= 0 else None

    @staticmethod
    def _optional_text(value: Any) -> str | None:
        if not isinstance(value, str):
            return None
        return value.strip()[:500] or None

    @staticmethod
    def _parse_coordinates(latitude: str, longitude: str) -> tuple[float | None, float | None]:
        if not latitude and not longitude:
            return None, None
        try:
            lat, lon = float(latitude), float(longitude)
        except (TypeError, ValueError) as exc:
            raise ValueError("invalid coordinates") from exc
        if (
            not math.isfinite(lat)
            or not math.isfinite(lon)
            or not -90 <= lat <= 90
            or not -180 <= lon <= 180
        ):
            raise ValueError("coordinates out of range")
        return lat, lon

    def _validate_endpoint(self) -> None:
        endpoint = httpx.URL(self.url)
        if (
            endpoint.scheme != "https"
            or endpoint.host != "ucdp.uu.se"
            or endpoint.port not in (None, 443)
        ):
            raise UCDPError("UCDP dataset endpoint must use the approved HTTPS host")


class UCDPCandidateAdapter(_UCDPAdapter):
    source_id = UCDP_CANDIDATE_SOURCE_ID
    dataset_version = UCDP_DATASET_VERSION
    url = UCDP_CSV_URL
    source_prefix = "ucdp-candidate"
    max_bytes = MAX_CSV_BYTES
    max_records = MAX_RECORDS
    accept_header = "text/csv"


class UCDPGEDAdapter(_UCDPAdapter):
    source_id = UCDP_GED_SOURCE_ID
    dataset_version = UCDP_GED_DATASET_VERSION
    url = UCDP_GED_ZIP_URL
    source_prefix = "ucdp-ged"
    max_bytes = MAX_GED_ZIP_BYTES
    max_records = MAX_GED_RECORDS
    accept_header = "application/zip"

    def _normalize_content(self, content: bytes, retrieved_at: datetime) -> UCDPBatch:
        if retrieved_at.tzinfo is None or retrieved_at.utcoffset() is None:
            raise ValueError("retrieved_at must be timezone-aware")
        if not content or len(content) > self.max_bytes:
            raise UCDPError("UCDP GED archive is empty or exceeds the configured size limit")
        try:
            archive = zipfile.ZipFile(io.BytesIO(content))
            csv_files = [
                member
                for member in archive.infolist()
                if not member.is_dir() and member.filename.lower().endswith(".csv")
            ]
        except (OSError, zipfile.BadZipFile) as exc:
            raise UCDPError("UCDP GED download is not a valid ZIP archive") from exc
        if len(csv_files) != 1:
            raise UCDPError("UCDP GED archive must contain exactly one CSV file")
        member = csv_files[0]
        if member.file_size > MAX_GED_CSV_BYTES or member.file_size < 1:
            raise UCDPError("UCDP GED CSV exceeded the configured expanded size limit")
        if member.compress_size and member.file_size / member.compress_size > 100:
            raise UCDPError("UCDP GED archive has an unsafe compression ratio")
        try:
            with archive.open(member) as binary_stream:
                with io.TextIOWrapper(binary_stream, encoding="utf-8-sig", newline="") as text:
                    return self._normalize_reader(text, retrieved_at)
        except (UnicodeDecodeError, zipfile.BadZipFile, OSError) as exc:
            raise UCDPError("UCDP GED archive contents could not be read") from exc


class UCDPIngestionService:
    def __init__(
        self,
        repository: IngestionRepository,
        source: SourceEntry,
        adapter: _UCDPAdapter,
    ):
        self.repository = repository
        self.source = source
        self.adapter = adapter

    async def ingest(self) -> IngestionResult:
        if self.source.validation_status != "approved":
            raise RuntimeError("UCDP source registry entry is not approved")
        run_id = await self.repository.start_run(self.source, str(self.source.retrieval_reference))
        try:
            batch = await self.adapter.fetch()
            if batch.source_id != self.source.id:
                raise UCDPError("UCDP adapter returned a mismatched source identifier")
            await self.repository.persist_ucdp_batch(run_id, batch)
        except Exception as exc:
            try:
                await self.repository.mark_failed(run_id, str(exc))
            except Exception:
                log.exception("failed to record UCDP ingestion failure")
            raise
        return IngestionResult(
            run_id=str(run_id),
            source_id=self.source.id,
            status="succeeded",
            retrieved_at=batch.retrieved_at,
            accepted_count=len(batch.events),
            quarantined_count=len(batch.rejected),
        )


async def _run_source_worker(
    repository: IngestionRepository,
    source: SourceEntry,
    adapter: _UCDPAdapter,
    interval_seconds: int,
) -> None:
    service = UCDPIngestionService(repository, source, adapter)
    while True:
        try:
            delay = await repository.seconds_until_source_refresh(source.id, interval_seconds)
            if delay:
                await asyncio.sleep(delay)
            result = await service.ingest()
            log.info(
                "UCDP ingestion completed: source=%s accepted=%s quarantined=%s version=%s",
                source.id,
                result.accepted_count,
                result.quarantined_count,
                adapter.dataset_version,
            )
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("UCDP ingestion failed for source %s", source.id)
            await asyncio.sleep(WORKER_RETRY_SECONDS)


async def run_ucdp_worker(dsn: str) -> None:
    repository = IngestionRepository(dsn)
    await asyncio.gather(
        _run_source_worker(
            repository,
            UCDP_GED_SOURCE,
            UCDPGEDAdapter(),
            UCDP_GED_MIN_POLL_INTERVAL_SECONDS,
        ),
        _run_source_worker(
            repository,
            UCDP_CANDIDATE_SOURCE,
            UCDPCandidateAdapter(),
            UCDP_MIN_POLL_INTERVAL_SECONDS,
        ),
    )
