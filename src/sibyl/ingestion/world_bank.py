import asyncio
import unicodedata
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import quote

import httpx

from ..models import CountryIndicator, CountryProfile
from .registry import WORLD_BANK_SOURCE

COUNTRY_CATALOG_URL = "https://api.worldbank.org/v2/country?format=json&per_page=400"
INDICATORS = (
    ("SP.POP.TOTL", "Population, total"),
    ("NY.GDP.MKTP.CD", "GDP, current US$"),
    ("NY.GDP.PCAP.CD", "GDP per capita, current US$"),
    ("SP.DYN.LE00.IN", "Life expectancy at birth, total (years)"),
)
CATALOG_TTL = timedelta(hours=24)
PROFILE_TTL = timedelta(hours=24)
COUNTRY_ALIASES = {
    "united states of america": "United States",
    "russia": "Russian Federation",
    "iran": "Iran, Islamic Rep.",
    "syria": "Syrian Arab Republic",
    "south korea": "Korea, Rep.",
    "north korea": "Korea, Dem. People's Rep.",
    "vietnam": "Viet Nam",
    "laos": "Lao PDR",
    "venezuela": "Venezuela, RB",
    "turkey": "Turkiye",
    "micronesia": "Micronesia, Fed. Sts.",
    "democratic republic of the congo": "Congo, Dem. Rep.",
    "dem. rep. congo": "Congo, Dem. Rep.",
    "republic of the congo": "Congo, Rep.",
    "congo": "Congo, Rep.",
}


class WorldBankError(RuntimeError):
    pass


class WorldBankCountryNotFound(ValueError):
    pass


