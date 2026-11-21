import asyncio
import hashlib
import json
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlparse

import httpx
from pydantic import ValidationError

from .models import GeospatialEvent, NormalizedBatch, QuarantinedRecord
from .registry import USGS_PROVENANCE, USGS_SOURCE_ID


class USGSFetchError(RuntimeError):
    pass


class USGSFeedError(ValueError):
    pass


class USGSGeoJSONAdapter:
    def __init__(
        self,
        *,
        timeout_seconds: float = 10,
        max_attempts: int = 3,
        backoff_seconds: float = 0.25,
        client: httpx.AsyncClient | None = None,
    ):
        if max_attempts < 1 or max_attempts > 5:
            raise ValueError("max_attempts must be between 1 and 5")
        if timeout_seconds <= 0 or timeout_seconds > 60:
            raise ValueError("timeout_seconds must be between 0 and 60")
        self.timeout_seconds = timeout_seconds
        self.max_attempts = max_attempts
        self.backoff_seconds = max(0, min(backoff_seconds, 5))
        self.client = client

    async def fetch(self, url: str) -> dict[str, Any]:
        self._validate_feed_url(url)
        if self.client is not None:
            return await self._fetch_with_client(self.client, url)
        async with httpx.AsyncClient() as client:
            return await self._fetch_with_client(client, url)

    async def _fetch_with_client(self, client: httpx.AsyncClient, url: str) -> dict[str, Any]:
        last_error: Exception | None = None
        for attempt in range(1, self.max_attempts + 1):
            try:
                response = await client.get(
                    url,
                    timeout=self.timeout_seconds,
                    headers={"Accept": "application/geo+json, application/json"},
                )
                if response.status_code == 429 or response.status_code >= 500:
                    raise USGSFetchError(f"USGS feed returned HTTP {response.status_code}")
                response.raise_for_status()
                payload = response.json()
                if not isinstance(payload, dict):
                    raise USGSFeedError("USGS feed root must be a JSON object")
                return payload
            except (httpx.TransportError, USGSFetchError) as exc:
                last_error = exc
                if attempt == self.max_attempts:
                    break
                await asyncio.sleep(min(self.backoff_seconds * 2 ** (attempt - 1), 5))
            except (httpx.HTTPStatusError, json.JSONDecodeError, USGSFeedError) as exc:
                raise USGSFetchError(str(exc)) from exc
        raise USGSFetchError(
            f"USGS feed fetch failed after {self.max_attempts} attempts"
        ) from last_error

    def normalize(
        self, payload: dict[str, Any], *, retrieved_at: datetime | None = None
    ) -> NormalizedBatch:
        retrieved = retrieved_at or datetime.now(UTC)
        if retrieved.tzinfo is None or retrieved.utcoffset() is None:
            raise USGSFeedError("retrieved_at must be timezone-aware")
        if payload.get("type") != "FeatureCollection":
            raise USGSFeedError("USGS feed must be a GeoJSON FeatureCollection")
        features = payload.get("features")
        metadata = payload.get("metadata")
        if not isinstance(features, list):
            raise USGSFeedError("USGS feed features must be an array")
        if not isinstance(metadata, dict):
            raise USGSFeedError("USGS feed metadata must be an object")

        source_revision = self._source_revision(metadata)
        events: list[GeospatialEvent] = []
        quarantined: list[QuarantinedRecord] = []
        for raw_feature in features:
            feature = raw_feature if isinstance(raw_feature, dict) else {"raw": raw_feature}
            try:
                events.append(self._normalize_feature(feature, retrieved))
            except (KeyError, TypeError, ValueError, ValidationError) as exc:
                quarantined.append(self._quarantine(feature, retrieved, str(exc)))
        return NormalizedBatch(
            source_revision=source_revision,
            retrieved_at=retrieved,
            events=events,
            quarantined=quarantined,
        )

    def _normalize_feature(
        self, feature: dict[str, Any], retrieved_at: datetime
    ) -> GeospatialEvent:
        if feature.get("type") != "Feature":
            raise ValueError("feature type must be Feature")
        external_id = self._required_text(feature, "id")
        properties = feature.get("properties")
        geometry = feature.get("geometry")
        if not isinstance(properties, dict):
            raise ValueError("feature properties must be an object")
        if not isinstance(geometry, dict) or geometry.get("type") != "Point":
            raise ValueError("feature geometry must be a Point")
        coordinates = geometry.get("coordinates")
        if not isinstance(coordinates, list) or len(coordinates) < 3:
            raise ValueError("Point coordinates require longitude, latitude, and depth")
        if any(
            isinstance(value, bool) or not isinstance(value, int | float)
            for value in coordinates[:3]
        ):
            raise ValueError("Point coordinates must be numeric")

        place = self._required_text(properties, "place")
        magnitude = properties.get("mag")
        if magnitude is not None and (
            isinstance(magnitude, bool) or not isinstance(magnitude, int | float)
        ):
            raise ValueError("magnitude must be numeric or null")
        title = properties.get("title")
        if not isinstance(title, str) or not title.strip():
            magnitude_label = "unknown magnitude" if magnitude is None else f"M {magnitude:g}"
            title = f"{magnitude_label} - {place}"

        event_type = self._required_text(properties, "type")
        if event_type.lower() != "earthquake":
            raise ValueError(f"unsupported USGS event type: {event_type}")
        return GeospatialEvent(
            id=f"{USGS_SOURCE_ID}:{external_id}",
            source_id=USGS_SOURCE_ID,
            external_id=external_id,
            event_type="earthquake",
            title=title.strip(),
            place=place,
            observed_at=self._timestamp(properties.get("time"), "time"),
            source_updated_at=self._timestamp(properties.get("updated"), "updated"),
            retrieved_at=retrieved_at,
            longitude=coordinates[0],
            latitude=coordinates[1],
            depth_km=coordinates[2],
            magnitude=magnitude,
            event_url=self._required_text(properties, "url"),
            status=self._required_text(properties, "status"),
            provenance=USGS_PROVENANCE,
            source_payload=feature,
        )

    @staticmethod
    def _validate_feed_url(url: str) -> None:
        parsed = urlparse(url)
        if (
            parsed.scheme != "https"
            or parsed.hostname != "earthquake.usgs.gov"
            or parsed.port not in (None, 443)
            or not parsed.path.startswith("/earthquakes/feed/v1.0/summary/")
            or not parsed.path.endswith(".geojson")
            or parsed.username is not None
            or parsed.password is not None
        ):
            raise USGSFetchError("feed URL must be an approved USGS GeoJSON summary endpoint")

    @staticmethod
    def _required_text(container: dict[str, Any], key: str) -> str:
        value = container.get(key)
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"{key} must be a non-empty string")
        return value.strip()

    @staticmethod
    def _timestamp(value: Any, field: str) -> datetime:
        if isinstance(value, bool) or not isinstance(value, int | float):
            raise ValueError(f"{field} must be epoch milliseconds")
        try:
            return datetime.fromtimestamp(value / 1000, UTC)
        except (OverflowError, OSError, ValueError) as exc:
            raise ValueError(f"{field} is outside the supported timestamp range") from exc

    @staticmethod
    def _source_revision(metadata: dict[str, Any]) -> str | None:
        generated = metadata.get("generated")
        if generated is None:
            return None
        if isinstance(generated, bool) or not isinstance(generated, int | float):
            raise USGSFeedError("metadata.generated must be epoch milliseconds")
        return str(int(generated))

    @staticmethod
    def _quarantine(
        feature: dict[str, Any], quarantined_at: datetime, reason: str
    ) -> QuarantinedRecord:
        external_id = feature.get("id")
        canonical = json.dumps(feature, sort_keys=True, separators=(",", ":"))
        return QuarantinedRecord(
            source_id=USGS_SOURCE_ID,
            external_id=external_id if isinstance(external_id, str) and external_id else None,
            record_hash=hashlib.sha256(canonical.encode()).hexdigest(),
            reason=reason,
            payload=feature,
            quarantined_at=quarantined_at,
        )
