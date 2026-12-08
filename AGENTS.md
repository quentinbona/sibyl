# SIBYL contributor guide

## Product direction and current scope

SIBYL is an evidence-grounded global geopolitical intelligence and strategic visualization platform, with environmental and infrastructure intelligence as supported domains. Product scope authorizes development of global geopolitical mapping and 2D/3D visualization, country profiles and political geography, public geopolitical news aggregation, historical conflict analysis, international alliances and diplomatic relationships, public economic and humanitarian indicators, knowledge graphs and cross-source event correlation, and evidence-grounded analytical capabilities.

The scope also authorizes source adapters for lawfully accessible public datasets. This does not authorize unrestricted scraping, unauthorized API access, or reuse beyond a source's terms. Before integrating each source, verify its access/authentication requirements, license and permitted use, retention/deletion rules, attribution, redistribution/display conditions, geographic and temporal coverage, and suitability. Implemented public adapters include the USGS earthquake GeoJSON summary, GDELT DOC 2.0 metadata-only feed, on-demand World Bank WDI indicators, and UCDP GED v26.1/Candidate Events v26.0.9 CSV releases. Do not describe other planned geopolitical integrations as implemented.

Preserve auditable source entries and retrieval records. Public records must retain real source provenance; never label real observations `SIBYL synthetic dataset`. Synthetic data may be used only in isolated tests, never in application runtime, persisted records, or user-facing snapshots. Separate reported claims from verified facts, preserve disagreement and uncertainty, and never equate reporting volume with event severity or corroboration. Do not fabricate intelligence.

Do not implement person-level surveillance, individual/device/vehicle tracking, identity correlation, tactical targeting, offensive-action execution, or unsupported operational conclusions. Forecasts, alerts, emergency guidance, and outcome claims require a separately approved product and evidence contract.

## Architecture rules

- Preserve the FastAPI contracts at `/api/health`, `/api/observations`, and `/api/stream`; add new capabilities additively.
- Preserve observation provenance and aware ISO timestamps. Do not seed, persist, or serve synthetic observations; use test-only data in isolated tests.
- Keep PostGIS point storage in EPSG:4326. When `DATABASE_URL` is absent, observation endpoints must fail explicitly instead of falling back to fixtures.
- Keep USGS, GDELT, World Bank, and UCDP adapters bounded, auditable, and source-compliant. Preserve UCDP dataset/version distinctions and uncertainty; do not store its source article text. Quarantine invalid or unverifiable records rather than silently altering them. Other public adapters, generalized query APIs, and derived products remain unimplemented until built and verified.
- Keep Cesium assets local and do not introduce an imagery token requirement. Load Cesium only from the Atlas view; do not import it from the application shell or Overview.
- Do not add a graph database, message broker, distributed service, or new public source until a measurable requirement and approved scope justify it.

## Frontend

- Reuse components in `frontend/src/components` for panels, statuses, tables, empty states, loading states, source badges, and telemetry cards.
- Adopt the framework-independent shared design system copied to `frontend/src/qb-design-system.css`; import it before `frontend/src/style.css`. Use its `--qb-*` tokens and reusable conventions, with SIBYL-specific mappings in `style.css` where needed. Keep dark spatial canvases and map controls high-contrast and functional.
- Use CSS tokens in `frontend/src/style.css` for layout, surfaces, borders, typography, spacing, and semantic colors.
- Derive displayed metrics from a validated API snapshot backed by real source records. Label unimplemented capability areas as planned.
- Display source, observation/publication time, data age or freshness, spatial reference, license or attribution as relevant, and known limitations.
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
