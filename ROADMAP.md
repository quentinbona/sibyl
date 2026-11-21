# SIBYL product direction and roadmap

## Product vision

SIBYL is an evidence-grounded global geopolitical intelligence and strategic visualization platform: a global Atlas with 2D/3D mapping, country profiles and political geography, public geopolitical news, historical conflict analysis, alliances and diplomatic relationships, public economic and humanitarian indicators, knowledge graphs and cross-source event correlation, and evidence-grounded analysis. Environmental and infrastructure intelligence remain supported domains. The product should help users explore what sources report, when they reported it, how accounts relate or disagree, and what is not known.

The project owner authorizes development across these domains and source adapters for lawfully accessible public datasets. This does not authorize unrestricted scraping, unauthorized API access, or use beyond source-specific access, authentication, license, attribution, retention, and redistribution terms; review those requirements for each source before integration. Implemented public adapters include USGS earthquake GeoJSON, GDELT DOC 2.0 metadata-only search, on-demand World Bank WDI indicators, and UCDP GED/Candidate Events public CSV releases. Do not represent other planned work as present capability.

## Verified implementation baseline

- FastAPI exposes `/api/health`, `/api/observations`, and a read-only `/api/stream`.
- PostgreSQL/PostGIS is required for observation endpoints and uses EPSG:4326 points. Without `DATABASE_URL`, the API returns service unavailable rather than synthetic observations.
- The USGS ingestion package has a source registry entry, bounded GeoJSON adapter, normalization, ingest-run records, idempotent persistence, and invalid-record quarantine. GDELT ingestion stores bounded metadata only, applies a 15-minute minimum poll interval, honors HTTP 429 `Retry-After`, and records failures without fallback data.
- UCDP GED v26.1 (through 2025) and Candidate Events v26.0.9 (January–September 2026) are ingested from public CC BY 4.0 CSV releases. They have separate source IDs, event records, retrieval runs, release versions, and source-coded precision/estimate fields. The adapter does not store UCDP source headlines or article text. The UCDP API is not used because programmatic access requires a token.
- React provides Overview, Atlas, Signal, Countries, Conflicts, Oracle, and a read-only Sources view. Atlas switches between Cesium and MapLibre; both renderers support selectable Natural Earth 1:110m country boundaries, environmental observation markers, and an opt-in overlay of the first 100 georeferenced UCDP records. Countries selects bundled political-geography features and displays on-demand World Bank economic/demographic indicators with source and year; full dossiers are not implemented. Signal searches GDELT report metadata and links to publishers; article content is not fetched. Conflicts maps UCDP records and filters by year, country, and region while keeping releases and uncertainty visible. Sources exposes USGS, GDELT, Natural Earth, World Bank, and UCDP metadata.
- Oracle provides separate annual record-count series for each ingested UCDP release. It explicitly avoids claims about severity, causality, forecasts, corroboration, or absence of events.
- Nexus provides a bounded relationship graph derived from the first UCDP event page, connecting source-coded events to their dataset, country, and UCDP conflict relation. Cross-source entity resolution and organization relationships are not implemented.
- The observation snapshot serves persisted real records only. Ingested USGS earthquakes can be mapped to the existing observation response by the PostGIS store.
- Full country dossiers, alliances, humanitarian context, additional cross-module overlays, expanded cross-source knowledge graph, comparative analytical briefs, and cross-module timeline are not implemented. UCDP releases are monthly/annual, not real-time.

## Architecture principles

1. Build a demonstrable vertical slice before broad source coverage.
2. Keep the existing FastAPI/PostGIS/React/Cesium baseline and contracts; add new domain APIs without silently changing existing snapshot semantics.
3. Use a modular monolith and PostgreSQL/PostGIS first. Add background infrastructure only when measured workloads require it.
4. Preserve source-specific provenance, rights, retrieval history, temporal fields, uncertainty, and attribution through every transformation.
5. Treat claims as attributed assertions, not facts. Store corroboration and contradiction as evidence relationships, not a single truth score.
6. Represent territorial boundaries and geopolitical classifications as dated, source-dependent depictions, not universal determinations.
7. Keep individual-level surveillance, identity correlation, targeting, offensive actions, and unsupported operational conclusions out of scope.

## Phase 02 — Global Strategic Atlas

**Goal:** make Atlas a usable geographic workspace that shares selection, time, and layer state across a proposed MapLibre GL JS 2D view and the existing Cesium 3D globe.

