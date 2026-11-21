import argparse
import asyncio
import json
import os

from sibyl.migrations import MigrationRunner

from .gdelt import GDELTDocAdapter, GDELTIngestionService
from .repository import IngestionRepository


def parser() -> argparse.ArgumentParser:
    command = argparse.ArgumentParser(description="Ingest bounded GDELT DOC 2.0 article metadata")
    command.add_argument(
        "--database-url",
        default=os.getenv("DATABASE_URL"),
        help="PostgreSQL/PostGIS DSN. Defaults to DATABASE_URL.",
    )
    command.add_argument("--timeout", type=float, default=10)
    return command


async def run(database_url: str, timeout: float) -> dict:
    await MigrationRunner(database_url).apply()
    service = GDELTIngestionService(
        IngestionRepository(database_url),
        GDELTDocAdapter(timeout_seconds=timeout),
    )
    result = await service.ingest()
    return result.model_dump(mode="json")


def main() -> None:
    args = parser().parse_args()
    if not args.database_url:
        raise SystemExit("DATABASE_URL or --database-url is required for public ingestion")
    result = asyncio.run(run(args.database_url, args.timeout))
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
