CREATE TABLE IF NOT EXISTS source_registry (
    id text PRIMARY KEY,
    name text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('synthetic_fixture', 'public_dataset')),
    provenance text NOT NULL,
    synthetic_only boolean NOT NULL,
    spatial_reference text NOT NULL CHECK (spatial_reference = 'EPSG:4326'),
    license_or_access text NOT NULL,
    attribution text NOT NULL,
    retrieval_reference text NOT NULL,
    refresh_policy text,
    validation_status text NOT NULL CHECK (validation_status IN ('approved', 'rejected', 'pending_review')),
    review_notes text NOT NULL,
    adapter_version text,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ingest_runs (
    id uuid PRIMARY KEY,
    source_id text NOT NULL REFERENCES source_registry(id),
    started_at timestamptz NOT NULL,
    completed_at timestamptz,
    retrieved_at timestamptz,
    source_revision text,
    status text NOT NULL CHECK (status IN ('running', 'succeeded', 'failed')),
    accepted_count integer NOT NULL DEFAULT 0 CHECK (accepted_count >= 0),
    quarantined_count integer NOT NULL DEFAULT 0 CHECK (quarantined_count >= 0),
    error text
);

CREATE INDEX IF NOT EXISTS ingest_runs_source_started_idx
    ON ingest_runs (source_id, started_at DESC);

CREATE TABLE IF NOT EXISTS geospatial_events (
    id text PRIMARY KEY,
    model_version integer NOT NULL CHECK (model_version = 1),
    source_id text NOT NULL REFERENCES source_registry(id),
    external_id text NOT NULL,
    event_type text NOT NULL,
    title text NOT NULL,
    place text NOT NULL,
    observed_at timestamptz NOT NULL,
    source_updated_at timestamptz NOT NULL,
    retrieved_at timestamptz NOT NULL,
    location geometry(Point, 4326) NOT NULL,
    depth_km double precision NOT NULL,
    magnitude double precision,
    event_url text NOT NULL,
    status text NOT NULL,
    provenance text NOT NULL,
    source_payload jsonb NOT NULL,
    first_ingest_run_id uuid NOT NULL REFERENCES ingest_runs(id),
    last_ingest_run_id uuid NOT NULL REFERENCES ingest_runs(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (source_id, external_id),
    CHECK (ST_SRID(location) = 4326)
);

CREATE INDEX IF NOT EXISTS geospatial_events_location_gix
    ON geospatial_events USING gist (location);
CREATE INDEX IF NOT EXISTS geospatial_events_observed_at_idx
    ON geospatial_events (observed_at DESC);
CREATE INDEX IF NOT EXISTS geospatial_events_source_observed_idx
    ON geospatial_events (source_id, observed_at DESC);

CREATE TABLE IF NOT EXISTS ingestion_quarantine (
    id bigserial PRIMARY KEY,
    source_id text NOT NULL REFERENCES source_registry(id),
    external_id text,
    record_hash text NOT NULL,
    reason text NOT NULL,
    payload jsonb NOT NULL,
    first_ingest_run_id uuid NOT NULL REFERENCES ingest_runs(id),
    last_ingest_run_id uuid NOT NULL REFERENCES ingest_runs(id),
    first_seen_at timestamptz NOT NULL,
    last_seen_at timestamptz NOT NULL,
    occurrence_count integer NOT NULL DEFAULT 1 CHECK (occurrence_count > 0),
    UNIQUE (source_id, record_hash)
);

CREATE INDEX IF NOT EXISTS ingestion_quarantine_source_seen_idx
    ON ingestion_quarantine (source_id, last_seen_at DESC);
