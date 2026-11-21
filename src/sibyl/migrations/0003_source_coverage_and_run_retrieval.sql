ALTER TABLE source_registry
    ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'unknown',
    ADD COLUMN IF NOT EXISTS spatial_coverage text NOT NULL DEFAULT 'unspecified',
    ADD COLUMN IF NOT EXISTS temporal_coverage text NOT NULL DEFAULT 'unspecified',
    ADD COLUMN IF NOT EXISTS access_method text NOT NULL DEFAULT 'unspecified';

ALTER TABLE ingest_runs
    ADD COLUMN IF NOT EXISTS retrieval_reference text NOT NULL DEFAULT 'unspecified';
