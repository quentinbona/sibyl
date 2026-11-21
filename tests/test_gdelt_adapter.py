import asyncio
from datetime import UTC, datetime
from uuid import uuid4

import httpx
import pytest

from sibyl.ingestion.gdelt import (
    GDELTDocAdapter,
    GDELTFetchError,
    GDELTIngestionService,
    GDELTTooManyRequests,
)
from sibyl.ingestion.gdelt_registry import (
    GDELT_ENDPOINT,
    GDELT_MAX_RESULTS,
    GDELT_MIN_POLL_INTERVAL_SECONDS,
    GDELT_QUERY_PARAMETERS,
    GDELT_RUN_REFERENCE,
    GDELT_SOURCE_ID,
)


def article(**updates):
    return {
        "title": "Reported diplomatic development",
        "url": "https://Publisher.Example/path?ref=gdelt#story",
        "seendate": "20261119T040000Z",
        "domain": "publisher.example",
        "language": "English",
        "sourcecountry": "United States",
        "snippet": "This story text must not be retained.",
        **updates,
    }


def test_gdelt_request_is_fixed_bounded_and_metadata_only():
    def handler(request):
        assert str(request.url).startswith(GDELT_ENDPOINT)
        assert request.url.params["query"] == GDELT_QUERY_PARAMETERS["query"]
        assert request.url.params["format"] == "json"
        assert request.url.params["timespan"] == GDELT_QUERY_PARAMETERS["timespan"]
        assert request.url.params["maxrecords"] == str(GDELT_MAX_RESULTS)
        assert request.url.params["mode"] == "ArtList"
        assert request.url.params["sort"] == "DateDesc"
        return httpx.Response(200, json={"articles": [article()]}, request=request)

    async def scenario():
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(handler), follow_redirects=False
        ) as client:
            payload = await GDELTDocAdapter(client=client).fetch()
        return GDELTDocAdapter().normalize(
            payload, retrieved_at=datetime(2026, 11, 19, 4, 1, tzinfo=UTC)
        )

    batch = asyncio.run(scenario())
    assert len(batch.articles) == 1
    metadata = batch.articles[0]
    assert str(metadata.publisher_url) == "https://publisher.example/path?ref=gdelt"
    assert metadata.publisher_domain == "publisher.example"
    assert metadata.source_seen_at == datetime(2026, 11, 19, 4, 0, tzinfo=UTC)
    assert not hasattr(metadata, "snippet")
    assert "story text" not in repr(metadata)


def test_gdelt_normalizer_discards_non_https_or_invalid_metadata_and_caps_results():
    payload = {
        "articles": [
            article(url="http://publisher.example/story"),
            article(title=""),
            *[article(url=f"https://publisher.example/{index}") for index in range(60)],
        ]
    }
    batch = GDELTDocAdapter().normalize(payload)

    assert len(batch.articles) == GDELT_MAX_RESULTS - 2
    assert batch.rejected_count == 14


def test_gdelt_429_is_not_retried_and_preserves_retry_after():
    calls = 0

    def handler(request):
        nonlocal calls
        calls += 1
        return httpx.Response(429, headers={"Retry-After": "2400"}, request=request)

    async def scenario():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            await GDELTDocAdapter(client=client).fetch()

    with pytest.raises(GDELTTooManyRequests) as error:
        asyncio.run(scenario())
    assert calls == 1
    assert error.value.retry_after_seconds == 2400


def test_gdelt_request_does_not_follow_redirects_even_with_redirecting_client():
    requested_hosts = []

    def handler(request):
        requested_hosts.append(request.url.host)
        return httpx.Response(
            302,
            headers={"Location": "https://not-gdelt.example/redirect"},
            request=request,
        )

    async def scenario():
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(handler), follow_redirects=True
        ) as client:
            await GDELTDocAdapter(client=client).fetch()

    with pytest.raises(GDELTFetchError, match="HTTP 302"):
        asyncio.run(scenario())
    assert requested_hosts == ["api.gdeltproject.org"]


class RecordingGDELTRepository:
    def __init__(self):
        self.run_id = uuid4()
        self.failed = None
        self.deferred = None
        self.persisted = False

    async def start_run(self, source, retrieval_reference, *, minimum_interval_seconds):
        assert source.id == GDELT_SOURCE_ID
        assert retrieval_reference == GDELT_RUN_REFERENCE
        assert minimum_interval_seconds == GDELT_MIN_POLL_INTERVAL_SECONDS
        return self.run_id

    async def defer_poll(self, source_id, seconds):
        self.deferred = (source_id, seconds)

    async def mark_failed(self, run_id, error):
        self.failed = (run_id, error)

    async def persist_gdelt_batch(self, run_id, batch):
        self.persisted = True


def test_429_records_failed_run_and_defers_poll_without_fallback():
    repository = RecordingGDELTRepository()

    async def handler(request):
        return httpx.Response(429, headers={"Retry-After": "2400"}, request=request)

    async def scenario():
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(handler), follow_redirects=False
        ) as client:
            service = GDELTIngestionService(repository, GDELTDocAdapter(client=client))
            await service.ingest()

    with pytest.raises(GDELTTooManyRequests):
        asyncio.run(scenario())
    assert repository.persisted is False
    assert repository.failed is not None
    assert repository.failed[0] == repository.run_id
    assert repository.deferred == (GDELT_SOURCE_ID, 2400)
