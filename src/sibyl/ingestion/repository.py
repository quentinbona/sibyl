from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

import psycopg
from psycopg.types.json import Jsonb

from .gdelt_registry import GDELT_PROVENANCE, GDELT_SOURCE_ID
from .models import GeospatialEvent, NormalizedBatch, SourceEntry

if TYPE_CHECKING:
    from .gdelt import GDELTBatch
    from .ucdp import UCDPBatch


class IngestionRepository:
    def __init__(self, dsn: str):
        self.dsn = dsn

    async def seconds_until_next_poll(self, source_id: str) -> float:
        async with await psycopg.AsyncConnection.connect(self.dsn) as connection:
            cursor = await connection.execute(
                "SELECT next_allowed_at FROM gdelt_poll_state WHERE source_id = %s",
                (source_id,),
            )
            row = await cursor.fetchone()
        if row is None:
            return 0
        return max(0, (row[0] - datetime.now(UTC)).total_seconds())

    async def seconds_until_source_refresh(self, source_id: str, interval_seconds: int) -> float:
        if interval_seconds <= 0:
            raise ValueError("interval_seconds must be positive")
        async with await psycopg.AsyncConnection.connect(self.dsn) as connection:
            cursor = await connection.execute(
                """SELECT max(retrieved_at) FROM ingest_runs
                WHERE source_id = %s AND status = 'succeeded' AND retrieved_at IS NOT NULL""",
                (source_id,),
            )
            row = await cursor.fetchone()
        if row is None or row[0] is None:
            return 0
        elapsed = (datetime.now(UTC) - row[0]).total_seconds()
        return max(0, interval_seconds - elapsed)

    async def start_run(
        self,
        source: SourceEntry,
        retrieval_reference: str,
        *,
        minimum_interval_seconds: int | None = None,
    ) -> UUID:
        run_id = uuid4()
        async with await psycopg.AsyncConnection.connect(self.dsn) as connection:
            async with connection.transaction():
                await connection.execute(
                    """INSERT INTO source_registry (
                        id, name, provider, kind, provenance, synthetic_only, spatial_reference,
                        license_or_access, attribution, retrieval_reference, refresh_policy,
                        spatial_coverage, temporal_coverage, access_method, validation_status,
                        review_notes, adapter_version
                    ) VALUES (
                        %(id)s, %(name)s, %(provider)s, %(kind)s, %(provenance)s, %(synthetic_only)s,
                        %(spatial_reference)s, %(license_or_access)s, %(attribution)s,
                        %(retrieval_reference)s, %(refresh_policy)s, %(spatial_coverage)s,
                        %(temporal_coverage)s, %(access_method)s, %(validation_status)s,
                        %(review_notes)s, %(adapter_version)s
                    ) ON CONFLICT (id) DO UPDATE SET
                        name = EXCLUDED.name,
                        provider = EXCLUDED.provider,
                        provenance = EXCLUDED.provenance,
                        license_or_access = EXCLUDED.license_or_access,
                        attribution = EXCLUDED.attribution,
                        retrieval_reference = EXCLUDED.retrieval_reference,
                        refresh_policy = EXCLUDED.refresh_policy,
                        spatial_coverage = EXCLUDED.spatial_coverage,
                        temporal_coverage = EXCLUDED.temporal_coverage,
                        access_method = EXCLUDED.access_method,
                        validation_status = EXCLUDED.validation_status,
                        review_notes = EXCLUDED.review_notes,
                        adapter_version = EXCLUDED.adapter_version,
                        updated_at = now()""",
                    {
                        **source.model_dump(exclude={"retrieval_reference"}),
                        "retrieval_reference": str(source.retrieval_reference),
                    },
                )
                cursor = await connection.execute(
                    """SELECT kind, provenance, synthetic_only, spatial_reference, validation_status
                    FROM source_registry WHERE id = %s""",
                    (source.id,),
                )
                stored_source = await cursor.fetchone()
                expected_source = (
                    source.kind,
                    source.provenance,
                    source.synthetic_only,
                    source.spatial_reference,
                    source.validation_status,
                )
                if stored_source != expected_source:
                    raise ValueError(f"source registry identity mismatch for {source.id}")
                if minimum_interval_seconds is not None:
                    await connection.execute(
                        """INSERT INTO gdelt_poll_state (source_id, next_allowed_at)
                        VALUES (%s, now() - interval '1 day')
                        ON CONFLICT (source_id) DO NOTHING""",
                        (source.id,),
                    )
                    poll_cursor = await connection.execute(
                        """SELECT next_allowed_at FROM gdelt_poll_state
                        WHERE source_id = %s FOR UPDATE""",
                        (source.id,),
                    )
                    next_allowed_at = (await poll_cursor.fetchone())[0]
                    started_at = datetime.now(UTC)
                    if next_allowed_at > started_at:
                        raise RuntimeError(
                            "GDELT polling interval has not elapsed; "
                            f"next request allowed at {next_allowed_at.isoformat()}"
                        )
                    await connection.execute(
                        """UPDATE gdelt_poll_state SET next_allowed_at = %s
                        WHERE source_id = %s""",
                        (
                            started_at + timedelta(seconds=minimum_interval_seconds),
                            source.id,
                        ),
                    )
                await connection.execute(
                    """INSERT INTO ingest_runs (
                        id, source_id, retrieval_reference, started_at, status
                    ) VALUES (%s, %s, %s, %s, 'running')""",
                    (run_id, source.id, retrieval_reference, datetime.now(UTC)),
                )
        return run_id

    async def defer_poll(self, source_id: str, seconds: int) -> None:
        async with await psycopg.AsyncConnection.connect(self.dsn) as connection:
            await connection.execute(
                """UPDATE gdelt_poll_state
                SET next_allowed_at = GREATEST(
                    next_allowed_at, now() + make_interval(secs => %s)
                )
                WHERE source_id = %s""",
                (seconds, source_id),
            )

    async def persist_gdelt_batch(self, run_id: UUID, batch: GDELTBatch) -> None:
        async with await psycopg.AsyncConnection.connect(self.dsn) as connection:
            async with connection.transaction():
                for article in batch.articles:
                    await connection.execute(
                        """INSERT INTO gdelt_articles (
                            id, source_id, external_id, title, publisher_url,
                            publisher_domain, source_seen_at, language, source_country,
                            retrieved_at, provenance, first_ingest_run_id,
                            last_ingest_run_id
                        ) VALUES (
                            %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                        ) ON CONFLICT (source_id, external_id) DO UPDATE SET
                            title = EXCLUDED.title,
                            publisher_url = EXCLUDED.publisher_url,
                            publisher_domain = EXCLUDED.publisher_domain,
                            source_seen_at = EXCLUDED.source_seen_at,
                            language = EXCLUDED.language,
                            source_country = EXCLUDED.source_country,
                            retrieved_at = EXCLUDED.retrieved_at,
                            provenance = EXCLUDED.provenance,
                            last_ingest_run_id = EXCLUDED.last_ingest_run_id,
                            updated_at = now()""",
                        (
                            article.id,
                            GDELT_SOURCE_ID,
                            article.id.removeprefix("gdelt-doc:"),
                            article.title,
                            str(article.publisher_url),
                            article.publisher_domain,
                            article.source_seen_at,
                            article.language,
                            article.source_country,
                            batch.retrieved_at,
                            GDELT_PROVENANCE,
                            run_id,
                            run_id,
                        ),
                    )
                await connection.execute(
                    """UPDATE ingest_runs SET
                        completed_at = now(), retrieved_at = %s, status = 'succeeded',
                        accepted_count = %s, quarantined_count = %s
                    WHERE id = %s AND status = 'running'""",
                    (batch.retrieved_at, len(batch.articles), batch.rejected_count, run_id),
                )

    async def persist_ucdp_batch(self, run_id: UUID, batch: UCDPBatch) -> None:
        if any(
            event.source_id != batch.source_id or event.dataset_version != batch.dataset_version
            for event in batch.events
        ):
            raise ValueError("UCDP batch events do not match batch provenance")
        async with await psycopg.AsyncConnection.connect(self.dsn) as connection:
            async with connection.transaction():
                event_query = """INSERT INTO conflict_events (
                            id, source_id, external_id, relation_id, dataset_version,
                            event_date_start, event_date_end, country, region, place,
                            conflict_name, type_of_violence, code_status, date_precision,
                            location_precision, event_clarity, latitude, longitude, location,
                            deaths_estimate_best, deaths_estimate_low, deaths_estimate_high,
                            retrieved_at, first_ingest_run_id, last_ingest_run_id
                        ) VALUES (
                            %(id)s, %(source_id)s, %(external_id)s, %(relation_id)s,
                            %(dataset_version)s, %(event_date_start)s, %(event_date_end)s,
                            %(country)s, %(region)s, %(place)s, %(conflict_name)s,
                            %(type_of_violence)s, %(code_status)s, %(date_precision)s,
                            %(location_precision)s, %(event_clarity)s, %(latitude)s,
                            %(longitude)s,
                            CASE WHEN %(longitude)s IS NULL THEN NULL ELSE
                                ST_SetSRID(
                                    ST_MakePoint(%(longitude)s, %(latitude)s), 4326
                                )
                            END,
                            %(deaths_estimate_best)s, %(deaths_estimate_low)s,
                            %(deaths_estimate_high)s, %(retrieved_at)s, %(run_id)s, %(run_id)s
                        ) ON CONFLICT (source_id, external_id) DO UPDATE SET
                            id = EXCLUDED.id,
                            relation_id = EXCLUDED.relation_id,
                            dataset_version = EXCLUDED.dataset_version,
                            event_date_start = EXCLUDED.event_date_start,
                            event_date_end = EXCLUDED.event_date_end,
                            country = EXCLUDED.country,
                            region = EXCLUDED.region,
                            place = EXCLUDED.place,
                            conflict_name = EXCLUDED.conflict_name,
                            type_of_violence = EXCLUDED.type_of_violence,
                            code_status = EXCLUDED.code_status,
                            date_precision = EXCLUDED.date_precision,
                            location_precision = EXCLUDED.location_precision,
                            event_clarity = EXCLUDED.event_clarity,
                            latitude = EXCLUDED.latitude,
                            longitude = EXCLUDED.longitude,
                            location = EXCLUDED.location,
                            deaths_estimate_best = EXCLUDED.deaths_estimate_best,
                            deaths_estimate_low = EXCLUDED.deaths_estimate_low,
                            deaths_estimate_high = EXCLUDED.deaths_estimate_high,
                            retrieved_at = EXCLUDED.retrieved_at,
                            last_ingest_run_id = EXCLUDED.last_ingest_run_id,
                            updated_at = now()
                        WHERE string_to_array(EXCLUDED.dataset_version, '.')::int[] >=
                            string_to_array(conflict_events.dataset_version, '.')::int[]"""

                async with connection.cursor() as cursor:
                    await cursor.executemany(
                        event_query,
                        (
                            {
                                **event.model_dump(exclude={"latitude", "longitude"}),
                                "source_id": batch.source_id,
                                "latitude": event.latitude,
                                "longitude": event.longitude,
                                "retrieved_at": batch.retrieved_at,
                                "run_id": run_id,
                            }
                            for event in batch.events
                        ),
                    )
                for record in batch.rejected:
                    await connection.execute(
                        """INSERT INTO ucdp_ingestion_quarantine (
                            source_id, record_hash, external_id, reason,
                            first_ingest_run_id, last_ingest_run_id,
                            first_seen_at, last_seen_at
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (source_id, record_hash) DO UPDATE SET
                            external_id = EXCLUDED.external_id,
                            reason = EXCLUDED.reason,
                            last_ingest_run_id = EXCLUDED.last_ingest_run_id,
                            last_seen_at = EXCLUDED.last_seen_at,
                            occurrence_count =
                                ucdp_ingestion_quarantine.occurrence_count + 1""",
                        (
                            batch.source_id,
                            record.record_hash,
                            record.external_id,
                            record.reason,
                            run_id,
                            run_id,
                            batch.retrieved_at,
                            batch.retrieved_at,
                        ),
                    )
                await connection.execute(
                    """UPDATE ingest_runs SET
                        completed_at = now(), retrieved_at = %s, source_revision = %s,
                        status = 'succeeded', accepted_count = %s, quarantined_count = %s
                    WHERE id = %s AND status = 'running'""",
                    (
                        batch.retrieved_at,
                        batch.dataset_version,
                        len(batch.events),
                        len(batch.rejected),
                        run_id,
                    ),
                )

    async def persist_batch(self, run_id: UUID, batch: NormalizedBatch) -> None:
        async with await psycopg.AsyncConnection.connect(self.dsn) as connection:
            async with connection.transaction():
                for event in batch.events:
                    await self._upsert_event(connection, run_id, event)
                for record in batch.quarantined:
                    await connection.execute(
                        """INSERT INTO ingestion_quarantine (
                            source_id, external_id, record_hash, reason, payload,
                            first_ingest_run_id, last_ingest_run_id, first_seen_at, last_seen_at
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (source_id, record_hash) DO UPDATE SET
                            external_id = EXCLUDED.external_id,
                            reason = EXCLUDED.reason,
                            payload = EXCLUDED.payload,
                            last_ingest_run_id = EXCLUDED.last_ingest_run_id,
                            last_seen_at = EXCLUDED.last_seen_at,
                            occurrence_count = ingestion_quarantine.occurrence_count + 1""",
                        (
                            record.source_id,
                            record.external_id,
                            record.record_hash,
                            record.reason,
                            Jsonb(record.payload),
                            run_id,
                            run_id,
                            record.quarantined_at,
                            record.quarantined_at,
                        ),
                    )
                await connection.execute(
                    """UPDATE ingest_runs SET
                        completed_at = now(), retrieved_at = %s, source_revision = %s,
                        status = 'succeeded', accepted_count = %s, quarantined_count = %s
                    WHERE id = %s AND status = 'running'""",
                    (
                        batch.retrieved_at,
                        batch.source_revision,
                        len(batch.events),
                        len(batch.quarantined),
                        run_id,
                    ),
                )

    async def mark_failed(self, run_id: UUID, error: str) -> None:
        async with await psycopg.AsyncConnection.connect(self.dsn) as connection:
            await connection.execute(
                """UPDATE ingest_runs SET completed_at = now(), status = 'failed', error = %s
                WHERE id = %s AND status = 'running'""",
                (error[:2000], run_id),
            )

    @staticmethod
    async def _upsert_event(
        connection: psycopg.AsyncConnection, run_id: UUID, event: GeospatialEvent
    ) -> None:
        await connection.execute(
            """INSERT INTO geospatial_events (
                id, model_version, source_id, external_id, event_type, title, place,
                observed_at, source_updated_at, retrieved_at, location, depth_km,
                magnitude, event_url, status, provenance, source_payload,
                first_ingest_run_id, last_ingest_run_id
            ) VALUES (
                %(id)s, %(model_version)s, %(source_id)s, %(external_id)s, %(event_type)s,
                %(title)s, %(place)s, %(observed_at)s, %(source_updated_at)s, %(retrieved_at)s,
                ST_SetSRID(ST_MakePoint(%(longitude)s, %(latitude)s), 4326), %(depth_km)s,
                %(magnitude)s, %(event_url)s, %(status)s, %(provenance)s, %(source_payload)s,
                %(run_id)s, %(run_id)s
            ) ON CONFLICT (source_id, external_id) DO UPDATE SET
                model_version = EXCLUDED.model_version,
                title = EXCLUDED.title,
                place = EXCLUDED.place,
                observed_at = EXCLUDED.observed_at,
                source_updated_at = EXCLUDED.source_updated_at,
                retrieved_at = EXCLUDED.retrieved_at,
                location = EXCLUDED.location,
                depth_km = EXCLUDED.depth_km,
                magnitude = EXCLUDED.magnitude,
                event_url = EXCLUDED.event_url,
                status = EXCLUDED.status,
                provenance = EXCLUDED.provenance,
                source_payload = EXCLUDED.source_payload,
                last_ingest_run_id = EXCLUDED.last_ingest_run_id,
                updated_at = now()
            WHERE EXCLUDED.source_updated_at >= geospatial_events.source_updated_at""",
            {
                **event.model_dump(
                    exclude={"event_url", "source_payload", "longitude", "latitude"}
                ),
                "event_url": str(event.event_url),
                "source_payload": Jsonb(event.source_payload),
                "longitude": event.longitude,
                "latitude": event.latitude,
                "run_id": run_id,
            },
        )
