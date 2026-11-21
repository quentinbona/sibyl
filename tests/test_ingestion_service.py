import asyncio
from uuid import uuid4

import pytest

from sibyl.ingestion.registry import USGS_DEFAULT_FEED_URL
from sibyl.ingestion.service import USGSIngestionService
from sibyl.ingestion.usgs import USGSFetchError


class FailingAdapter:
    async def fetch(self, url):
        raise USGSFetchError(f"failed to fetch {url}")


class RecordingRepository:
    def __init__(self):
        self.run_id = uuid4()
        self.failed = None
        self.persisted = False

    async def start_run(self, source, retrieval_reference):
        return self.run_id

    async def persist_batch(self, run_id, batch):
        self.persisted = True

    async def mark_failed(self, run_id, error):
        self.failed = (run_id, error)


def test_ingestion_failure_is_recorded_without_persisting_records():
    repository = RecordingRepository()
    service = USGSIngestionService(repository, FailingAdapter())

    with pytest.raises(USGSFetchError):
        asyncio.run(service.ingest(USGS_DEFAULT_FEED_URL))

    assert repository.persisted is False
    assert repository.failed is not None
    assert repository.failed[0] == repository.run_id
