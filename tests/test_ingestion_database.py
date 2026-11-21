import asyncio
import csv
import io
import json
import os
import zipfile
from pathlib import Path

import httpx
import psycopg
import pytest

from sibyl.ingestion.gdelt import GDELTDocAdapter, GDELTIngestionService
from sibyl.ingestion.gdelt_registry import GDELT_SOURCE_ID
from sibyl.ingestion.models import NormalizedBatch
from sibyl.ingestion.registry import USGS_DEFAULT_FEED_URL, USGS_SOURCE, USGS_SOURCE_ID
from sibyl.ingestion.repository import IngestionRepository
from sibyl.ingestion.service import USGSIngestionService
from sibyl.ingestion.ucdp import UCDPCandidateAdapter, UCDPGEDAdapter
from sibyl.ingestion.ucdp_registry import (
    UCDP_CANDIDATE_SOURCE,
    UCDP_CANDIDATE_SOURCE_ID,
    UCDP_GED_SOURCE,
    UCDP_GED_SOURCE_ID,
)
from sibyl.ingestion.usgs import USGSGeoJSONAdapter
from sibyl.migrations import MigrationRunner
from sibyl.store import Store

FIXTURE = Path(__file__).parent / "fixtures" / "usgs_feed.geojson"
TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")

pytestmark = pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL is not set")


async def reset_source_data(dsn):
    async with await psycopg.AsyncConnection.connect(dsn) as connection:
        await connection.execute(
            "DELETE FROM geospatial_events WHERE source_id = %s", (USGS_SOURCE_ID,)
        )
        await connection.execute(
            "DELETE FROM ingestion_quarantine WHERE source_id = %s", (USGS_SOURCE_ID,)
        )
        await connection.execute("DELETE FROM ingest_runs WHERE source_id = %s", (USGS_SOURCE_ID,))
        await connection.execute("DELETE FROM source_registry WHERE id = %s", (USGS_SOURCE_ID,))


async def reset_gdelt_data(dsn):
    async with await psycopg.AsyncConnection.connect(dsn) as connection:
        await connection.execute(
            "DELETE FROM gdelt_articles WHERE source_id = %s", (GDELT_SOURCE_ID,)
        )
        await connection.execute(
            "DELETE FROM gdelt_poll_state WHERE source_id = %s", (GDELT_SOURCE_ID,)
        )
        await connection.execute("DELETE FROM ingest_runs WHERE source_id = %s", (GDELT_SOURCE_ID,))
        await connection.execute("DELETE FROM source_registry WHERE id = %s", (GDELT_SOURCE_ID,))


def test_migrations_and_repeated_ingestion_are_idempotent():
    async def scenario():
        dsn = TEST_DATABASE_URL
        await MigrationRunner(dsn).apply()
        assert await MigrationRunner(dsn).apply() == []
        await reset_source_data(dsn)
        payload = json.loads(FIXTURE.read_text())
        transport = httpx.MockTransport(
            lambda request: httpx.Response(200, json=payload, request=request)
        )
        async with httpx.AsyncClient(transport=transport) as client:
            service = USGSIngestionService(
                IngestionRepository(dsn),
                USGSGeoJSONAdapter(client=client, backoff_seconds=0),
            )
            first = await service.ingest(USGS_DEFAULT_FEED_URL)
            second = await service.ingest(USGS_DEFAULT_FEED_URL)

        async with await psycopg.AsyncConnection.connect(dsn) as connection:
            event_count = (
                await (
                    await connection.execute(
                        "SELECT count(*) FROM geospatial_events WHERE source_id = %s",
                        (USGS_SOURCE_ID,),
                    )
                ).fetchone()
            )[0]
            run_count = (
                await (
                    await connection.execute(
                        "SELECT count(*) FROM ingest_runs WHERE source_id = %s",
                        (USGS_SOURCE_ID,),
                    )
                ).fetchone()
            )[0]
            quarantine = await (
                await connection.execute(
                    """SELECT count(*), sum(occurrence_count) FROM ingestion_quarantine
                    WHERE source_id = %s""",
                    (USGS_SOURCE_ID,),
                )
            ).fetchone()
            indexes = {
                row[0]
                for row in await (
                    await connection.execute(
                        """SELECT indexname FROM pg_indexes
                        WHERE tablename = 'geospatial_events'"""
                    )
                ).fetchall()
            }
        await reset_source_data(dsn)
        return first, second, event_count, run_count, quarantine, indexes

    first, second, event_count, run_count, quarantine, indexes = asyncio.run(scenario())

    assert first.accepted_count == second.accepted_count == 1
    assert first.quarantined_count == second.quarantined_count == 2
    assert event_count == 1
    assert run_count == 2
    assert quarantine == (2, 4)
    assert "geospatial_events_location_gix" in indexes
    assert "geospatial_events_source_id_external_id_key" in indexes


