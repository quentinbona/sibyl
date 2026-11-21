import logging

from .models import IngestionResult
from .registry import USGS_SOURCE
from .repository import IngestionRepository
from .usgs import USGSGeoJSONAdapter

log = logging.getLogger("sibyl.ingestion")


class USGSIngestionService:
    def __init__(
        self,
        repository: IngestionRepository,
        adapter: USGSGeoJSONAdapter | None = None,
    ):
        self.repository = repository
        self.adapter = adapter or USGSGeoJSONAdapter()

    async def ingest(self, feed_url: str) -> IngestionResult:
        if USGS_SOURCE.validation_status != "approved":
            raise RuntimeError("USGS source registry entry is not approved")
        run_id = await self.repository.start_run(USGS_SOURCE, feed_url)
        try:
            payload = await self.adapter.fetch(feed_url)
            batch = self.adapter.normalize(payload)
            await self.repository.persist_batch(run_id, batch)
        except Exception as exc:
            try:
                await self.repository.mark_failed(run_id, str(exc))
            except Exception:
                log.exception("failed to record ingestion failure", extra={"run_id": str(run_id)})
            raise
        return IngestionResult(
            run_id=str(run_id),
            source_id=USGS_SOURCE.id,
            status="succeeded",
            retrieved_at=batch.retrieved_at,
            accepted_count=len(batch.events),
            quarantined_count=len(batch.quarantined),
        )
