CREATE TABLE IF NOT EXISTS gdelt_poll_state (
    source_id text PRIMARY KEY REFERENCES source_registry(id),
    next_allowed_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS gdelt_articles (
    id text PRIMARY KEY,
    source_id text NOT NULL REFERENCES source_registry(id),
    external_id text NOT NULL,
    title text NOT NULL,
    publisher_url text NOT NULL,
    publisher_domain text NOT NULL,
    source_seen_at timestamptz,
    language text,
    source_country text,
    retrieved_at timestamptz NOT NULL,
    provenance text NOT NULL,
    first_ingest_run_id uuid NOT NULL REFERENCES ingest_runs(id),
    last_ingest_run_id uuid NOT NULL REFERENCES ingest_runs(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (source_id, external_id)
);

CREATE INDEX IF NOT EXISTS gdelt_articles_source_seen_at_idx
    ON gdelt_articles (source_seen_at DESC);
CREATE INDEX IF NOT EXISTS gdelt_articles_source_seen_idx
    ON gdelt_articles (source_id, source_seen_at DESC);
