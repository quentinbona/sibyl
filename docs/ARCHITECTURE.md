# SIBYL architecture

## Status and scope

This document describes the target architecture and identifies the implemented baseline. Product scope authorizes geopolitical mapping and analysis, country profiles, public geopolitical news, historical conflict analysis, alliances and diplomacy, public economic and humanitarian indicators, knowledge graphs and event correlation, and environmental/infrastructure intelligence. Source adapters for lawfully accessible public datasets are in scope, subject to source-specific access/authentication, license, attribution, retention, and redistribution requirements. Implemented public integrations include USGS earthquakes, GDELT DOC 2.0 metadata, on-demand World Bank WDI indicators, Natural Earth boundaries, UCDP GED v26.1, and UCDP Candidate Events v26.0.9. Synthetic data is not used in runtime or persisted records; observation endpoints require PostGIS and return an explicit service-unavailable response when it is absent.

## Current implementation

```mermaid
flowchart LR
  React[React application] -->|HTTP and read-only WebSocket| FastAPI[FastAPI]
  React -->|lazy Atlas route| Cesium[CesiumJS and local assets]
  FastAPI -->|DATABASE_URL| PG[(PostgreSQL / PostGIS)]
  USGS[Approved USGS GeoJSON adapter] -->|bounded ingestion and quarantine| PG
  GDELT[Approved GDELT metadata adapter] -->|15-minute minimum polling and 429 cooldown| PG
  UCDP_GED[UCDP GED 26.1 public CSV] -->|annual release, versioned events| PG
  UCDP_Candidate[UCDP Candidate Events 26.0.9 CSV] -->|monthly preliminary release| PG
  WorldBank[World Bank WDI API] -->|on-demand indicators with observation years| FastAPI
```

FastAPI exposes `/api/health`, `/api/observations`, `/api/stream`, `/api/v1/sources`, `/api/v1/news`, `/api/v1/countries/profile`, `/api/v1/conflicts/events`, and `/api/v1/conflicts/trends`. The observation snapshot uses validated records; the WebSocket sends snapshots rather than control commands. PostgreSQL/PostGIS stores EPSG:4326 points and is required for live observation, news, and conflict endpoints; synthetic records are neither seeded nor served. A background worker polls GDELT DOC 2.0 at least 15 minutes apart, honors provider cooldowns, stores metadata rather than article bodies, and records retrieval outcomes. UCDP GED v26.1 and Candidate Events v26.0.9 are retrieved from official public CC BY 4.0 CSV releases; their event records, source IDs, versions, retrieval runs, precision codes, and estimate ranges remain source-qualified. The API-token-protected UCDP API is not used, and UCDP source article text is not stored. Conflict routes filter event records and provide per-release annual record counts without combining definitions or implying severity. World Bank WDI indicators are fetched on demand with attribution and observation years. The frontend has Overview, Countries, Signal, Conflicts, Nexus, Oracle, Sources, and lazy Atlas views; Atlas switches between Cesium and MapLibre, both supporting country selection and an opt-in first-page UCDP conflict overlay. Countries selects bundled Natural Earth features and displays the selected profile. Nexus presents a bounded graph from UCDP event, country, relation, and dataset fields. Oracle charts source-separated counts and limitations. Full country dossiers, alliances, humanitarian context, a renderer-neutral layer system, and cross-source knowledge graph remain unimplemented.

## Proposed target architecture

```mermaid
flowchart TB
  subgraph UI[React client]
    Shell[Navigation and URL-backed workspace state]
    Atlas[Atlas: shared layer, time, selection state]
    Map2D[MapLibre GL JS renderer]
    Map3D[Cesium renderer, lazy-loaded]
    Signal[Signal feed and event inspector]
    Nexus[Nexus entity and evidence explorer]
    Oracle[Oracle analysis workbench]
  end
  Shell --> Atlas
  Atlas --> Map2D
  Atlas --> Map3D
  Shell --> Signal
  Shell --> Nexus
  Shell --> Oracle
  UI -->|HTTP APIs; additive versioned contracts| API[FastAPI modular monolith]
  UI -->|typed updates when justified| Stream[Dedicated versioned stream contract]
  API --> App[Domain services and source adapters]
  App --> PG[(PostgreSQL / PostGIS)]
  App --> Search[PostgreSQL full-text and trigram indexes]
  Adapters[Source-specific bounded adapters] --> App
  Scheduler[Explicit scheduled CLI / one worker] --> Adapters
```

Start with one FastAPI deployable and one PostgreSQL/PostGIS database. Keep adapters, normalization, domain logic, repositories, and APIs as modules with explicit contracts, not separately deployed services. Run ingestion as a bounded CLI/worker process on the same codebase. Introduce a queue or separate services only when measured throughput, isolation, or reliability requirements demand them.

