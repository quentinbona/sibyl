# SIBYL contributor guide

## Scope

SIBYL is an environmental geospatial observatory. Use only public or synthetic environmental information. Do not add person-level surveillance, targeting, offensive action execution, or real-data ingestion without an explicit product decision.

## Architecture rules

- Preserve the FastAPI contracts at `/api/health`, `/api/observations`, and `/api/stream`.
- Preserve observation provenance, timestamps, and the `SIBYL synthetic dataset` source value.
- Keep PostGIS point storage in EPSG:4326 and retain fixture-mode operation when `DATABASE_URL` is absent.
- Keep Cesium assets local and do not introduce an imagery token requirement.
- Load Cesium only from the Atlas view. Avoid importing it from the application shell or Overview.

## Frontend

- Reuse components in `frontend/src/components` for panels, statuses, tables, empty states, loading states, source badges, and telemetry cards.
- Use the CSS tokens in `frontend/src/style.css` for layout, surfaces, borders, typography, spacing, and semantic colors.
- Derive displayed metrics from the API snapshot. Label unimplemented capability areas as planned.
- Keep navigation usable on narrow viewports.

## Verification

Run these before handoff when affected:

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

Do not commit, push, or change Docker ports without explicit instruction.