def test_failed_batch_rolls_back_all_event_changes():
    async def scenario():
        dsn = TEST_DATABASE_URL
        await MigrationRunner(dsn).apply()
        await reset_source_data(dsn)
        repository = IngestionRepository(dsn)
        adapter = USGSGeoJSONAdapter()
        batch = adapter.normalize(json.loads(FIXTURE.read_text()))
        valid = batch.events[0]
        invalid = valid.model_copy(
            update={"id": "missing-source:test001", "source_id": "missing-source"}
        )
        failing_batch = NormalizedBatch(
            source_revision=batch.source_revision,
            retrieved_at=batch.retrieved_at,
            events=[valid, invalid],
            quarantined=[],
        )
        run_id = await repository.start_run(USGS_SOURCE, USGS_DEFAULT_FEED_URL)
        with pytest.raises(psycopg.errors.ForeignKeyViolation):
            await repository.persist_batch(run_id, failing_batch)
        await repository.mark_failed(run_id, "forced foreign-key failure")
        async with await psycopg.AsyncConnection.connect(dsn) as connection:
            event_count = (
                await (
                    await connection.execute("SELECT count(*) FROM geospatial_events")
                ).fetchone()
            )[0]
            status = (
                await (
                    await connection.execute(
                        "SELECT status FROM ingest_runs WHERE id = %s", (run_id,)
                    )
                ).fetchone()
            )[0]
        await reset_source_data(dsn)
        return event_count, status

    event_count, status = asyncio.run(scenario())

    assert event_count == 0
    assert status == "failed"


def test_gdelt_metadata_persists_searches_and_enforces_poll_interval():
    async def scenario():
        dsn = TEST_DATABASE_URL
        await MigrationRunner(dsn).apply()
        await reset_gdelt_data(dsn)
        payload = {
            "articles": [
                {
                    "title": "Reported diplomatic discussion",
                    "url": "https://publisher.example/report",
                    "seendate": "20261119T040000Z",
                    "language": "English",
                    "sourcecountry": "United States",
                }
            ]
        }
        transport = httpx.MockTransport(
            lambda request: httpx.Response(200, json=payload, request=request)
        )
        try:
            async with httpx.AsyncClient(transport=transport, follow_redirects=False) as client:
                service = GDELTIngestionService(
                    IngestionRepository(dsn),
                    GDELTDocAdapter(client=client),
                )
                result = await service.ingest()
                with pytest.raises(RuntimeError, match="polling interval has not elapsed"):
                    await service.ingest()

            news = await Store(dsn).read_news("diplomatic", 10)
            empty_search = await Store(dsn).read_news("unmatched", 10)
            sources = await Store(dsn).source_catalog()
            gdelt = next(source for source in sources if source.source.id == GDELT_SOURCE_ID)
            cooldown = await IngestionRepository(dsn).seconds_until_next_poll(GDELT_SOURCE_ID)
            return result, news, empty_search, gdelt, cooldown
        finally:
            await reset_gdelt_data(dsn)

    result, news, empty_search, gdelt, cooldown = asyncio.run(scenario())

    assert result.accepted_count == 1
    assert len(news.articles) == 1
    assert news.articles[0].title == "Reported diplomatic discussion"
    assert news.latest_run.status == "succeeded"
    assert empty_search.articles == []
    assert gdelt.latest_run.status == "succeeded"
    assert cooldown > 800


