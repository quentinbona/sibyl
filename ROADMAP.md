# SIBYL roadmap

## Current phase

The current application provides a synthetic Atlantic environmental observation feed, a PostGIS-backed storage option, a FastAPI API and WebSocket stream, an Overview telemetry page, and a Cesium Atlas.

Engineering stabilization before Phase 02 is complete. The repository has independently discoverable backend contract tests, frontend decoder tests, Ruff and ESLint configurations, explicit TypeScript checking, production build validation, and a two-job GitHub Actions workflow.

## Verified baseline

- Five backend pytest tests pass.
- Five frontend Vitest cases pass.
- Ruff check and formatting verification pass.
- ESLint and TypeScript checks pass.
- The Vite production build and Docker Compose configuration validation pass.
- Cesium remains isolated in the lazy Atlas chunk. Its measured size remains approximately 4.24 MB minified, so further splitting requires runtime measurements or a narrower Cesium import strategy.

## Next planned work

1. Add source-registry metadata and validation without enabling real-data ingestion.
2. Define analysis inputs, derived-product contracts, and review criteria.
3. Define simulation boundaries and an auditable synthetic scenario model.
4. Add component-level frontend tests for shell navigation and loading states.
5. Revisit Cesium module usage after deployment loading telemetry is available.

## Out of scope for this phase

- Real-time or third-party data ingestion
- Advanced analytics, alerts, predictions, or operational conclusions
- Scenario execution
- Person, device, or vehicle tracking
- Targeting or offensive-action workflows
