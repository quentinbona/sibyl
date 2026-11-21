from .models import SourceEntry

UCDP_CANDIDATE_SOURCE_ID = "ucdp-candidate-events"
UCDP_GED_SOURCE_ID = "ucdp-ged"
UCDP_DATASET_VERSION = "26.0.9"
UCDP_GED_DATASET_VERSION = "26.1"
UCDP_CSV_URL = "https://ucdp.uu.se/downloads/candidateged/GEDEvent_v26_0_9.csv"
UCDP_GED_ZIP_URL = "https://ucdp.uu.se/downloads/ged/ged261-csv.zip"
UCDP_DOWNLOAD_PAGE = "https://ucdp.uu.se/downloads/"
UCDP_CODEBOOK_URL = "https://ucdp.uu.se/downloads/candidateged/ucdp-candidate-codebook1.5.pdf"
UCDP_MIN_POLL_INTERVAL_SECONDS = 24 * 60 * 60
UCDP_GED_MIN_POLL_INTERVAL_SECONDS = 30 * 24 * 60 * 60

UCDP_CANDIDATE_SOURCE = SourceEntry(
    id=UCDP_CANDIDATE_SOURCE_ID,
    name=f"UCDP Candidate Events Dataset {UCDP_DATASET_VERSION}",
    provider="Uppsala Conflict Data Program",
    kind="public_dataset",
    provenance=f"UCDP Candidate Events Dataset v{UCDP_DATASET_VERSION}",
    synthetic_only=False,
    spatial_reference="EPSG:4326",
    license_or_access=(
        "CC BY 4.0; free public CSV download with attribution and citation of the "
        "relevant UCDP publications"
    ),
    attribution=(
        "UCDP Candidate Events Dataset; Hegre et al. (2020), "
        "https://doi.org/10.1177/2053168020935257; CC BY 4.0"
    ),
    retrieval_reference=UCDP_CSV_URL,
    spatial_coverage="Global candidate event locations reported by UCDP",
    temporal_coverage=(
        "Monthly candidate release v26.0.9, covering reports through September 2026"
    ),
    access_method="Bounded unauthenticated HTTPS download of the official UCDP CSV release",
    refresh_policy=(
        "Check the pinned monthly release every 24 hours; review and update the version "
        "when UCDP publishes a new release"
    ),
    validation_status="approved",
    review_notes=(
        "The official UCDP download center states that current datasets are CC BY 4.0 and "
        "require citation. This adapter uses the public CSV, not the token-protected API. "
        "Candidate records are preliminary source-coded events, not verified facts. "
        "Only event metadata and UCDP-coded estimate ranges are retained; source article "
        "text and headlines are not stored. Version and codebook are displayed."
    ),
    adapter_version="1.0.0",
)

UCDP_GED_SOURCE = SourceEntry(
    id=UCDP_GED_SOURCE_ID,
    name=f"UCDP Georeferenced Event Dataset {UCDP_GED_DATASET_VERSION}",
    provider="Uppsala Conflict Data Program",
    kind="public_dataset",
    provenance=f"UCDP Georeferenced Event Dataset v{UCDP_GED_DATASET_VERSION}",
    synthetic_only=False,
    spatial_reference="EPSG:4326",
    license_or_access=(
        "CC BY 4.0; free public download with attribution and citation of the relevant "
        "UCDP publications"
    ),
    attribution=(
        "UCDP Georeferenced Event Dataset; Davies, Pettersson & Öberg (2026), "
        "https://doi.org/10.1093/jopres/xjag046; Sundberg & Melander (2013); CC BY 4.0"
    ),
    retrieval_reference=UCDP_GED_ZIP_URL,
    spatial_coverage="Global UCDP GED georeferenced events",
    temporal_coverage="UCDP GED version 26.1, covering organized violence through 2025",
    access_method="Bounded unauthenticated HTTPS download of the official UCDP CSV archive",
    refresh_policy=(
        "Check the pinned annual release every 30 days; review and update the version "
        "when UCDP publishes a new release"
    ),
    validation_status="approved",
    review_notes=(
        "The official UCDP download center states that current datasets are CC BY 4.0 and "
        "require citation. The dataset archive is publicly downloadable without API "
        "authentication. Event dates, locations, and fatality estimates are source-coded "
        "and uncertain; preserve the codebook fields and attribution."
    ),
    adapter_version="1.0.0",
)