**Vertical slice:** a user switches renderers, selects a supported country from either map, inspects source and limitations, and sees the same selection in the intelligence context panel. An opt-in first-page UCDP overlay is available in both renderers. Search, temporal filters, a renderer-neutral layer catalog, and broader source-backed overlays remain unfinished.

**Acceptance criteria**

- Switching 2D/3D preserves the selected entity, time range, and enabled layers.
- A keyboard-accessible search selects a feature and updates the inspector; feature IDs remain stable across renderers.
- Layer visibility, opacity, ordering, legend, and unsupported time-range states are represented by typed layer metadata.
- A boundary layer cannot ship until license/access, attribution, coverage, update behavior, and disputed-boundary treatment are reviewed and recorded.
- Existing Cesium route isolation, local assets, API contracts, no-synthetic-data behavior, and narrow-screen navigation remain intact.
- Unit/component tests cover renderer switching, selection synchronization, source disclosure, empty data, and unavailable layers.

## Phase 03 — Global Intelligence Feed

**Goal:** normalize authorized publications and source records into a searchable feed without implying event severity or corroboration from publishing frequency.

**Vertical slice:** one approved source adapter, a source/retrieval record, normalized item with distinct publication/event/ingestion/update times, duplicate handling, and a feed row that links back to the original source.

**Candidate integrations:** government and international-organization publications, licensed news APIs/RSS where terms permit, and humanitarian reporting. These are examples for source-specific evaluation, not blanket approval of any provider or endpoint. Review each provider's access/authentication, terms, copyright, retention, attribution, rate limits, geography, update behavior, and redistribution rights before implementation. Do not ingest content through unauthorized access or beyond the provider's allowed use.

**Acceptance criteria**

- Every item resolves to a reviewed source record and retains its canonical source URL/identifier and permitted content fields.
- Publication, event, ingestion, and source-update times remain distinct and timezone-aware.
- Deduplication is explainable and reversible; clustered stories retain individual source references.
- The feed exposes retrieval freshness, source coverage, and limitations; it does not rank severity by article count.
- Rejected or unavailable sources produce explicit operational status and no success-shaped empty data.

### Source integration priority

The product scope authorizes development of these domain capabilities; each source still requires source-specific rights and access review. Listing a provider is not approval to fetch, store, or redistribute its content.

| Priority | Candidate | Intended role | Gate before implementation |
| --- | --- | --- | --- |
| Existing | USGS earthquake GeoJSON summary | Implemented environmental event source | Keep within the approved adapter/feed terms; retain attribution and retrieval lifecycle metadata. |
| 1 | Government and international-organization publications | Primary statements and structured releases | Confirm endpoint terms, reuse/retention, attribution, update behavior, and intended geographic scope. |
| 2 | Environmental and economic public datasets | Context indicators and the existing environmental domain | Verify each dataset's license/access, units, coverage, cadence, and redistribution terms independently. |
| 3 | Humanitarian reporting, including ReliefWeb candidates | Humanitarian situation and response context | Verify API terms, attribution, content retention, geographic coverage, and restrictions on derived display. |
| 4 | Mainstream news RSS feeds and licensed APIs | Reported accounts and links to original journalism | RSS availability is not a redistribution license; verify text retention, excerpt/display, caching, and attribution rights per publisher/API. |
| Existing | GDELT DOC 2.0 metadata query | Best-effort near-real-time reporting discovery | Terms permit redistribution with attribution; retain metadata only, honor rate limits and `Retry-After`, and disclose reporting uncertainty. |
| Implemented | UCDP GED 26.1 and Candidate Events 26.0.9 | Historical event context through 2025 plus monthly candidate records through September 2026 | UCDP download center states CC BY 4.0; retain required publication citations, attribution, release/codebook references, and preliminary/uncertainty labels. Versions are pinned and must be reviewed before updates. |
| 6 | Other conflict datasets, including ACLED candidates | Additional aggregate conflict-event context | Confirm access eligibility, license, permitted storage/display, attribution, and any restrictions before even a pilot. |
| 7 | Public X posts through X API | Public statements and source references | Defer until API access, pricing, retention/deletion, redistribution, and display conditions are explicitly reviewed and approved. |

This order favors primary and domain-aligned sources before broad aggregators or access-restricted social/conflict data. Reprioritize only when a specific user need and a verified rights review justify it.

## Phase 04 — Conflict Intelligence

