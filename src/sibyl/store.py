import json
from pathlib import Path

import psycopg
from psycopg.rows import dict_row

from .models import Observation


def fixtures():
    data = json.loads(Path(__file__).with_name("observations.json").read_text())
    return [Observation.model_validate(row) for row in data]


class Store:
    def __init__(self, dsn: str | None):
        self.dsn = dsn
        self.seed = fixtures()

    async def initialize(self):
        if self.dsn:
            async with await psycopg.AsyncConnection.connect(self.dsn) as conn:
                await conn.execute("CREATE EXTENSION IF NOT EXISTS postgis")
                await conn.execute("""CREATE TABLE IF NOT EXISTS observations (
                    id text PRIMARY KEY, title text NOT NULL, category text NOT NULL,
                    location geometry(Point,4326) NOT NULL, observed_at timestamptz NOT NULL,
                    source text NOT NULL, detail text NOT NULL)""")
                for row in self.seed:
                    await conn.execute(
                        """INSERT INTO observations VALUES
                        (%(id)s,%(title)s,%(category)s,ST_SetSRID(ST_MakePoint(%(longitude)s,%(latitude)s),4326),
                         %(observed_at)s,%(source)s,%(detail)s) ON CONFLICT(id) DO NOTHING""",
                        row.model_dump(),
                    )

    async def read(self):
        if not self.dsn:
            return sorted(self.seed, key=lambda row: row.observed_at, reverse=True)
        async with await psycopg.AsyncConnection.connect(
            self.dsn, row_factory=dict_row, connect_timeout=4
        ) as conn:
            result = await conn.execute("""SELECT id,title,category,ST_Y(location) AS latitude,
                ST_X(location) AS longitude,observed_at,source,detail FROM observations
                ORDER BY observed_at DESC,id""")
            return [Observation.model_validate(row) for row in await result.fetchall()]
