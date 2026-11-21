import hashlib
import json
import logging
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import urlsplit, urlunsplit

import httpx
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, HttpUrl, ValidationError

from .gdelt_registry import (
    GDELT_ENDPOINT,
    GDELT_MAX_RESULTS,
    GDELT_MIN_POLL_INTERVAL_SECONDS,
    GDELT_QUERY_PARAMETERS,
    GDELT_RUN_REFERENCE,
    GDELT_SOURCE,
)
from .models import IngestionResult
from .repository import IngestionRepository

log = logging.getLogger("sibyl.ingestion.gdelt")


class GDELTFetchError(RuntimeError):
    pass


class GDELTTooManyRequests(GDELTFetchError):
    def __init__(self, retry_after_seconds: int):
        self.retry_after_seconds = retry_after_seconds
        super().__init__(
            f"GDELT DOC 2.0 returned HTTP 429; defer polling for {retry_after_seconds} seconds"
        )


class GDELTArticleMetadata(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: str
    title: str = Field(min_length=1, max_length=1000)
    publisher_url: HttpUrl
    publisher_domain: str = Field(min_length=1, max_length=253)
    source_seen_at: AwareDatetime | None
    language: str | None = Field(default=None, max_length=40)
    source_country: str | None = Field(default=None, max_length=80)


class GDELTBatch(BaseModel):
    model_config = ConfigDict(frozen=True)

    retrieved_at: AwareDatetime
    articles: list[GDELTArticleMetadata]
    rejected_count: int = Field(ge=0)


class GDELTDocAdapter:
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

    async def fetch(self) -> dict[str, Any]:
        self._validate_endpoint()
        params = GDELT_QUERY_PARAMETERS.copy()
        if self.client is not None:
            return await self._fetch_with_client(self.client, params)
        async with httpx.AsyncClient(follow_redirects=False) as client:
            return await self._fetch_with_client(client, params)

    async def _fetch_with_client(
        self, client: httpx.AsyncClient, params: dict[str, str]
    ) -> dict[str, Any]:
        try:
            response = await client.get(
                GDELT_ENDPOINT,
                params=params,
                timeout=self.timeout_seconds,
                headers={"Accept": "application/json"},
                follow_redirects=False,
            )
        except httpx.TimeoutException as exc:
            raise GDELTFetchError("GDELT DOC 2.0 request timed out") from exc
        except httpx.TransportError as exc:
            raise GDELTFetchError("GDELT DOC 2.0 transport failure") from exc

        if response.status_code == 429:
            raise GDELTTooManyRequests(self._retry_after_seconds(response))
        if not response.is_success:
            raise GDELTFetchError(f"GDELT DOC 2.0 returned HTTP {response.status_code}")
        try:
            payload = response.json()
        except (json.JSONDecodeError, ValueError) as exc:
            raise GDELTFetchError("GDELT DOC 2.0 returned invalid JSON") from exc
        if not isinstance(payload, dict):
            raise GDELTFetchError("GDELT DOC 2.0 JSON root must be an object")
        return payload

    def normalize(
        self, payload: dict[str, Any], *, retrieved_at: datetime | None = None
    ) -> GDELTBatch:
        retrieved = retrieved_at or datetime.now(UTC)
        if retrieved.tzinfo is None or retrieved.utcoffset() is None:
            raise ValueError("retrieved_at must be timezone-aware")
        raw_articles = payload.get("articles")
        if not isinstance(raw_articles, list):
            raise ValueError("GDELT DOC 2.0 response articles must be an array")

        normalized: list[GDELTArticleMetadata] = []
        seen_urls: set[str] = set()
        rejected = 0
        for raw in raw_articles[:GDELT_MAX_RESULTS]:
            try:
                article = self._normalize_article(raw)
            except (TypeError, ValueError, ValidationError):
                rejected += 1
                continue
            canonical_url = str(article.publisher_url)
            if canonical_url in seen_urls:
                continue
            seen_urls.add(canonical_url)
            normalized.append(article)
        rejected += max(0, len(raw_articles) - GDELT_MAX_RESULTS)
        return GDELTBatch(
            retrieved_at=retrieved,
            articles=normalized,
            rejected_count=rejected,
        )

    @staticmethod
    def _normalize_article(raw: Any) -> GDELTArticleMetadata:
        if not isinstance(raw, dict):
            raise ValueError("article metadata must be an object")
        title = raw.get("title")
        if not isinstance(title, str) or not title.strip():
            raise ValueError("article title is required")
        publisher_url = GDELTDocAdapter._canonical_https_url(raw.get("url"))
        domain = urlsplit(publisher_url).hostname
        if not domain:
            raise ValueError("publisher URL must have a hostname")
        source_seen_at = GDELTDocAdapter._source_seen_at(raw.get("seendate"))
        language = GDELTDocAdapter._optional_text(raw.get("language"))
        source_country = GDELTDocAdapter._optional_text(raw.get("sourcecountry"))
        external_id = hashlib.sha256(publisher_url.encode()).hexdigest()
        return GDELTArticleMetadata(
            id=f"gdelt-doc:{external_id}",
            title=title.strip(),
            publisher_url=publisher_url,
            publisher_domain=domain,
            source_seen_at=source_seen_at,
            language=language,
            source_country=source_country,
        )

    @staticmethod
    def _canonical_https_url(value: Any) -> str:
        if not isinstance(value, str):
            raise ValueError("publisher URL must be a string")
        parsed = urlsplit(value.strip())
        if (
            parsed.scheme.lower() != "https"
            or not parsed.hostname
            or parsed.username is not None
            or parsed.password is not None
            or parsed.port not in (None, 443)
        ):
            raise ValueError("publisher URL must be a canonical HTTPS URL")
        return urlunsplit(("https", parsed.hostname.lower(), parsed.path or "/", parsed.query, ""))

    @staticmethod
    def _source_seen_at(value: Any) -> datetime | None:
        if value is None or value == "":
            return None
        if not isinstance(value, str):
            raise ValueError("seendate must be a timestamp string")
        try:
            parsed = datetime.strptime(value, "%Y%m%dT%H%M%SZ")
        except ValueError:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=UTC)
        return parsed.astimezone(UTC)

    @staticmethod
    def _optional_text(value: Any) -> str | None:
        if value is None or value == "":
            return None
        if not isinstance(value, str):
            raise ValueError("optional article metadata must be text")
        return value.strip() or None

    @staticmethod
    def _retry_after_seconds(response: httpx.Response) -> int:
        retry_after = response.headers.get("Retry-After")
        if retry_after:
            try:
                return max(0, int(retry_after))
            except ValueError:
                try:
                    retry_at = parsedate_to_datetime(retry_after)
                    if retry_at.tzinfo is None:
                        retry_at = retry_at.replace(tzinfo=UTC)
                    return max(0, int((retry_at - datetime.now(UTC)).total_seconds()))
                except (TypeError, ValueError, OverflowError):
                    pass
        return GDELT_MIN_POLL_INTERVAL_SECONDS

    @staticmethod
    def _validate_endpoint() -> None:
        endpoint = urlsplit(GDELT_ENDPOINT)
        if (
            endpoint.scheme != "https"
            or endpoint.hostname != "api.gdeltproject.org"
            or endpoint.port not in (None, 443)
        ):
            raise GDELTFetchError("GDELT endpoint must use the approved HTTPS host")


