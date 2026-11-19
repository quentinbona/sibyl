import asyncio
import json
import logging
import os
import time
from contextlib import asynccontextmanager
from datetime import UTC, datetime

import psycopg
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect

from .models import Snapshot
from .store import Store

log = logging.getLogger("sibyl")
log.setLevel(logging.INFO)
if not log.handlers:
    log.addHandler(logging.StreamHandler())
log.propagate = False


@asynccontextmanager
async def lifespan(app):
    app.state.store = Store(os.getenv("DATABASE_URL"))
    await app.state.store.initialize()
    yield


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
