from pathlib import Path

import psycopg


class MigrationRunner:
    def __init__(self, dsn: str, directory: Path | None = None):
        self.dsn = dsn
        self.directory = directory or Path(__file__).with_name("migrations")

    async def apply(self) -> list[str]:
        applied: list[str] = []
        async with await psycopg.AsyncConnection.connect(self.dsn) as connection:
            async with connection.transaction():
                await connection.execute(
                    """CREATE TABLE IF NOT EXISTS schema_migrations (
                        version text PRIMARY KEY,
                        applied_at timestamptz NOT NULL DEFAULT now()
                    )"""
                )
                await connection.execute(
                    "SELECT pg_advisory_xact_lock(hashtext('sibyl_schema_migrations'))"
                )
                cursor = await connection.execute("SELECT version FROM schema_migrations")
                existing = {row[0] for row in await cursor.fetchall()}
                for migration in sorted(self.directory.glob("*.sql")):
                    if migration.name in existing:
                        continue
                    await connection.execute(migration.read_text())
                    await connection.execute(
                        "INSERT INTO schema_migrations (version) VALUES (%s)",
                        (migration.name,),
                    )
                    applied.append(migration.name)
        return applied
