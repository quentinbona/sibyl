# Phase 02 — Global Strategic Atlas

## Status

This is an engineering specification; Phase 02 is partially implemented. Atlas switches between Cesium and MapLibre; both renderers support selectable Natural Earth 1:110m country boundaries, environmental observation markers, and an opt-in first-page UCDP conflict overlay. Basic country context and World Bank indicators are available on selection; a renderer-neutral layer catalog, shared temporal controls, and broader geopolitical overlays are not implemented.

The map UI must use lawfully accessible real data in the running product; synthetic records are restricted to isolated tests. The bundled Natural Earth country boundaries are source-attributed, low-resolution depictions and are not universally authoritative. Any additional territorial or disputed-boundary dataset requires source-specific access and rights review. Preserve the current FastAPI contracts, PostGIS EPSG:4326 semantics, explicit unavailable behavior without a database, Cesium local assets, and lazy Atlas boundary.

## Objective and vertical slice

Deliver one demonstrable Atlas workflow: a user opens Atlas, switches between 2D and 3D, searches for or selects a supported country, territory, region, or capital, views its source-qualified profile and limitations in an inspector, and sees that selection reflected in the connected feed/filter state. Map renderer is replaceable; geographic identity and selected time/layers are not renderer-specific.

Avoid building all ten overlay families as disconnected placeholders. Continue the renderer/state/layer vertical slice with reviewed sources and data-derived context; add additional layers only when their source and UX contracts are ready.

## Proposed 2D/3D stack

- **2D:** MapLibre GL JS with bundled Natural Earth 1:110m country boundaries. The current view uses no external tile/style service.
- **3D:** existing CesiumJS `Globe` implementation and local Natural Earth assets. Do not add an imagery-token requirement or move Cesium imports into the shell/Overview.
- **Shared boundary:** a renderer-neutral TypeScript contract for `MapFeature`, `LayerDefinition`, `Selection`, and `Viewport`. Use stable IDs, EPSG:4326 GeoJSON, source reference, time extent, geometry precision, and limitations.
- **Shared state:** Atlas owns selected feature/entity, time window, active layers, filters, and last viewport. URL parameters encode shareable selection/filter/time state. Renderer components translate state to engine objects; they do not own product identity or source provenance.
- **Switching:** mount one renderer at a time; preserve feature IDs, time and layer settings. Camera conversion may be approximate, but selection and query state remain stable. Cesium remains dynamically imported by the Atlas route.

### Map layer definition

Each layer must have stable `id`, label, family, source ID, attribution/rights reference, geometry type, renderer support, legend, default visibility, opacity range, ordering constraints, temporal coverage, freshness, and limitations. A layer without an approved source is disabled and labeled planned; it must not render invented statistics.

Proposed families: political/territorial representations; active/historical conflict; alliances and diplomacy; sanctions/trade/economic indicators; energy/infrastructure; population/humanitarian context; environmental events; news/geopolitical events; historical geopolitical changes; and future extensions. Each source-dependent boundary or classification identifies publisher, representation date, scope, and caveat. Disputed depictions are not presented as universally settled.

## User experience and navigation

Proposed global hierarchy: Overview; Atlas; Signal; Conflicts; Countries; Nexus; Oracle; History; Sources. Atlas is the central map experience, with compact resizable inspector, layer catalog, search, time controls, and a linked feed. Phase 02 builds only Atlas and the state contracts needed to connect later views.

Atlas layout:

1. **Top bar:** global search, time range, 2D/3D switch, connection/freshness state.
2. **Layer rail:** grouped layers, visibility, opacity, legend, source, temporal availability.
3. **Map canvas:** keyboard and pointer selection, fit-to-feature, scale/coordinate context.
4. **Inspector:** selected feature/country, source, attribution, valid time, data age, limitations, and links to future Signal/Nexus views. Country profile fields may include political, economic, demographic, diplomatic, and historical context only when supported by an approved source; unavailable fields are explicitly shown as unavailable/planned.
5. **Context feed slot:** phase-ready selection/filter contract; do not fabricate news or conflict activity.

Reuse `Panel`, `StatusIndicator`, `DataTable`, `LoadingState`, `EmptyState`, `SourceBadge`, and CSS tokens. Preserve SystemPulse-inspired charcoal surfaces, compact typography, restrained semantic accents, and narrow viewport usability described in `DESIGN_SYSTEM.md`.

## Data and API contracts

Extend frontend types independently of the current `Observation`/`Snapshot` contract:

```ts
type LayerDefinition = {
  id: string;
  family: string;
  sourceId: string;
  attribution: string;
  geometry: "point" | "line" | "polygon";
  temporalCoverage?: { start: string; end: string };
  freshness?: { retrievedAt: string; maxAgeSeconds?: number };
  limitations: string[];
};

type MapFeature = {
  id: string;
  entityId?: string;
  geometry: GeoJSON.Geometry;
  sourceId: string;
  observedAt?: string;
  validAt?: { start?: string; end?: string };
  precision?: string;
};
```

