from urllib.parse import urlencode

from .models import SourceEntry

GDELT_SOURCE_ID = "gdelt-doc-geopolitical-news"
GDELT_PROVENANCE = "GDELT Project DOC 2.0"
GDELT_ENDPOINT = "https://api.gdeltproject.org/api/v2/doc/doc"
GDELT_MIN_POLL_INTERVAL_SECONDS = 15 * 60
GDELT_MAX_RESULTS = 50
GDELT_QUERY_PARAMETERS = {
    "query": "(geopolitics OR conflict OR diplomacy OR sanctions)",
    "mode": "ArtList",
    "format": "json",
    "timespan": "3months",
    "maxrecords": str(GDELT_MAX_RESULTS),
    "sort": "DateDesc",
}
GDELT_RUN_REFERENCE = f"{GDELT_ENDPOINT}?{urlencode(GDELT_QUERY_PARAMETERS)}"

GDELT_SOURCE = SourceEntry(
    id=GDELT_SOURCE_ID,
    name="GDELT DOC 2.0 metadata search",
    provider="GDELT Project",
    kind="public_dataset",
    provenance=GDELT_PROVENANCE,
    synthetic_only=False,
    spatial_reference="EPSG:4326",
    license_or_access=(
        "GDELT datasets permit unlimited research, commercial, and governmental use and "
        "redistribution with citation and a link to https://www.gdeltproject.org/; "
        "see https://www.gdeltproject.org/about.html#termsofuse"
    ),
    attribution="GDELT Project DOC 2.0 (https://www.gdeltproject.org/)",
    retrieval_reference=GDELT_ENDPOINT,
    spatial_coverage="Global publisher metadata returned by the fixed geopolitical query",
    temporal_coverage="Rolling three-month DOC 2.0 search window",
    access_method="Bounded HTTPS JSON query to the GDELT DOC 2.0 API",
    refresh_policy="Automatic best-effort polling; at least 15 minutes between requests and honors HTTP 429 Retry-After",
    validation_status="approved",
    review_notes=(
        "GDELT terms permit redistribution with attribution, reviewed at "
        "https://www.gdeltproject.org/about.html#termsofuse. Metadata-only ingestion; "
        "publisher reports are not independently corroborated, and article bodies are not fetched. "
        "The API previously returned HTTP 429."
    ),
    adapter_version="1.0.0",
)
