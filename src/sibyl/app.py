import asyncio
import json
import logging
import os
import time
from contextlib import asynccontextmanager, suppress
from datetime import UTC, datetime
from typing import Literal

import psycopg
from fastapi import FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect

from .ingestion.gdelt_worker import run_gdelt_worker
from .ingestion.ucdp import run_ucdp_worker
from .ingestion.world_bank import WorldBankAdapter, WorldBankCountryNotFound, WorldBankError
from .models import (
    ConflictSnapshot,
    ConflictTrendSnapshot,
    CountryProfile,
    NewsSnapshot,
    Snapshot,
    SourceCatalogEntry,
)
from .store import Store, StoreUnavailable

log = logging.getLogger("sibyl")
log.setLevel(logging.INFO)
if not log.handlers:
    log.addHandler(logging.StreamHandler())
log.propagate = False


@asynccontextmanager
async def lifespan(app):
    app.state.store = Store(os.getenv("DATABASE_URL"))
    app.state.world_bank_adapter = WorldBankAdapter()
    await app.state.store.initialize()
    workers = []
    if app.state.store.dsn:
        workers.extend(
            [
                asyncio.create_task(run_gdelt_worker(app.state.store.dsn)),
                asyncio.create_task(run_ucdp_worker(app.state.store.dsn)),
            ]
        )
    try:
        yield
    finally:
        for worker in workers:
            worker.cancel()
        if workers:
            with suppress(asyncio.CancelledError):
                await asyncio.gather(*workers, return_exceptions=True)


app = FastAPI(title="SIBYL", version="1.0.0", lifespan=lifespan)


@app.middleware("http")
async def record(request: Request, call_next):
    start = time.monotonic()
    status = 500
    try:
        response = await call_next(request)
        status = response.status_code
        return response
    finally:
        log.info(
            json.dumps(
                dict(
                    event="http_request",
                    timestamp=datetime.now(UTC).isoformat(),
                    method=request.method,
                    path=request.url.path,
                    status=status,
                    duration_ms=round((time.monotonic() - start) * 1000, 2),
                )
            )
        )


async def snapshot():
    try:
        rows = await app.state.store.read()
    except psycopg.Error as exc:
        raise HTTPException(503, "Observation store unavailable") from exc
    except StoreUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc
    return Snapshot(generated_at=datetime.now(UTC), observations=rows)


@app.get("/api/health")
async def health():
    data = await snapshot()
    return dict(
        status="ok",
        storage="postgis" if app.state.store.dsn else "fixture",
        timestamp=data.generated_at,
    )


@app.get("/api/observations", response_model=Snapshot)
async def observations():
    return await snapshot()


@app.get("/api/v1/sources", response_model=list[SourceCatalogEntry])
async def sources():
    try:
        return await app.state.store.source_catalog()
    except psycopg.Error as exc:
        raise HTTPException(503, "Source catalog unavailable") from exc


@app.get("/api/v1/news", response_model=NewsSnapshot)
async def news(
    q: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=50, ge=1, le=100),
):
    try:
        return await app.state.store.read_news(q, limit)
    except psycopg.Error as exc:
        raise HTTPException(503, "Public news store unavailable") from exc
    except StoreUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc


@app.get("/api/v1/conflicts/events", response_model=ConflictSnapshot)
async def conflict_events(
    year: int | None = Query(default=None, ge=1989, le=2200),
    country: str | None = Query(default=None, min_length=1, max_length=120),
    region: str | None = Query(default=None, min_length=1, max_length=120),
    source_id: Literal["ucdp-ged", "ucdp-candidate-events"] | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=500_000),
):
    try:
        return await app.state.store.read_conflicts(year, country, region, limit, offset, source_id)
    except psycopg.Error as exc:
        raise HTTPException(503, "UCDP conflict store unavailable") from exc
    except StoreUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc


@app.get("/api/v1/conflicts/trends", response_model=ConflictTrendSnapshot)
async def conflict_trends(
    from_year: int = Query(default=1989, ge=1989, le=2200),
    to_year: int | None = Query(default=None, ge=1989, le=2200),
):
    to_year = to_year or datetime.now(UTC).year
    if to_year < from_year:
        raise HTTPException(422, "to_year must be greater than or equal to from_year")
    if to_year - from_year > 99:
        raise HTTPException(422, "The requested trend range cannot exceed 100 years")
    try:
        return await app.state.store.read_conflict_trends(from_year, to_year)
    except psycopg.Error as exc:
        raise HTTPException(503, "UCDP trend store unavailable") from exc
    except StoreUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc


@app.get("/api/v1/countries/profile", response_model=CountryProfile)
async def country_profile(name: str = Query(min_length=1, max_length=100)):
    try:
        return await app.state.world_bank_adapter.fetch_profile(name)
    except WorldBankCountryNotFound as exc:
        raise HTTPException(404, str(exc)) from exc
    except WorldBankError as exc:
        raise HTTPException(503, str(exc)) from exc


@app.websocket("/api/stream")
async def stream(ws: WebSocket):
    await ws.accept()
    try:
        while True:
            await ws.send_json((await snapshot()).model_dump(mode="json"))
            try:
                await asyncio.wait_for(ws.receive_text(), 15)
                await ws.close(code=1008)
                return
            except TimeoutError:
                pass
    except WebSocketDisconnect:
        pass
    except HTTPException:
        await ws.close(code=1013)