These are proposed shapes, not current API contracts. The backend should serve features/layer metadata via additive typed endpoints only after source approval. The existing `/api/health`, `/api/observations`, and `/api/stream` stay compatible. Keep feature IDs stable between 2D/3D. API returns source and retrieval references, timestamps, CRS, precision, and limitations. Do not send all world features to the browser: use viewport/bbox and time filters, bounded page/tile requests, and explicit limits.

Use EPSG:4326 for persisted points and documented GeoJSON API coordinates. Map renderers may project internally. Preserve server-side validation and never imply position accuracy beyond source precision.

## Backend and source boundaries

Phase 02 does not require a new service, scheduler, graph store, or message broker. Reuse FastAPI, existing PostGIS, and the typed frontend client. Use test-only fixtures to exercise layer contracts and selection flows. Any additional country boundary, disputed territory, capital, or geopolitical dataset must have a reviewed source entry covering lawful access, terms/license, attribution, geographic/temporal coverage, updates, and how competing depictions will be represented before ingestion or bundling.

Do not extend the USGS adapter to unrelated source formats. Keep it bounded and auditable. Avoid embedding third-party access tokens or fetching arbitrary map URLs from the client. A source outage or missing layer should appear as unavailable/stale with the last successful retrieval time, not an empty success.

## Implementation sequence

1. **Source review gate:** the current Natural Earth boundary data is bundled with source attribution and known low-resolution/disputed-boundary limitations. Review additional candidate data source-by-source before integration; use synthetic geometry only in isolated renderer tests.
2. **Shared contracts:** add renderer-neutral TypeScript types and Atlas selection/layer/time state with unit tests; do not change the backend observation contract.
3. **2D renderer:** MapLibre and country-boundary selection are implemented. Continue with accessible search and renderer-neutral state using only reviewed data.
4. **2D/3D switch:** adapt the current Cesium globe to the shared selection/layer contracts, retain lazy Atlas loading, and verify state round trips between renderers.
5. **Layer catalog and inspector:** implement metadata, visibility, opacity, legend, ordering, unavailable state, and source/limitation display for the first reviewed public-data layer; use synthetic geometry only in isolated tests.
6. **Search and navigation:** support bounded geography search, fit-to-selection, time filtering when the layer has temporal data, URL state restoration, and narrow layouts.
7. **Linked-feed contract:** synchronize selection and filter state with a feed placeholder that accurately shows planned/empty state until an authorized feed exists.
8. **Acceptance validation:** run frontend lint, unit tests, typecheck, production build; verify no shell/Overview Cesium import, no new API break, and explicit unavailable behavior when PostGIS is absent.

## Measurable acceptance criteria

- A user can switch between renderers and retain selected feature ID, active layer IDs, filters, and time window.
- Search results are bounded and keyboard-selectable; selection of a supported country, territory, region, or capital opens an inspector with source, timestamp/coverage, attribution, precision, and limitations.
- Country profile fields are individually source-qualified; missing dimensions are marked unavailable/planned rather than filled with placeholder values.
- First layer visibility, ordering, opacity, and legend are driven by typed metadata rather than renderer-specific UI flags.
- Temporal controls constrain results to the selected layer's declared coverage; layers without historical data clearly report that limitation.
- Missing, stale, unsupported-geometry, and not-yet-approved source states are distinct and never produce success-shaped fabricated data.
- Existing Cesium assets remain local and Cesium remains isolated to the lazy Atlas route; no imagery token is needed.
- Responsive tests or component checks verify navigation, layer controls, and inspector at narrow widths.
- Test coverage includes state restoration, renderer switching, stable IDs, source disclosure, empty/error states, and existing observation rendering.
- API endpoint and snapshot compatibility tests pass; no application API changes are required for country selection.
- A source-specific access and rights review is recorded before any real political boundary data is incorporated.

## First task for SIBYL Engineer

Implement **Atlas renderer-neutral state and selection contracts** as a frontend-only change: typed layer/feature/selection/time definitions, URL-restorable selection state, and tests proving stable selection and layer state. Use test-only synthetic geometries as needed; do not add new public sources until their source-specific requirements are reviewed.

## Risks and decisions

- **Boundary disagreement:** retain source-qualified alternatives and date; never collapse conflicting territorial depictions into an unlabeled single truth.
- **Projection/render differences:** test coordinate order, antimeridian geometry, large polygons, and precision in both renderers.
- **Bundle cost:** load MapLibre/Cesium only in Atlas and measure production chunks; do not manually split vendors without a demonstrated benefit.
- **Data licensing:** map software license does not grant rights to styles, tiles, fonts, or feature data. Review separately.
- **Performance:** measure render time and memory with a representative, approved fixture before adding large global layers.
- **Scope:** defer full country dossiers and the remaining overlay families until the renderer-neutral layer and shared-state foundations are reliable.
