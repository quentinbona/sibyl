CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS observations (
    id text PRIMARY KEY,
    title text NOT NULL,
    category text NOT NULL,
    location geometry(Point, 4326) NOT NULL,
    observed_at timestamptz NOT NULL,
    source text NOT NULL,
    detail text NOT NULL
);