class WorldBankAdapter:
    def __init__(
        self,
        *,
        timeout_seconds: float = 10,
        client: httpx.AsyncClient | None = None,
    ):
        if timeout_seconds <= 0 or timeout_seconds > 30:
            raise ValueError("timeout_seconds must be greater than 0 and at most 30")
        self.timeout_seconds = timeout_seconds
        self.client = client
        self._catalog: list[dict[str, Any]] | None = None
        self._catalog_retrieved_at: datetime | None = None
        self._catalog_lock = asyncio.Lock()
        self._profiles: dict[str, CountryProfile] = {}
        self._profile_lock = asyncio.Lock()
        self._indicator_semaphore = asyncio.Semaphore(2)

    async def fetch_profile(self, natural_earth_name: str) -> CountryProfile:
        country = await self._find_country(natural_earth_name)
        code = country.get("id")
        if not isinstance(code, str) or len(code) != 3 or not code.isalpha():
            raise WorldBankError("World Bank country catalog returned an invalid country code")
        async with self._profile_lock:
            now = datetime.now(UTC)
            cached = self._profiles.get(code)
            if cached and now - cached.retrieved_at < PROFILE_TTL:
                return cached.model_copy(update={"natural_earth_name": natural_earth_name})
            results = await asyncio.gather(
                *(
                    self._fetch_indicator(code, indicator_id, name)
                    for indicator_id, name in INDICATORS
                ),
                return_exceptions=True,
            )
            indicators: list[CountryIndicator | None] = []
            for result in results:
                if isinstance(result, BaseException):
                    raise result
                indicators.append(result)
            profile = CountryProfile(
                retrieved_at=datetime.now(UTC),
                natural_earth_name=natural_earth_name,
                country_code=code,
                country_name=country["name"],
                capital_city=self._optional_value(country.get("capitalCity")),
                region=self._nested_value(country, "region"),
                income_level=self._nested_value(country, "incomeLevel"),
                source=WORLD_BANK_SOURCE,
                indicators=[indicator for indicator in indicators if indicator is not None],
                limitations=[
                    "World Bank indicators are source-reported and may lag; the observation year is shown for each value.",
                    "The map boundary name is matched to the World Bank country/economy catalog; unmatched entities are not inferred.",
                    "Country indicators do not establish political status, event severity, or future outcomes.",
                ],
            )
            self._profiles[code] = profile
            return profile

    async def _find_country(self, natural_earth_name: str) -> dict[str, Any]:
        target = self._normalize_name(natural_earth_name)
        alias = COUNTRY_ALIASES.get(target)
        catalog = await self._country_catalog()
        for country in catalog:
            region = country.get("region")
            if not isinstance(region, dict) or region.get("id") == "NA":
                continue
            name = country.get("name")
            if not isinstance(name, str):
                continue
            if self._normalize_name(name) == self._normalize_name(alias or natural_earth_name):
                return country
        raise WorldBankCountryNotFound(
            f"No World Bank country record matched {natural_earth_name!r}"
        )

    async def _country_catalog(self) -> list[dict[str, Any]]:
        async with self._catalog_lock:
            now = datetime.now(UTC)
            if (
                self._catalog is not None
                and self._catalog_retrieved_at is not None
                and now - self._catalog_retrieved_at < CATALOG_TTL
            ):
                return self._catalog
            payload = await self._get_json(COUNTRY_CATALOG_URL)
            if (
                not isinstance(payload, list)
                or len(payload) < 2
                or not isinstance(payload[1], list)
                or not all(isinstance(country, dict) for country in payload[1])
            ):
                raise WorldBankError("World Bank country catalog response has an invalid shape")
            self._catalog = payload[1]
            self._catalog_retrieved_at = now
            return self._catalog

    async def _fetch_indicator(
        self, country_code: str, indicator_id: str, indicator_name: str
    ) -> CountryIndicator | None:
        url = (
            f"https://api.worldbank.org/v2/country/{country_code}/indicator/"
            f"{quote(indicator_id, safe='.')}"
            "?format=json&per_page=10&source=2"
        )
        async with self._indicator_semaphore:
            payload = await self._get_json(url)
        if (
            not isinstance(payload, list)
            or len(payload) < 2
            or not isinstance(payload[0], dict)
            or str(payload[0].get("sourceid")) != "2"
            or not isinstance(payload[1], list)
        ):
            raise WorldBankError(
                f"World Bank indicator {indicator_id} response has an invalid shape"
            )
        for row in payload[1]:
            if not isinstance(row, dict) or row.get("value") is None:
                continue
            indicator = row.get("indicator")
            if not isinstance(indicator, dict) or indicator.get("id") != indicator_id:
                raise WorldBankError(
                    f"World Bank indicator {indicator_id} returned mismatched data"
                )
            if row.get("countryiso3code") != country_code:
                raise WorldBankError(
                    f"World Bank indicator {indicator_id} returned mismatched country"
                )
            value = row.get("value")
            year = row.get("date")
            if (
                isinstance(value, bool)
                or not isinstance(value, int | float)
                or not isinstance(year, str)
                or not year.isdigit()
            ):
                raise WorldBankError(f"World Bank indicator {indicator_id} returned invalid data")
            return CountryIndicator(
                id=indicator_id,
                name=indicator_name,
                value=value,
                unit=str(row.get("unit") or ""),
                year=int(year),
            )
        return None

    async def _get_json(self, url: str) -> Any:
        if self.client is not None:
            return await self._get_with_client(self.client, url)
        async with httpx.AsyncClient(follow_redirects=False) as client:
            return await self._get_with_client(client, url)

    async def _get_with_client(self, client: httpx.AsyncClient, url: str) -> Any:
        try:
            response = await client.get(
                url,
                timeout=self.timeout_seconds,
                headers={"Accept": "application/json"},
                follow_redirects=False,
            )
        except httpx.TimeoutException as exc:
            raise WorldBankError("World Bank API request timed out") from exc
        except httpx.TransportError as exc:
            raise WorldBankError("World Bank API transport failure") from exc
        if response.status_code == 429:
            raise WorldBankError("World Bank API returned HTTP 429; no retry was attempted")
        if not response.is_success:
            raise WorldBankError(f"World Bank API returned HTTP {response.status_code}")
        try:
            return response.json()
        except (ValueError, UnicodeDecodeError) as exc:
            raise WorldBankError("World Bank API returned invalid JSON") from exc

    @staticmethod
    def _normalize_name(value: str) -> str:
        folded = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
        return " ".join(
            "".join(
                character
                for character in folded.casefold()
                if character.isalnum() or character.isspace()
            ).split()
        )

    @staticmethod
    def _optional_value(value: Any) -> str | None:
        return value.strip() if isinstance(value, str) and value.strip() else None

    @classmethod
    def _nested_value(cls, country: dict[str, Any], key: str) -> str | None:
        value = country.get(key)
        return cls._optional_value(value.get("value")) if isinstance(value, dict) else None
