import pytest
from fastapi import WebSocketDisconnect
from fastapi.testclient import TestClient

from sibyl.app import app
from sibyl.ingestion.registry import WORLD_BANK_SOURCE
from sibyl.models import CountryProfile
from sibyl.store import Store


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with TestClient(app) as test_client:
        yield test_client


def test_health_reports_database_requirement_without_serving_fixtures(client):
    response = client.get("/api/health")

    assert response.status_code == 503
    assert response.json()["detail"] == (
        "PostGIS is required to serve observations; synthetic fixtures are disabled"
    )


def test_observations_returns_service_unavailable_without_database(client):
    response = client.get("/api/observations")

    assert response.status_code == 503
    assert response.json()["detail"] == (
        "PostGIS is required to serve observations; synthetic fixtures are disabled"
    )


def test_source_catalog_exposes_registered_usgs_source_without_claiming_retrieval(client):
    response = client.get("/api/v1/sources")

    assert response.status_code == 200
    sources = response.json()
    source = next(entry for entry in sources if entry["source"]["id"] == "usgs-earthquakes")
    assert source["source"]["id"] == "usgs-earthquakes"
    assert source["source"]["provenance"] == ("U.S. Geological Survey Earthquake Hazards Program")
    assert source["latest_run"] is None
    gdelt = next(
        entry for entry in sources if entry["source"]["id"] == "gdelt-doc-geopolitical-news"
    )
    assert gdelt["latest_run"] is None
    natural_earth = next(
        entry for entry in sources if entry["source"]["id"] == "natural-earth-admin-0-110m"
    )
    assert natural_earth["source"]["attribution"].startswith("Made with Natural Earth")
    assert natural_earth["latest_run"] is None
    world_bank = next(entry for entry in sources if entry["source"]["id"] == "world-bank-wdi")
    assert "CC BY 4.0" in world_bank["source"]["license_or_access"]
    assert world_bank["latest_run"] is None
    ucdp_ged = next(entry for entry in sources if entry["source"]["id"] == "ucdp-ged")
    assert "CC BY 4.0" in ucdp_ged["source"]["license_or_access"]
    assert ucdp_ged["latest_run"] is None
    ucdp_candidate = next(
        entry for entry in sources if entry["source"]["id"] == "ucdp-candidate-events"
    )
    assert "preliminary" in ucdp_candidate["source"]["review_notes"]
    assert ucdp_candidate["latest_run"] is None


def test_public_news_endpoint_returns_unavailable_without_database(client):
    response = client.get("/api/v1/news")

    assert response.status_code == 503
    assert response.json()["detail"] == (
        "PostGIS is required to serve public news; no cached records are available"
    )


def test_conflict_endpoint_returns_unavailable_without_database(client):
    response = client.get("/api/v1/conflicts/events")

    assert response.status_code == 503
    assert response.json()["detail"] == (
        "PostGIS is required to serve conflict events; no cached records are available"
    )


def test_conflict_endpoint_validates_source_filter(client):
    response = client.get("/api/v1/conflicts/events", params={"source_id": "unregistered-source"})

    assert response.status_code == 422


def test_conflict_trends_endpoint_requires_valid_range_and_stored_data(client):
    unavailable = client.get("/api/v1/conflicts/trends")
    assert unavailable.status_code == 503
    reversed_range = client.get(
        "/api/v1/conflicts/trends",
        params={"from_year": 2026, "to_year": 2025},
    )
    assert reversed_range.status_code == 422
    excessive_range = client.get(
        "/api/v1/conflicts/trends",
        params={"from_year": 1989, "to_year": 2089},
    )
    assert excessive_range.status_code == 422


def test_country_profile_route_preserves_world_bank_source_metadata(client, monkeypatch):
    profile = CountryProfile(
        retrieved_at="2026-11-19T12:00:00Z",
        natural_earth_name="United States of America",
        country_code="USA",
        country_name="United States",
        capital_city="Washington D.C.",
        region="North America",
        income_level="High income",
        source=WORLD_BANK_SOURCE,
        indicators=[],
        limitations=["Annual values may lag."],
    )

    class FakeWorldBankAdapter:
        async def fetch_profile(self, natural_earth_name):
            assert natural_earth_name == "United States of America"
            return profile

    monkeypatch.setattr(client.app.state, "world_bank_adapter", FakeWorldBankAdapter())
    response = client.get(
        "/api/v1/countries/profile",
        params={"name": "United States of America"},
    )

    assert response.status_code == 200
    assert response.json()["country_code"] == "USA"
    assert response.json()["source"]["id"] == "world-bank-wdi"


def test_geospatial_event_maps_to_seismic_observation():
    observation = Store.map_geospatial_event(
        {
            "id": "usgs-earthquakes:test1",
            "title": "M 5.2 - Test Place",
            "detail": "10 km Test Place",
            "observed_at": "2026-11-19T12:00:00Z",
            "source": "U.S. Geological Survey Earthquake Hazards Program",
            "latitude": 34.5,
            "longitude": -120.2,
        }
    )

    assert observation.category == "Seismic"
    assert observation.source == "U.S. Geological Survey Earthquake Hazards Program"
    assert observation.latitude == 34.5
    assert observation.longitude == -120.2


def test_merge_excludes_synthetic_records_from_observation_and_event_rows():
    synthetic = {
        "id": "synthetic:test",
        "title": "Synthetic observation",
        "category": "Test",
        "latitude": 0.0,
        "longitude": 0.0,
        "observed_at": "2026-11-19T12:00:00Z",
        "source": "SIBYL synthetic dataset",
        "detail": "test fixture",
    }
    earthquake = {
        "id": "usgs-earthquakes:test1",
        "title": "M 5.2 - Test Place",
        "detail": "10 km Test Place",
        "observed_at": "2026-11-19T12:00:00Z",
        "source": "U.S. Geological Survey Earthquake Hazards Program",
        "latitude": 34.5,
        "longitude": -120.2,
    }

    merged = Store.merge_observations([synthetic], [synthetic, earthquake])

    assert {row.source for row in merged} == {
        "U.S. Geological Survey Earthquake Hazards Program",
    }
    assert {row.id for row in merged} == {earthquake["id"]}


def test_websocket_closes_when_live_storage_is_unavailable(client):
    with client.websocket_connect("/api/stream") as stream:
        with pytest.raises(WebSocketDisconnect) as error:
            stream.receive_json()

    assert error.value.code == 1013
