import logging
import os
from datetime import UTC, datetime

import psycopg
from psycopg.rows import dict_row

from .ingestion.gdelt_registry import GDELT_SOURCE, GDELT_SOURCE_ID
from .ingestion.registry import NATURAL_EARTH_SOURCE, USGS_SOURCE, WORLD_BANK_SOURCE
from .ingestion.ucdp_registry import (
    UCDP_CANDIDATE_SOURCE,
    UCDP_GED_SOURCE,
)
from .migrations import MigrationRunner
from .models import (
    ConflictEvent,
    ConflictSnapshot,
    ConflictSourceStatus,
    ConflictTrendPoint,
    ConflictTrendSeries,
    ConflictTrendSnapshot,
    IngestionRunSummary,
    NewsSnapshot,
    Observation,
    PublicNewsArticle,
    SourceCatalogEntry,
)

log = logging.getLogger("sibyl")


class StoreUnavailable(RuntimeError):
    pass


class Store:
    def __init__(self, dsn: str | None):
        self.dsn = dsn

    async def initialize(self):
        if not self.dsn:
            log.error("DATABASE_URL is required; synthetic fixture mode is disabled")
            return

        await MigrationRunner(self.dsn).apply()

        if os.getenv("USGS_INGEST_ON_STARTUP", "false").lower() == "true":
            try:
                from .ingestion.cli import run
                from .ingestion.registry import USGS_DEFAULT_FEED_URL

                await run(self.dsn, os.getenv("USGS_FEED_URL", USGS_DEFAULT_FEED_URL), 10, 3)
                log.info("startup USGS earthquake ingestion succeeded")
            except Exception as exc:
                log.warning("startup USGS earthquake ingestion failed; continuing: %s", exc)

    @staticmethod
    def map_geospatial_event(row: dict) -> Observation:
        return Observation.model_validate(
            {
                "id": row["id"],
                "title": row["title"],
                "category": "Seismic",
                "latitude": row["latitude"],
                "longitude": row["longitude"],
                "observed_at": row["observed_at"],
                "source": row["source"],
                "detail": row["detail"],
            }
        )

    @classmethod
    def merge_observations(cls, observation_rows: list[dict], event_rows: list[dict]):
        observations = [
            Observation.model_validate(row)
            for row in observation_rows
            if row["source"] != "SIBYL synthetic dataset"
        ]
        observations.extend(
            cls.map_geospatial_event(row)
            for row in event_rows
            if row["source"] != "SIBYL synthetic dataset"
        )
        return sorted(observations, key=lambda row: row.observed_at, reverse=True)

    async def source_catalog(self) -> list[SourceCatalogEntry]:
        sources = [
            USGS_SOURCE,
            GDELT_SOURCE,
            NATURAL_EARTH_SOURCE,
            WORLD_BANK_SOURCE,
            UCDP_GED_SOURCE,
            UCDP_CANDIDATE_SOURCE,
        ]
        if not self.dsn:
            return [SourceCatalogEntry(source=source) for source in sources]

        async with await psycopg.AsyncConnection.connect(
            self.dsn, row_factory=dict_row, connect_timeout=4
        ) as conn:
            result = await conn.execute(
                """SELECT source_id, status, started_at, completed_at, retrieved_at,
                    accepted_count, quarantined_count, error
                FROM ingest_runs
                WHERE source_id = ANY(%s)
                ORDER BY started_at DESC""",
                ([source.id for source in sources],),
            )
            rows = await result.fetchall()
        latest_by_source = {}
        for row in rows:
            latest_by_source.setdefault(row["source_id"], row)
        return [
            SourceCatalogEntry(
                source=source,
                latest_run=(
                    IngestionRunSummary.model_validate(latest_by_source[source.id])
                    if source.id in latest_by_source
                    else None
                ),
            )
            for source in sources
        ]

    async def read_news(self, query: str | None, limit: int) -> NewsSnapshot:
        if not self.dsn:
            raise StoreUnavailable(
                "PostGIS is required to serve public news; no cached records are available"
            )
        normalized_query = query.strip() if query and query.strip() else None
        async with await psycopg.AsyncConnection.connect(
            self.dsn, row_factory=dict_row, connect_timeout=4
        ) as conn:
            run_result = await conn.execute(
                """SELECT status, started_at, completed_at, retrieved_at,
                    accepted_count, quarantined_count, error
                FROM ingest_runs
                WHERE source_id = %s
                ORDER BY started_at DESC
                LIMIT 1""",
                (GDELT_SOURCE_ID,),
            )
            latest_run_row = await run_result.fetchone()
            articles_result = await conn.execute(
                """SELECT id, title, publisher_url, publisher_domain, source_seen_at,
                    language, source_country, retrieved_at, provenance
                FROM gdelt_articles
                WHERE %s::text IS NULL OR position(lower(%s::text) in lower(title)) > 0
                ORDER BY source_seen_at DESC NULLS LAST, retrieved_at DESC, id
                LIMIT %s""",
                (normalized_query, normalized_query, limit),
            )
            article_rows = await articles_result.fetchall()
        return NewsSnapshot(
            generated_at=datetime.now(UTC),
            query=normalized_query,
            source=GDELT_SOURCE,
            latest_run=(
                IngestionRunSummary.model_validate(latest_run_row) if latest_run_row else None
            ),
            articles=[PublicNewsArticle.model_validate(row) for row in article_rows],
            limitations=[
                "These are publisher reports, not independently verified facts.",
                "Only GDELT-returned metadata is stored; article bodies are not fetched.",
                "Search relevance and publication frequency do not establish event severity or corroboration.",
            ],
        )

    async def read_conflicts(
        self,
        year: int | None,
        country: str | None,
        region: str | None,
        limit: int,
        offset: int = 0,
        source_id: str | None = None,
    ) -> ConflictSnapshot:
        if not self.dsn:
            raise StoreUnavailable(
                "PostGIS is required to serve conflict events; no cached records are available"
            )
        sources = [UCDP_GED_SOURCE, UCDP_CANDIDATE_SOURCE]
        source_ids = [source.id for source in sources]
        event_source_ids = [source_id] if source_id is not None else source_ids
        normalized_country = country.strip() if country and country.strip() else None
        normalized_region = region.strip() if region and region.strip() else None
        async with await psycopg.AsyncConnection.connect(
            self.dsn, row_factory=dict_row, connect_timeout=4
        ) as conn:
            run_result = await conn.execute(
                """SELECT DISTINCT ON (source_id)
                    source_id, status, started_at, completed_at, retrieved_at,
                    accepted_count, quarantined_count, error, source_revision
                FROM ingest_runs
                WHERE source_id = ANY(%s)
                ORDER BY source_id, started_at DESC""",
                (source_ids,),
            )
            latest_run_rows = await run_result.fetchall()
            latest_by_source = {row["source_id"]: row for row in latest_run_rows}
            successful_result = await conn.execute(
                """SELECT DISTINCT ON (source_id)
                    source_id, source_revision, retrieved_at
                FROM ingest_runs
                WHERE source_id = ANY(%s) AND status = 'succeeded'
                    AND source_revision IS NOT NULL
                ORDER BY source_id, started_at DESC""",
                (source_ids,),
            )
            successful_runs = {row["source_id"]: row for row in await successful_result.fetchall()}
            if not successful_runs:
                raise StoreUnavailable("UCDP conflict datasets have not completed an ingestion run")
            filter_parameters = (
                event_source_ids,
                year,
                year,
                normalized_country,
                normalized_country,
                normalized_region,
                normalized_region,
            )
            count_result = await conn.execute(
                """SELECT count(*) AS total_count
                FROM conflict_events
                WHERE source_id = ANY(%s)
                    AND (%s::integer IS NULL OR EXTRACT(YEAR FROM event_date_start) = %s)
                    AND (%s::text IS NULL OR country ILIKE ('%%' || %s || '%%'))
                    AND (%s::text IS NULL OR region ILIKE ('%%' || %s || '%%'))""",
                filter_parameters,
            )
            total_count = (await count_result.fetchone())["total_count"]
            event_result = await conn.execute(
                """SELECT id, source_id, external_id, relation_id, dataset_version,
                    event_date_start, event_date_end, country, region, place, conflict_name,
                    type_of_violence, code_status, date_precision, location_precision,
                    event_clarity, ST_Y(location) AS latitude, ST_X(location) AS longitude,
                    deaths_estimate_best, deaths_estimate_low, deaths_estimate_high,
                    retrieved_at
                FROM conflict_events
                WHERE source_id = ANY(%s)
                    AND (%s::integer IS NULL OR EXTRACT(YEAR FROM event_date_start) = %s)
                    AND (%s::text IS NULL OR country ILIKE ('%%' || %s || '%%'))
                    AND (%s::text IS NULL OR region ILIKE ('%%' || %s || '%%'))
                ORDER BY event_date_start DESC, id
                LIMIT %s OFFSET %s""",
                (*filter_parameters, limit, offset),
            )
            event_rows = await event_result.fetchall()
        return ConflictSnapshot(
            generated_at=datetime.now(UTC),
            year=year,
            country=normalized_country,
            region=normalized_region,
            offset=offset,
            total_count=total_count,
            sources=[
                ConflictSourceStatus(
                    source=source,
                    dataset_version=(
                        successful_runs[source.id]["source_revision"]
                        if source.id in successful_runs
                        else None
                    ),
                    last_successful_retrieved_at=(
                        successful_runs[source.id]["retrieved_at"]
                        if source.id in successful_runs
                        else None
                    ),
                    latest_run=(
                        IngestionRunSummary.model_validate(latest_by_source[source.id])
                        if source.id in latest_by_source
                        else None
                    ),
                )
                for source in sources
            ],
            events=[ConflictEvent.model_validate(row) for row in event_rows],
            limitations=[
                "UCDP candidate events are preliminary source-coded events, not verified facts; GED is a distinct annual dataset.",
                "Each release has its own temporal coverage; the latest available records do not represent the current time.",
                "Fatality values are UCDP-coded estimates and may be uncertain; they are not measures of event severity.",
                "Events retain their dataset and release; counts across datasets are not deduplicated or evidence of corroboration.",
                "Date and location precision are source codes; consult the linked UCDP codebook for definitions.",
                "UCDP source article text and headlines are not stored or redistributed by this application.",
            ],
        )

    async def read_conflict_trends(
        self,
        from_year: int,
        to_year: int,
    ) -> ConflictTrendSnapshot:
        if not self.dsn:
            raise StoreUnavailable(
                "PostGIS is required to serve conflict trends; no cached records are available"
            )
        sources = [UCDP_GED_SOURCE, UCDP_CANDIDATE_SOURCE]
        source_ids = [source.id for source in sources]
        async with await psycopg.AsyncConnection.connect(
            self.dsn, row_factory=dict_row, connect_timeout=4
        ) as conn:
            run_result = await conn.execute(
                """SELECT DISTINCT ON (source_id)
                    source_id, status, started_at, completed_at, retrieved_at,
                    accepted_count, quarantined_count, error, source_revision
                FROM ingest_runs
                WHERE source_id = ANY(%s)
                ORDER BY source_id, started_at DESC""",
                (source_ids,),
            )
            latest_by_source = {row["source_id"]: row for row in await run_result.fetchall()}
            successful_result = await conn.execute(
                """SELECT DISTINCT ON (source_id)
                    source_id, source_revision, retrieved_at
                FROM ingest_runs
                WHERE source_id = ANY(%s) AND status = 'succeeded'
                    AND source_revision IS NOT NULL
                ORDER BY source_id, started_at DESC""",
                (source_ids,),
            )
            successful_by_source = {
                row["source_id"]: row for row in await successful_result.fetchall()
            }
            if not successful_by_source:
                raise StoreUnavailable("UCDP conflict datasets have not completed an ingestion run")
            counts_result = await conn.execute(
                """SELECT source_id, EXTRACT(YEAR FROM event_date_start)::integer AS year,
                    count(*) AS record_count
                FROM conflict_events
                WHERE source_id = ANY(%s)
                    AND event_date_start >= make_date(%s, 1, 1)
                    AND event_date_start < make_date(%s + 1, 1, 1)
                GROUP BY source_id, year""",
                (source_ids, from_year, to_year),
            )
            counts_by_source_year = {
                (row["source_id"], row["year"]): row["record_count"]
                for row in await counts_result.fetchall()
            }

        return ConflictTrendSnapshot(
            generated_at=datetime.now(UTC),
            from_year=from_year,
            to_year=to_year,
            series=[
                ConflictTrendSeries(
                    source=source,
                    dataset_version=(
                        successful_by_source[source.id]["source_revision"]
                        if source.id in successful_by_source
                        else None
                    ),
                    last_successful_retrieved_at=(
                        successful_by_source[source.id]["retrieved_at"]
                        if source.id in successful_by_source
                        else None
                    ),
                    latest_run=(
                        IngestionRunSummary.model_validate(latest_by_source[source.id])
                        if source.id in latest_by_source
                        else None
                    ),
                    points=[
                        ConflictTrendPoint(
                            year=year,
                            record_count=counts_by_source_year.get((source.id, year), 0),
                        )
                        for year in range(from_year, to_year + 1)
                    ],
                )
                for source in sources
            ],
            limitations=[
                "Counts are records in the named UCDP release, not a measure of event severity.",
                "The GED and Candidate Events series are separate datasets with different coverage and definitions; they are not deduplicated or directly comparable.",
                "Zero means no matching records in that release and year, not evidence that no event occurred.",
                "Candidate Events are preliminary source-coded records, not verified facts.",
                "UCDP releases are periodic and are not real-time coverage.",
            ],
        )

    async def read(self):
        if not self.dsn:
            raise StoreUnavailable(
                "PostGIS is required to serve observations; synthetic fixtures are disabled"
            )
        async with await psycopg.AsyncConnection.connect(
            self.dsn, row_factory=dict_row, connect_timeout=4
        ) as conn:
            event_result = await conn.execute(
                """SELECT id,title,place AS detail,observed_at,provenance AS source,
                   ST_Y(location) AS latitude,ST_X(location) AS longitude
                   FROM geospatial_events
                   WHERE event_type = 'earthquake'
                   AND provenance <> 'SIBYL synthetic dataset'
                   ORDER BY observed_at DESC,id"""
            )
            event_rows = await event_result.fetchall()
            result = await conn.execute(
                """SELECT id,title,category,ST_Y(location) AS latitude,
                ST_X(location) AS longitude,observed_at,source,detail FROM observations
                WHERE source <> 'SIBYL synthetic dataset'
                ORDER BY observed_at DESC,id"""
            )
            observation_rows = await result.fetchall()
            return self.merge_observations(observation_rows, event_rows)
