import asyncio

import httpx
import pytest

from sibyl.ingestion.world_bank import (
    COUNTRY_CATALOG_URL,
    WorldBankAdapter,
    WorldBankCountryNotFound,
    WorldBankError,
)

COUNTRY = {
    "id": "USA",
    "name": "United States",
    "capitalCity": "Washington D.C.",
    "region": {"id": "NAC", "value": "North America"},
    "incomeLevel": {"id": "HIC", "value": "High income"},
}


def test_profile_maps_natural_earth_name_and_returns_latest_wdi_values():
    requests = []

    def handler(request):
        requests.append(request)
        if str(request.url) == COUNTRY_CATALOG_URL:
            return httpx.Response(
                200,
                json=[
                    {"total": 2},
                    [{"id": "WLD", "name": "World", "region": {"id": "NA"}}, COUNTRY],
                ],
                request=request,
            )
        indicator_id = request.url.path.rsplit("/", 1)[-1]
        return httpx.Response(
            200,
            json=[
                {"sourceid": "2"},
                [
                    {
                        "indicator": {"id": indicator_id},
                        "countryiso3code": "USA",
                        "date": "2024",
                        "value": 123.5,
                        "unit": "test unit",
                    }
                ],
            ],
            request=request,
        )

    async def scenario():
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(handler), follow_redirects=True
        ) as client:
            adapter = WorldBankAdapter(client=client)
            profile = await adapter.fetch_profile("United States of America")
            cached = await adapter.fetch_profile("United States")
        return profile, cached

    profile, cached = asyncio.run(scenario())

    assert profile.country_code == "USA"
    assert profile.country_name == "United States"
    assert profile.natural_earth_name == "United States of America"
    assert profile.region == "North America"
    assert len(profile.indicators) == 4
    assert all(indicator.year == 2024 for indicator in profile.indicators)
    assert cached.country_code == profile.country_code
    assert cached.natural_earth_name == "United States"
    assert len(requests) == 5


def test_unmatched_country_does_not_infer_world_bank_identity():
    def handler(request):
        return httpx.Response(
            200,
            json=[{"total": 1}, [{"id": "USA", "name": "United States", "region": {"id": "NAC"}}]],
            request=request,
        )

    async def scenario():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            await WorldBankAdapter(client=client).fetch_profile("Unrecognized territory")

    with pytest.raises(WorldBankCountryNotFound):
        asyncio.run(scenario())


def test_world_bank_rate_limit_is_reported_without_retry():
    calls = 0

    def handler(request):
        nonlocal calls
        calls += 1
        return httpx.Response(429, request=request)

    async def scenario():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            await WorldBankAdapter(client=client)._get_json(COUNTRY_CATALOG_URL)

    with pytest.raises(WorldBankError, match="HTTP 429"):
        asyncio.run(scenario())
    assert calls == 1
