import asyncio
import csv
import io
import zipfile
from datetime import UTC, datetime

import httpx
import pytest

from sibyl.ingestion.ucdp import (
    UCDPCandidateAdapter,
    UCDPError,
    UCDPGEDAdapter,
)
from sibyl.ingestion.ucdp_registry import (
    UCDP_CANDIDATE_SOURCE_ID,
    UCDP_GED_SOURCE_ID,
)

COLUMNS = [
    "id",
    "relid",
    "year",
    "type_of_violence",
    "code_status",
    "where_prec",
    "where_description",
    "country",
    "region",
    "conflict_name",
    "event_clarity",
    "date_prec",
    "date_start",
    "date_end",
    "latitude",
    "longitude",
    "best",
    "low",
    "high",
    "source_article",
]

ROW = {
    "id": "42",
    "relid": "PAK-2026-1-857-409",
    "year": "2026",
    "type_of_violence": "1",
    "code_status": "Check deaths",
    "where_prec": "1",
    "where_description": "Patan village, Kunar province",
    "country": "Afghanistan",
    "region": "Asia",
    "conflict_name": "Pakistan: Government",
    "event_clarity": "1",
    "date_prec": "1",
    "date_start": "2026-09-21 00:00:00.000",
    "date_end": "2026-09-21 00:00:00.000",
    "latitude": "34.6253",
    "longitude": "70.7905",
    "best": "28",
    "low": "3",
    "high": "31",
    "source_article": "Source text is intentionally not retained.",
}


def make_csv(rows):
    output = io.StringIO(newline="")
    writer = csv.DictWriter(output, fieldnames=COLUMNS)
    writer.writeheader()
    writer.writerows(rows)
    return output.getvalue().encode()


def make_zip(csv_content):
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("ged.csv", csv_content)
    return output.getvalue()


def test_candidate_adapter_normalizes_attributed_event_metadata_only():
    retrieved_at = datetime(2026, 11, 19, tzinfo=UTC)
    batch = UCDPCandidateAdapter().normalize(make_csv([ROW]), retrieved_at=retrieved_at)

    assert batch.source_id == UCDP_CANDIDATE_SOURCE_ID
    assert batch.dataset_version == "26.0.9"
    assert batch.retrieved_at == retrieved_at
    assert batch.rejected == []
    assert len(batch.events) == 1
    event = batch.events[0]
    assert event.id == "ucdp-candidate:42"
    assert event.event_date_start.isoformat() == "2026-09-21"
    assert event.country == "Afghanistan"
    assert event.latitude == 34.6253
    assert (event.deaths_estimate_low, event.deaths_estimate_best, event.deaths_estimate_high) == (
        3,
        28,
        31,
    )
    assert "source_article" not in event.model_dump()


def test_candidate_adapter_quarantines_invalid_event_without_retaining_source_text():
    row = {**ROW, "latitude": "91"}
    batch = UCDPCandidateAdapter().normalize(make_csv([row]))

    assert batch.events == []
    assert len(batch.rejected) == 1
    assert batch.rejected[0].external_id == "42"
    assert batch.rejected[0].reason == "coordinates out of range"
    assert "Source text" not in batch.rejected[0].model_dump_json()


def test_ged_adapter_reads_bounded_zip_and_keeps_source_identity_separate():
    batch = UCDPGEDAdapter().normalize(make_zip(make_csv([ROW])))

    assert batch.source_id == UCDP_GED_SOURCE_ID
    assert batch.dataset_version == "26.1"
    assert batch.events[0].id == "ucdp-ged:42"
    assert batch.events[0].source_id != UCDP_CANDIDATE_SOURCE_ID


def test_adapter_rejects_unexpected_csv_schema():
    with pytest.raises(UCDPError, match="unexpected schema"):
        UCDPCandidateAdapter().normalize(b"id,relid\n42,test\n")


def test_ged_adapter_rejects_invalid_archive():
    with pytest.raises(UCDPError, match="not a valid ZIP"):
        UCDPGEDAdapter().normalize(b"not a zip")


def test_adapter_does_not_follow_redirects():
    def handler(request):
        return httpx.Response(302, headers={"Location": "https://example.com/data.csv"})

    async def scenario():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            await UCDPCandidateAdapter(client=client).fetch()

    with pytest.raises(UCDPError, match="unexpected redirect"):
        asyncio.run(scenario())
