CREATE TABLE IF NOT EXISTS conflict_events (
    id text PRIMARY KEY,
    source_id text NOT NULL REFERENCES source_registry(id),
    external_id text NOT NULL,
    relation_id text NOT NULL,
    dataset_version text NOT NULL,
    event_date_start date NOT NULL,
    event_date_end date NOT NULL,
    country text NOT NULL,
    region text,
    place text,
    conflict_name text,
    type_of_violence integer NOT NULL,
    code_status text,
    date_precision integer,
    location_precision integer,
    event_clarity integer,
    latitude double precision,
    longitude double precision,
    location geometry(Point, 4326),
    deaths_estimate_best integer,
    deaths_estimate_low integer,
    deaths_estimate_high integer,
    retrieved_at timestamptz NOT NULL,
    first_ingest_run_id uuid NOT NULL REFERENCES ingest_runs(id),
    last_ingest_run_id uuid NOT NULL REFERENCES ingest_runs(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (source_id, external_id),
    CHECK (event_date_end >= event_date_start),
    CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
    CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
    CHECK ((latitude IS NULL) = (longitude IS NULL)),
    CHECK (deaths_estimate_best IS NULL OR deaths_estimate_best >= 0),
    CHECK (deaths_estimate_low IS NULL OR deaths_estimate_low >= 0),
    CHECK (deaths_estimate_high IS NULL OR deaths_estimate_high >= 0)
);

CREATE INDEX IF NOT EXISTS conflict_events_date_idx
    ON conflict_events (event_date_start DESC, id);
CREATE INDEX IF NOT EXISTS conflict_events_country_date_idx
    ON conflict_events (country, event_date_start DESC);
CREATE INDEX IF NOT EXISTS conflict_events_location_idx
    ON conflict_events USING GIST (location);

CREATE TABLE IF NOT EXISTS ucdp_ingestion_quarantine (
    source_id text NOT NULL REFERENCES source_registry(id),
    record_hash text NOT NULL,
    external_id text,
    reason text NOT NULL,
    first_ingest_run_id uuid NOT NULL REFERENCES ingest_runs(id),
    last_ingest_run_id uuid NOT NULL REFERENCES ingest_runs(id),
    occurrence_count integer NOT NULL DEFAULT 1,
    first_seen_at timestamptz NOT NULL,
    last_seen_at timestamptz NOT NULL,
    PRIMARY KEY (source_id, record_hash)
);
