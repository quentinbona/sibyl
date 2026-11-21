from .models import SourceEntry

USGS_SOURCE_ID = "usgs-earthquakes"
USGS_PROVENANCE = "U.S. Geological Survey Earthquake Hazards Program"
USGS_DEFAULT_FEED_URL = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson"

USGS_SOURCE = SourceEntry(
    id=USGS_SOURCE_ID,
    name="USGS Earthquake Hazards Program GeoJSON Summary Feed",
    provider="U.S. Geological Survey",
    kind="public_dataset",
    provenance=USGS_PROVENANCE,
    synthetic_only=False,
    spatial_reference="EPSG:4326",
    license_or_access=(
        "USGS-authored data are U.S. public-domain information; source credit requested"
    ),
    attribution="Earthquake data courtesy of the U.S. Geological Survey",
    retrieval_reference=USGS_DEFAULT_FEED_URL,
    spatial_coverage="Global point-event coverage as reported by the USGS feed",
    temporal_coverage="Rolling past 24 hours at retrieval time",
    access_method="HTTPS GeoJSON summary feed",
    refresh_policy="Manual bounded ingestion of the rolling past-day summary feed",
    validation_status="approved",
    review_notes=(
        "Approved for public earthquake event ingestion. Global rolling feed; reported events "
        "may be revised or deleted under the USGS feed lifecycle policy."
    ),
    adapter_version="1.0.0",
)

NATURAL_EARTH_SOURCE = SourceEntry(
    id="natural-earth-admin-0-110m",
    name="Natural Earth Admin 0 country boundaries, 1:110m",
    provider="Natural Earth",
    kind="public_dataset",
    provenance="Natural Earth 1:110m Admin 0 country boundaries",
    synthetic_only=False,
    spatial_reference="EPSG:4326",
    license_or_access="Natural Earth data is public domain",
    attribution="Made with Natural Earth (https://www.naturalearthdata.com/)",
    retrieval_reference=(
        "https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-countries/"
    ),
    spatial_coverage="Global country polygons",
    temporal_coverage="Natural Earth 4.1.0 static boundary representation",
    access_method="Bundled Natural Earth TopoJSON through world-atlas 2.0.2",
    refresh_policy="Pinned package data; review source and boundary changes before updates",
    validation_status="approved",
    review_notes=(
        "Low-resolution source depictions are not universal determinations of borders or "
        "territorial claims. Attribution is displayed in Atlas."
    ),
    adapter_version="world-atlas 2.0.2",
)

WORLD_BANK_SOURCE = SourceEntry(
    id="world-bank-wdi",
    name="World Bank World Development Indicators",
    provider="World Bank",
    kind="public_dataset",
    provenance="World Bank World Development Indicators",
    synthetic_only=False,
    spatial_reference="EPSG:4326",
    license_or_access=(
        "CC BY 4.0 default for World Bank open datasets; attribution and change notice required"
    ),
    attribution=(
        "World Bank, World Development Indicators, CC BY 4.0 "
        "(https://datacatalog.worldbank.org/public-licenses)"
    ),
    retrieval_reference="https://api.worldbank.org/v2/",
    spatial_coverage="World Bank country/economy catalog; source definitions may differ from map boundaries",
    temporal_coverage="Latest non-null annual indicator values returned by the World Development Indicators API",
    access_method="Unauthenticated HTTPS Indicators API v2; on-demand country profiles",
    refresh_policy="On demand; 24-hour in-process cache for country catalog and indicator profiles",
    validation_status="approved",
    review_notes=(
        "World Bank Data Catalog states that World Bank-produced open datasets default to CC BY 4.0. "
        "WDI values may lag; display each indicator's observation year and the API retrieval timestamp."
    ),
    adapter_version="1.0.0",
)