## Proposed repository/module structure

```text
src/sibyl/
  app.py                         # existing FastAPI composition and lifespan
  api/                            # new routers; keep existing routes compatible
  domain/
    sources.py                    # source rights, retrieval and provenance
    events.py                     # events, reports and temporal fields
    entities.py                   # countries, institutions, regions
    claims.py                     # attributed assertions and evidence links
    layers.py                     # typed map-layer catalog
  ingestion/                      # existing USGS adapter; future adapters by source
  services/                       # clustering, resolution, query and analysis
  repositories/                   # PostGIS persistence/query boundaries
  migrations/                     # schema migrations
  jobs/                           # bounded ingestion/reconciliation entry points
frontend/src/
  app/                             # shell, navigation, URL/workspace state
  api/                             # typed HTTP and stream clients
  features/
    atlas/                         # layer catalog, shared selection/time state
    atlas/renderers/               # MapLibre and Cesium adapters
    signal/                        # source feed and event inspector
    countries/                     # source-qualified profiles
    nexus/                         # entities, claims and evidence
    oracle/                         # reproducible analytical artifacts
  components/                      # existing shared components
```

This is a destination, not a requirement to create every directory in Phase 02. Split modules only as corresponding vertical slices are implemented.

## Frontend state and 2D/3D interoperability

Keep selection, time window, active layer IDs, filters, and map camera in a typed Atlas workspace state. Serialize shareable filters and selected entity in URL parameters; keep transient panel and hover state local. The existing API client and WebSocket snapshot decoder remain separate from renderer code.

Define renderer-neutral `MapFeature`, `LayerDefinition`, `Selection`, and `Viewport` contracts using stable feature/entity IDs, GeoJSON coordinates in EPSG:4326, UTC instants, source references, and explicit uncertainty. MapLibre and Cesium adapters translate the same layer/selection state into engine-specific primitives. Renderer switches preserve selected IDs, filters, temporal range, and enabled layer configuration; camera conversion is best-effort and must not silently change the selected geography.

Use MapLibre GL JS for the implemented 2D vector-map renderer and retain the existing Cesium globe for 3D. Keep map assets and sources local where practical; independently review licenses and attribution for every data/tile source. Do not require a proprietary imagery token. Keep Cesium lazy-loaded from Atlas only. Boundaries, disputed areas, and classifications must expose the named source, representation date, coverage, and limitations. No depiction should be labeled universally settled.

Atlas layer definitions should declare stable ID, family, source and rights reference, geometry/renderer support, legend, default visibility, opacity range, ordering constraints, temporal coverage, freshness, and limitations. Initial families can be designed for political/territorial context, conflicts, diplomacy, economics, energy/infrastructure, humanitarian conditions, environmental events, news/events, and historical changes. A layer remains unavailable until a suitable source is integrated and its source-specific access and use requirements are reviewed.

## Backend boundaries and ingestion

Keep a modular monolith with:

- **API routers:** validation, pagination, authorization boundary when introduced, and stable response contracts.
- **Domain services:** deterministic normalization, event grouping, entity resolution, relationship/query logic, and analysis orchestration.
- **Adapters:** one source-specific parser and policy per approved provider; never a generic URL-fetching adapter.
- **Repositories:** transactional PostGIS persistence, search, and explicit provenance joins.
- **Jobs:** bounded one-shot/scheduled jobs, safe retries, idempotent writes, and visible run state.

No background scheduler or event broker is required for the first Atlas/feed slices. Start with an explicit ingestion command and a single scheduled process only after source cadence and operational needs are known. Network calls need timeouts, bounded retries/backoff, response-size limits, allowed-host policy, and a recorded retrieval result. Parsing/validation failures go to quarantine with source reference and reason. A failed batch must not partially publish results. Retry only transient failures; expose run status and fail clearly.

## Data model

Use PostgreSQL/PostGIS as the system of record. Keep existing observation data and USGS ingestion tables compatible. Add domain tables incrementally:

| Table | Purpose |
| --- | --- |
| `source` | Provider, terms/license reference, attribution, retention, coverage, cadence, approval state |
| `retrieval` | Source, retrieved time, request/version metadata, status, counts, content hash, errors |
| `source_item` | Canonical URL/provider ID, permitted metadata/text, published/updated times, retrieval lineage |
| `event` | Stable SIBYL ID, event type, estimated event-time interval, geometry/precision, status |
| `event_source_item` | Many-to-many association preserving each report rather than overwriting it |
| `entity` / `entity_alias` / `entity_external_id` | Canonical non-person entities, names, source identifiers, resolution status |
| `relationship` | Subject/object IDs, typed edge, valid-time interval, source/evidence links |
| `claim` | Attributed proposition, claimant/source, status, uncertainty, event time and record time |
| `evidence` / `claim_evidence` | Source passage/reference and supports/contradicts/qualifies relation |
| `indicator` | Unit-bearing economic/environmental/infrastructure observation and source provenance |
| `conflict_events` | Implemented UCDP GED and Candidate Events records keyed by source ID and external event ID, retaining release version, source-coded dates/locations, precision, estimate ranges, and ingestion lineage |

