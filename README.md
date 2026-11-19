# SIBYL

An Atlantic environmental observatory built around an interactive Cesium globe. Filter ocean, weather and cryosphere observations, select a record or globe marker, and inspect its position, UTC observation time and provenance. Drag to rotate and scroll or pinch to zoom.

## Launch with PostGIS

Install Docker Desktop with Compose on macOS, or Docker Engine with Compose on Linux. From the repository root run:

```sh
docker compose up --build -d
curl http://localhost:8081/api/health
```

Open http://localhost:8081. The health response reports `postgis`. The database image installs PostGIS on the native PostgreSQL 16 Debian image for Apple Silicon and x86-64. The named volume preserves records across restarts. Stop the stack with `docker compose down`. The password in Compose is for loopback development. Only the web port is published.

## Native development

Use Python 3.13 and Node 24. In the first terminal run:

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/uvicorn sibyl.app:app --app-dir src --port 8170 --reload --no-access-log
```

In a second terminal run:

```sh
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. Vite proxies HTTP and WebSocket traffic to port 8170. Without DATABASE_URL the API serves the bundled fixture. To use an existing development database, set DATABASE_URL before starting the API and allow its role to create the PostGIS extension and observations table.

## Data and architecture

- src/sibyl/models.py defines validated response models. The store reads the bundled synthetic dataset or uses PostGIS points in EPSG:4326. Startup seeds missing IDs in one transaction.
- src/sibyl/app.py exposes GET /api/health, GET /api/observations and the read-only WebSocket /api/stream. The socket sends a complete snapshot immediately and every 15 seconds. A new snapshot timestamp describes delivery time. The fixed observation times describe the synthetic measurements.
- frontend/src/api.ts checks payloads before rendering. The React feed reconnects with bounded exponential backoff and retains the last snapshot during outages.
- Natural Earth imagery ships with Cesium. Launching the globe requires WebGL and uses local tiles without an imagery token. The incident-free sample consists entirely of invented environmental observations. There are no individual, vehicle or device tracks.
- API request logs are JSON lines containing UTC time, path, method, status and latency. Native API schema and documentation are available at http://localhost:8170/docs.

## Verification

From the repository root:

```sh
.venv/bin/ruff check .
.venv/bin/ruff format --check .
.venv/bin/pytest -q
npm run lint --prefix frontend
npm test --prefix frontend
npm run typecheck --prefix frontend
npm run build --prefix frontend
docker compose config --quiet
```

The verified backend suite contains five independently discovered tests covering fixture health, the snapshot contract, unique IDs and synthetic provenance, observation timestamps, and WebSocket delivery. The frontend suite contains five Vitest cases for the snapshot decoder. Ruff, Ruff format checking, ESLint, TypeScript checking, the Vite production build, and Compose configuration validation all pass.

The production build keeps Cesium behind the lazy-loaded Atlas view. The application entry chunk is approximately 194 kB minified and 62 kB compressed. The Atlas chunk is approximately 4.24 MB minified and 1.14 MB compressed, so Vite still reports its large-chunk warning. Further manual splitting is deferred because Atlas initialization uses the Cesium runtime as a unit and splitting that chunk would not reduce transferred code without a measured change in module usage.
