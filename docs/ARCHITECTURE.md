# SIBYL architecture

```mermaid
flowchart LR
  Browser[React application] -->|HTTP| API[FastAPI]
  Browser -->|WebSocket snapshots| API
  Browser -->|Atlas route only| Cesium[CesiumJS and local Natural Earth tiles]
  API -->|fixture mode| Fixtures[Synthetic JSON observations]
  API -->|DATABASE_URL| PostGIS[(PostgreSQL and PostGIS)]
```

## API and data flow

FastAPI constructs a `Snapshot` from validated `Observation` records. The health endpoint identifies fixture or PostGIS storage. The observations endpoint returns a typed snapshot. The read-only WebSocket sends an immediate snapshot and then refreshes every 15 seconds.

The browser validates every snapshot before rendering. The Overview page derives its record count, represented categories, provenance count, and delivery timestamp directly from that snapshot. The Atlas filters the same observation collection and passes it to Cesium.

## Storage

Without `DATABASE_URL`, the service uses `src/sibyl/observations.json`. With `DATABASE_URL`, startup creates the PostGIS extension and an `observations` table with an EPSG:4326 point column, then seeds any missing fixture IDs. The Compose stack publishes only the Nginx web endpoint at `127.0.0.1:8081`.

## Frontend boundaries

The shell, Overview, planned views, and reusable components do not import Cesium. `views/Atlas.tsx` imports `Globe.tsx`, while `App.tsx` lazy-loads Atlas. This gives Vite a route-level Cesium chunk and avoids downloading globe code for Overview, Analysis, Sources, and Simulation views.

## Cesium bundle boundary

The verified production build emits an application entry chunk of approximately 194 kB minified and an Atlas chunk of approximately 4.24 MB minified. Vite therefore continues to report a large-chunk warning for Atlas. The current boundary already prevents Cesium from loading before the user opens Atlas. Additional `manualChunks` configuration would redistribute the same runtime rather than reduce transferred bytes, and could increase request overhead. Further optimization is deferred until loading telemetry identifies a user-visible problem or a measured reduction can be achieved by narrowing Cesium module usage.
