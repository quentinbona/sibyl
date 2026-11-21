import asyncio
import json
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest
from pydantic import ValidationError

from sibyl.ingestion.models import SourceEntry
from sibyl.ingestion.registry import USGS_DEFAULT_FEED_URL, USGS_PROVENANCE, USGS_SOURCE_ID
from sibyl.ingestion.usgs import USGSFeedError, USGSFetchError, USGSGeoJSONAdapter

FIXTURE = Path(__file__).parent / "fixtures" / "usgs_feed.geojson"


def fixture_payload():
    return json.loads(FIXTURE.read_text())


def test_adapter_normalizes_valid_events_and_quarantines_malformed_records():
    retrieved_at = datetime(2026, 11, 19, 7, 0, tzinfo=UTC)

    batch = USGSGeoJSONAdapter().normalize(fixture_payload(), retrieved_at=retrieved_at)

    assert batch.source_revision == "1763510400000"
    assert len(batch.events) == 1
    assert len(batch.quarantined) == 2
    event = batch.events[0]
    assert event.id == f"{USGS_SOURCE_ID}:test001"
    assert event.external_id == "test001"
    assert event.provenance == USGS_PROVENANCE
    assert event.observed_at == datetime(2025, 11, 18, 23, 0, tzinfo=UTC)
    assert event.longitude == -122.45
    assert event.latitude == 37.74
    assert {record.external_id for record in batch.quarantined} == {"test002", None}


def test_adapter_rejects_invalid_feed_envelopes():
    with pytest.raises(USGSFeedError, match="FeatureCollection"):
        USGSGeoJSONAdapter().normalize({"type": "Feature", "features": []})


def test_adapter_fetches_with_mocked_http_response():
    async def scenario():
        transport = httpx.MockTransport(
            lambda request: httpx.Response(200, json=fixture_payload(), request=request)
        )
        async with httpx.AsyncClient(transport=transport) as client:
            return await USGSGeoJSONAdapter(client=client).fetch(USGS_DEFAULT_FEED_URL)

    assert asyncio.run(scenario())["metadata"]["count"] == 3


def test_adapter_retries_bounded_transient_failures():
    attempts = 0

    def handler(request):
        nonlocal attempts
        attempts += 1
        if attempts < 3:
            return httpx.Response(503, request=request)
        return httpx.Response(200, json=fixture_payload(), request=request)

    async def scenario():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            adapter = USGSGeoJSONAdapter(client=client, max_attempts=3, backoff_seconds=0)
            return await adapter.fetch(USGS_DEFAULT_FEED_URL)

    assert asyncio.run(scenario())["type"] == "FeatureCollection"
    assert attempts == 3


def test_adapter_stops_after_retry_limit():
    attempts = 0

    def handler(request):
        nonlocal attempts
        attempts += 1
        return httpx.Response(503, request=request)

    async def scenario():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            adapter = USGSGeoJSONAdapter(client=client, max_attempts=2, backoff_seconds=0)
            await adapter.fetch(USGS_DEFAULT_FEED_URL)

    with pytest.raises(USGSFetchError, match="after 2 attempts"):
        asyncio.run(scenario())
    assert attempts == 2


def test_adapter_rejects_unapproved_feed_hosts_without_http_request():
    with pytest.raises(USGSFetchError, match="approved USGS"):
        asyncio.run(USGSGeoJSONAdapter().fetch("https://example.test/feed.geojson"))


def test_public_source_cannot_use_synthetic_provenance():
    with pytest.raises(ValidationError, match="cannot use SIBYL synthetic provenance"):
        SourceEntry(
            id="invalid-public-source",
            name="Invalid public source",
            provider="Example provider",
            kind="public_dataset",
            provenance="SIBYL synthetic dataset",
            synthetic_only=False,
            spatial_reference="EPSG:4326",
            license_or_access="Public domain",
            attribution="Example attribution",
            retrieval_reference="https://example.test/feed",
            spatial_coverage="Global",
            temporal_coverage="Test fixture",
            access_method="HTTPS",
            refresh_policy=None,
            validation_status="approved",
            review_notes="Invalid fixture for validation testing",
            adapter_version="1.0.0",
        )