def test_ucdp_ged_and_candidate_events_persist_as_separate_sources():
    async def scenario():
        dsn = TEST_DATABASE_URL
        await MigrationRunner(dsn).apply()
        source_ids = [UCDP_GED_SOURCE_ID, UCDP_CANDIDATE_SOURCE_ID]

        async def cleanup():
            async with await psycopg.AsyncConnection.connect(dsn) as connection:
                await connection.execute(
                    "DELETE FROM conflict_events WHERE source_id = ANY(%s)", (source_ids,)
                )
                await connection.execute(
                    "DELETE FROM ucdp_ingestion_quarantine WHERE source_id = ANY(%s)",
                    (source_ids,),
                )
                await connection.execute(
                    "DELETE FROM ingest_runs WHERE source_id = ANY(%s)", (source_ids,)
                )
                await connection.execute(
                    "DELETE FROM source_registry WHERE id = ANY(%s)", (source_ids,)
                )

        await cleanup()
        columns = [
            "id",
            "relid",
            "type_of_violence",
            "code_status",
            "where_prec",
            "where_description",
            "country",
            "region",
            "conflict_name",
            "event_clarity",
            "date_prec",
            "date_start",
            "date_end",
            "latitude",
            "longitude",
            "best",
            "low",
            "high",
        ]

        def csv_content(start_date):
            output = io.StringIO(newline="")
            writer = csv.DictWriter(output, fieldnames=columns)
            writer.writeheader()
            writer.writerow(
                {
                    "id": "42",
                    "relid": "TEST-2025-1",
                    "type_of_violence": "1",
                    "code_status": "Clear",
                    "where_prec": "1",
                    "where_description": "Test place",
                    "country": "Test country",
                    "region": "Test region",
                    "conflict_name": "Test conflict",
                    "event_clarity": "1",
                    "date_prec": "1",
                    "date_start": f"{start_date} 00:00:00.000",
                    "date_end": f"{start_date} 00:00:00.000",
                    "latitude": "34.5",
                    "longitude": "70.5",
                    "best": "4",
                    "low": "2",
                    "high": "6",
                }
            )
            return output.getvalue().encode()

        archive_content = io.BytesIO()
        with zipfile.ZipFile(archive_content, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("ged.csv", csv_content("2025-05-01"))

        repository = IngestionRepository(dsn)
        ged_batch = UCDPGEDAdapter().normalize(archive_content.getvalue())
        candidate_batch = UCDPCandidateAdapter().normalize(csv_content("2026-09-21"))
        try:
            for source, batch in [
                (UCDP_GED_SOURCE, ged_batch),
                (UCDP_CANDIDATE_SOURCE, candidate_batch),
            ]:
                run_id = await repository.start_run(source, str(source.retrieval_reference))
                await repository.persist_ucdp_batch(run_id, batch)

            snapshot = await Store(dsn).read_conflicts(None, None, None, 100)
            ged_snapshot = await Store(dsn).read_conflicts(
                None, None, None, 100, source_id=UCDP_GED_SOURCE_ID
            )
            trends = await Store(dsn).read_conflict_trends(2025, 2026)
            event_sources = {event.source_id for event in snapshot.events}
            trend_counts = {
                series.source.id: {point.year: point.record_count for point in series.points}
                for series in trends.series
            }
            assert snapshot.total_count == 2
            assert event_sources == set(source_ids)
            assert ged_snapshot.total_count == 1
            assert {event.source_id for event in ged_snapshot.events} == {UCDP_GED_SOURCE_ID}
            assert {status.dataset_version for status in snapshot.sources} == {"26.1", "26.0.9"}
            assert trend_counts[UCDP_GED_SOURCE_ID] == {2025: 1, 2026: 0}
            assert trend_counts[UCDP_CANDIDATE_SOURCE_ID] == {2025: 0, 2026: 1}
        finally:
            await cleanup()

    asyncio.run(scenario())
