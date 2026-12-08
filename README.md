# SIBYL

**Status: In Progress**

**Project status: In Progress.** This is an active, partial implementation; the modules and limitations below distinguish shipped behavior from planned work.

SIBYL is an evidence-grounded global geopolitical intelligence and strategic visualization platform, with environmental and infrastructure intelligence as supported domains. The implemented baseline includes interactive 2D/3D country selection, on-demand World Bank indicators, a metadata-only GDELT reporting feed, UCDP conflict datasets, and USGS earthquakes. Full country dossiers, alliances, humanitarian indicators, knowledge graphs, and evidence-grounded analytical products remain planned.

## Current implementation

- FastAPI exposes `/api/health`, `/api/observations`, read-only `/api/stream`, `/api/v1/sources`, `/api/v1/news`, `/api/v1/countries/profile`, `/api/v1/conflicts/events`, and `/api/v1/conflicts/trends`.
- PostgreSQL/PostGIS is required for observation endpoints and stores points in EPSG:4326. If `DATABASE_URL` is absent, the API reports storage unavailable; it does not serve synthetic fixtures.
- The USGS adapter ingests its approved earthquake GeoJSON summary feed with provenance, retrieval/run metadata, idempotent writes, and quarantine. GDELT DOC 2.0 provides a bounded metadata-only geopolitical reporting feed with source links, a 15-minute minimum poll interval, and `Retry-After` handling; article bodies are not fetched. This is near-real-time best-effort polling, not a continuous real-time guarantee.
- The React client has Overview, Atlas, Signal, Countries, Conflicts, Nexus, Oracle, and a read-only Sources view. Atlas switches between a Cesium globe with local assets and MapLibre with selectable Natural Earth 1:110m country boundaries and real observation markers; its opt-in UCDP overlay loads and maps the first 100 georeferenced source records in either renderer. Countries provides selection of bundled boundary features and on-demand World Bank indicators with observation years and attribution. Conflicts provides a MapLibre event map, year/country/region filters, source release status, UCDP event precision, and source-coded death estimate ranges. Nexus builds a bounded graph from UCDP event, country, conflict-relation, and source fields; it does not correlate identities across sources. Oracle charts annual record counts separately for each UCDP release; these are dataset trends, not severity, causal findings, forecasts, or real-time coverage. Full country dossiers, alliances, and humanitarian context remain unimplemented.

## Navigation and remaining modules

Overview · Atlas · Signal · Conflicts · Countries · Nexus · Oracle · History · Sources. Overview, Atlas, Signal, Countries, Conflicts, Nexus, Oracle, and Sources are implemented; History is explicitly marked planned.

These are product targets, not claims of current functionality. See `ROADMAP.md`, `docs/ARCHITECTURE.md`, and `docs/PHASE_02_PLAN.md`. `docs/DESIGN_SYSTEM.md` documents the current visual authority: the locally copied framework-independent QB design system with SIBYL-specific component and geospatial overrides.

## Run with PostGIS

Install Docker Desktop with Compose on macOS, or Docker Engine with Compose on Linux. From the repository root:

```sh
docker compose up --build -d
curl http://localhost:8081/api/health
```

Open http://localhost:8081. Stop the stack with `docker compose down`. The development database password is for loopback use; only the web port is published.

## USGS earthquake ingestion

With Docker Compose:

```sh
docker compose build api
docker compose up -d db
docker compose run --rm api python -m sibyl.ingestion
```

Or with an existing PostgreSQL/PostGIS database:

```sh
export DATABASE_URL=postgresql://user:password@host/database
PYTHONPATH=src .venv/bin/python -m sibyl.ingestion
```

The adapter is restricted to HTTPS USGS GeoJSON summary endpoints. The default feed is USGS's rolling past-day summary. It records source attribution, retrieval time, feed revision, source event ID/update time, and ingestion outcome. Verify current USGS terms and attribution before operational use. The adapter does not authorize or imply access to unrelated datasets.

## GDELT public reporting feed

The API automatically polls GDELT DOC 2.0 metadata no more often than every 15 minutes. It stores a bounded set of titles, publisher URLs/domains, GDELT-observed timestamps, language/country metadata, source provenance, and retrieval records; it does not fetch or retain article bodies. HTTP 429 responses are not retried and defer later requests using `Retry-After`. The Signal view searches stored titles and links to publisher pages. GDELT's terms permit redistribution with attribution; the source entry records the terms and required citation. This source is near-real-time and best-effort, not a guarantee of continuous real-time coverage or corroboration.

## UCDP conflict datasets

The Conflicts view combines two separately identified public UCDP releases: Georeferenced Event Dataset (GED) v26.1, covering organized-violence events through 2025, and Candidate Events v26.0.9, a monthly candidate release covering January–September 2026. UCDP's download center states that its datasets are CC BY 4.0 and requires citation; each source record retains its attribution, release, retrieval status, and codebook link. The adapter uses the official public CSV downloads, not the UCDP API, which requires an access token.

GED and candidate records remain distinct, retain UCDP date/location precision and code status, and are not deduplicated or treated as independently corroborating one another. Only event metadata and UCDP-coded estimate ranges are retained; source article text and headlines are not stored. Candidate events are preliminary, and neither dataset is real-time: pinned versions must be reviewed and updated when UCDP publishes new releases. Fatality estimates are source-coded and uncertain, not severity scores. See the [UCDP download center](https://ucdp.uu.se/downloads/) and the source-specific codebooks for their definitions and limitations.

## Native development

Use Python 3.13 and Node 24. In one terminal:

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/uvicorn sibyl.app:app --app-dir src --port 8170 --reload --no-access-log
```

In another terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. Vite proxies HTTP and WebSocket traffic to port 8170. Configure `DATABASE_URL` to a PostGIS database; without it, observation and health endpoints return an explicit service-unavailable response.

## Data rights and provenance

Before adding or using any source, verify its lawful access and authentication requirements, license/terms, retention and redistribution rules, attribution, geographic/temporal scope, update behavior, and suitability. Do not use unrestricted scraping or unauthorized API access. Store auditable source and retrieval records. User-facing records retain real source provenance; synthetic data is restricted to isolated tests. Distinguish reported claims from verified facts, preserve disagreement and uncertainty, and do not treat publication frequency as event severity or independent corroboration. See `AGENTS.md` for contributor boundaries.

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