class GDELTIngestionService:
    def __init__(
        self,
        repository: IngestionRepository,
        adapter: GDELTDocAdapter | None = None,
    ):
        self.repository = repository
        self.adapter = adapter or GDELTDocAdapter()

    async def ingest(self) -> IngestionResult:
        if GDELT_SOURCE.validation_status != "approved":
            raise RuntimeError("GDELT source registry entry is not approved")
        run_id = await self.repository.start_run(
            GDELT_SOURCE,
            GDELT_RUN_REFERENCE,
            minimum_interval_seconds=GDELT_MIN_POLL_INTERVAL_SECONDS,
        )
        try:
            payload = await self.adapter.fetch()
            batch = self.adapter.normalize(payload)
            await self.repository.persist_gdelt_batch(run_id, batch)
        except Exception as exc:
            cooldown_error: Exception | None = None
            if isinstance(exc, GDELTTooManyRequests):
                try:
                    await self.repository.defer_poll(
                        GDELT_SOURCE.id,
                        max(GDELT_MIN_POLL_INTERVAL_SECONDS, exc.retry_after_seconds),
                    )
                except Exception as persist_error:
                    log.exception("failed to persist GDELT Retry-After cooldown")
                    cooldown_error = persist_error
            try:
                await self.repository.mark_failed(run_id, str(exc))
            except Exception:
                log.exception("failed to record GDELT ingestion failure")
            if cooldown_error is not None:
                raise GDELTFetchError(
                    "GDELT returned HTTP 429, but its Retry-After cooldown could not be persisted"
                ) from cooldown_error
            raise
        return IngestionResult(
            run_id=str(run_id),
            source_id=GDELT_SOURCE.id,
            status="succeeded",
            retrieved_at=batch.retrieved_at,
            accepted_count=len(batch.articles),
            quarantined_count=batch.rejected_count,
        )