**Status:** an initial source-qualified UCDP event slice is implemented. GED historical records and the monthly candidate release are stored under distinct source IDs and shown in an interactive map/list with year, country, and region filters. Release metadata, source-coded date/location precision, code status, and estimate ranges are retained. Candidate events are explicitly preliminary. This does not complete the phase.

**Goal:** present conflict-related reporting and approved aggregate datasets with geographic, temporal, and humanitarian context.

**Vertical slice:** a source-reviewed conflict event/region view with a time filter, source-linked evidence, humanitarian context where authorized, and an uncertainty/coverage panel.

**Acceptance criteria**

- Every conflict dataset has documented terms, attribution, geographic/temporal scope, update cadence, retention, and permitted display before ingestion.
- Conflict events are source-attributed; incompatible event definitions are not silently merged.
- Timeline markers distinguish source publication from estimated event time and expose uncertainty.
- No person-level records, target lists, operational recommendations, or unsupported severity claims are produced.

## Phase 05 — Data Fusion and Knowledge Graph

**Goal:** connect source records, events, public institutions, countries/territories, locations, claims, and evidence using auditable relationships.

**Vertical slice:** an investigator opens an event, follows a source-backed relationship to an entity, compares linked claims, and can trace each edge to evidence and validity dates.

**Acceptance criteria**

- Entity canonical IDs are stable and namespaced external IDs and aliases remain recoverable.
- Relationships include type, source/evidence references, valid-time interval, recorded time, and uncertainty.
- Merge/split resolution decisions are logged and reversible; ambiguous matches remain unresolved.
- Graph exploration returns bounded, paginated results and does not infer a fact from a relationship alone.
- PostgreSQL recursive queries remain the default until benchmarked graph workloads justify a separate engine.

## Phase 06 — AI Intelligence Analyst

**Goal:** provide retrieval-grounded summaries and investigations as reproducible analysis artifacts.

**Vertical slice:** a question over a bounded evidence set returns a concise draft with source-level citations, contradicted/unsupported statements, and limitations.

**Acceptance criteria**

- Every factual statement links to retrieved evidence and source metadata; missing evidence is stated, not filled in.
- The prompt, model/version, retrieval set, and output are recorded for reproducibility subject to provider and retention terms.
- Contradictions and source independence are surfaced; repeated syndication is not counted as independent corroboration.
- Outputs are labeled analytical drafts, not verified facts, forecasts, or operational guidance.
- No autonomous actions or person-level surveillance workflows are introduced.

## Phase 07 — Strategic Analysis

**Goal:** support bounded comparisons across authorized economic, diplomatic, environmental, and infrastructure datasets.

**Vertical slice:** a versioned descriptive comparison with a documented method, reproducible inputs, source coverage, and uncertainty.

**Acceptance criteria**

- Each method records code/version, inputs, execution time, assumptions, and limitations.
- Units, spatial reference, temporal alignment, missingness, and source coverage are explicit.
- Scenario exploration is bounded and non-operational; outputs are not presented as observed or verified outcomes.
- Results can be regenerated from a fixed input snapshot.

## Phase 08 — Production Engineering

**Goal:** harden a proven product slice for controlled multi-user operation.

**Acceptance criteria**

- Authentication/authorization matches an agreed threat model and data licensing constraints.
- Load, recovery, backup/restore, migration, and dependency-failure tests have explicit targets and pass.
- Ingestion, API, database, and WebSocket health are observable without logging sensitive or disallowed content.
- Performance budgets and availability targets are measured against representative datasets.
- Deployment, source-rights review, retention, incident response, and rollback procedures are documented.

## Cross-cutting risks and decisions

| Risk | Required control |
| --- | --- |
| Unclear source rights or changing API terms | Source approval checklist, rights metadata, retrieval logs, and disable switch |
| Disputed borders/classifications | Multiple dated representations, named source, scope, and visible caveat |
| Duplicate/syndicated reporting | Preserve original references and measure source independence separately |
| Event-time/geolocation uncertainty | Store estimates and precision; never silently convert to exact fact |
| AI fabrication or false certainty | Evidence-bounded retrieval, claim citations, review state, and reproducibility |
| Broad scope before a vertical slice | Gate each phase on working acceptance criteria and an approved source |
| Overbuilt infrastructure | Modular monolith; add queues, graph engines, or services only after measured need |

The exact first implementation task is specified in `docs/PHASE_02_PLAN.md`. `docs/ARCHITECTURE.md` describes the target stack and contracts; `docs/DESIGN_SYSTEM.md` remains the visual authority.
