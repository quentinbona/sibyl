import argparse
import asyncio
import json
import os

from sibyl.migrations import MigrationRunner

from .registry import USGS_DEFAULT_FEED_URL
from .repository import IngestionRepository
from .service import USGSIngestionService
from .usgs import USGSGeoJSONAdapter


def parser() -> argparse.ArgumentParser:
    command = argparse.ArgumentParser(description="Ingest public geospatial data into SIBYL")
    command.add_argument(
        "--database-url",
        default=os.getenv("DATABASE_URL"),
        help="PostgreSQL/PostGIS DSN. Defaults to DATABASE_URL.",
    )
    command.add_argument(
        "--feed-url",
        default=os.getenv("USGS_FEED_URL", USGS_DEFAULT_FEED_URL),
        help="Approved USGS GeoJSON summary feed URL.",
    )
    command.add_argument("--timeout", type=float, default=10)
    command.add_argument("--attempts", type=int, default=3)
    return command


async def run(database_url: str, feed_url: str, timeout: float, attempts: int) -> dict:
    await MigrationRunner(database_url).apply()
    adapter = USGSGeoJSONAdapter(timeout_seconds=timeout, max_attempts=attempts)
    service = USGSIngestionService(IngestionRepository(database_url), adapter)
    result = await service.ingest(feed_url)
    return result.model_dump(mode="json")


def main() -> None:
    args = parser().parse_args()
    if not args.database_url:
        raise SystemExit("DATABASE_URL or --database-url is required for public ingestion")
    result = asyncio.run(run(args.database_url, args.feed_url, args.timeout, args.attempts))
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
