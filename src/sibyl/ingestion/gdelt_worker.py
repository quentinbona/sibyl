import asyncio
import logging

from .gdelt import GDELTIngestionService
from .gdelt_registry import GDELT_SOURCE_ID
from .repository import IngestionRepository

log = logging.getLogger("sibyl.ingestion.gdelt")


async def run_gdelt_worker(database_url: str) -> None:
    repository = IngestionRepository(database_url)
    service = GDELTIngestionService(repository)
    while True:
        try:
            delay = await repository.seconds_until_next_poll(GDELT_SOURCE_ID)
            if delay:
                await asyncio.sleep(delay)
            result = await service.ingest()
            log.info(
                "GDELT metadata ingestion completed: accepted=%s quarantined=%s",
                result.accepted_count,
                result.quarantined_count,
            )
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("GDELT metadata ingestion failed")
            await asyncio.sleep(60)