Use opaque stable UUIDs for internal IDs and `(source_id, external_id)` uniqueness for source-native identifiers. Preserve aliases and merge/split audit history; unresolved matches stay distinct. Store `valid_from/to` (when a relationship is said to apply) separately from `recorded_at` and retrieval/publication/event timestamps. Store point/area geometries in EPSG:4326 with appropriate GiST indexes. Validate temporal and geometry precision rather than implying exactness.

Assertions are not facts. A claim records who asserted what, when, based on which evidence, and whether it is reported, contested, supported, or unresolved. Keep confidence components and explanatory notes tied to method/source quality; avoid arbitrary single scores or model certainty presented as truth. Multiple articles may be syndication of one report and must not be counted as independent corroboration.

## Graph and search strategy

Represent initial relationships in relational tables with indexed foreign keys and recursive CTEs for bounded traversals. Add Postgres full-text search and `pg_trgm` for lexical search; PostGIS handles spatial filtering. This avoids a second consistency boundary and is sufficient for an initial knowledge graph. Do not add a graph extension or dedicated graph database until representative query benchmarks show unacceptable traversal latency, depth, or operational complexity; compare candidate engines then using provenance, temporal, backup, access-control, and query semantics.

Event correlation begins with explainable rules (source IDs, time/space windows, shared named entities) and stores why records were linked. Similarity scores are candidate-generation aids, not proof. Deduplication must preserve original records and allow reviewers to undo cluster membership.

## API and update contracts

Keep `/api/health`, `/api/observations`, and `/api/stream` response/behavior compatible. Add separate typed routes for new domains, for example:

- `GET /api/v1/sources` — approved sources and coverage/rights metadata.
- `GET /api/v1/events` — cursor-paginated events filtered by time, region, type, and source.
- `GET /api/v1/events/{id}` — event with source items, claims, and uncertainty.
- `GET /api/v1/entities/{id}` and `/relationships` — canonical profile and bounded graph neighborhood.
- `GET /api/v1/search` — typed search results with provenance.
- `GET /api/v1/countries/{id}` — source-qualified profile, not an authoritative geopolitical status.

Responses include stable IDs, source/retrieval references, publication/event/ingestion/update times, geometry precision, coverage/freshness, evidence links, uncertainty, and known limitations. Use cursor pagination and bounded query sizes. A future `/api/v1/stream` may carry typed event updates; do not change `/api/stream` snapshots into an event bus. WebSocket disconnect/retry behavior must not hide stale data.

## Data rights, error handling, and operations

Before enabling any additional public source, record owner/provider, actual license/access terms, allowed use, retention/deletion rules, attribution, geographic/temporal scope, update behavior, rate limits, redistribution policy, and review decision. Store source URLs and allowed metadata by default; retain article or post content only where terms explicitly permit. A public URL is not proof of reuse rights. Disable adapters promptly when terms change.

Record source and retrieval IDs on all derived records. Preserve raw payload only if permitted; otherwise store a content hash and compliant metadata. Quarantine invalid/unverifiable records without silently correcting their meaning. Surface source outages, stale data, partial results, and rejected records as explicit states. Avoid broad exception catches and success-shaped fallbacks.

## Testing and CI

Keep existing Python/frontend/Docker validation. Add focused tests for adapter fixtures and policy boundaries, temporal fields, provenance propagation, duplicate/source updates, transactional failure, query pagination, claim/evidence rendering, and API backward compatibility. Use synthetic data only in isolated tests. Test MapLibre and Cesium renderer adapters against the same selection/layer contracts, including unsupported geometry and missing-source behavior. Add performance checks only with representative, rights-cleared test data and explicit budgets.

## Navigation and product hierarchy

Primary navigation: **Overview**, **Atlas**, **Signal**, **Conflicts**, **Countries**, **Nexus**, **Oracle**, **History**, and **Sources**. Atlas is the central geographic workspace; it currently supports an opt-in first-page UCDP event overlay in both renderers, while the Conflicts view provides the full filtered UCDP event map/list. Selection, time, and source filters are not yet shared across modules. Oracle currently presents source-separated UCDP annual record counts; broader evidence analysis remains unfinished. Nexus presents a bounded UCDP relationship graph; organization nodes and cross-source entity resolution remain unimplemented. Keep environmental observations accessible as an Atlas layer and Overview domain. Basic country selection and indicators exist; full dossiers and History remain planned and must not be represented by placeholder metrics.
