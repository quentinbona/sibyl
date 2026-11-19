import pytest
from fastapi.testclient import TestClient

from sibyl.app import app
from sibyl.models import Snapshot


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with TestClient(app) as client:
        yield client


@pytest.fixture
def snapshot(client):
    response = client.get("/api/observations")
    assert response.status_code == 200
    return Snapshot.model_validate(response.json())


def test_health_reports_fixture_storage(client):
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["storage"] == "fixture"


def test_observation_endpoint_matches_snapshot_contract(snapshot):
    assert snapshot.type == "snapshot"
    assert snapshot.observations


def test_observations_have_unique_ids_and_synthetic_provenance(snapshot):
    observations = snapshot.observations

    assert len({row.id for row in observations}) == len(observations)
    assert {row.source for row in observations} == {"SIBYL synthetic dataset"}


def test_observation_timestamps_do_not_exceed_snapshot_time(snapshot):
    assert all(row.observed_at <= snapshot.generated_at for row in snapshot.observations)


def test_websocket_snapshot_matches_http_snapshot(client, snapshot):
    with client.websocket_connect("/api/stream") as stream:
        streamed = Snapshot.model_validate(stream.receive_json())

    assert streamed.observations == snapshot.observations
