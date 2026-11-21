export const categories = ['Ocean','Weather','Cryosphere','Seismic'] as const;
export type Category = typeof categories[number];
export const USGS_SOURCE = 'U.S. Geological Survey Earthquake Hazards Program';

export interface Observation {
  id:string; title:string; category:Category; detail:string; latitude:number; longitude:number;
  observed_at:string; source:string;
}
export interface Snapshot { type:'snapshot'; generated_at:string; observations:Observation[] }
export interface IngestionRunSummary {
  status:'running'|'succeeded'|'failed';
  started_at:string;
  completed_at:string|null;
  retrieved_at:string|null;
  accepted_count:number;
  quarantined_count:number;
  error?:string|null;
}
export interface SourceEntry {
  id:string;
  name:string;
  provider:string;
  kind:'synthetic_fixture'|'public_dataset';
  provenance:string;
  synthetic_only:boolean;
  spatial_reference:'EPSG:4326';
  license_or_access:string;
  attribution:string;
  retrieval_reference:string;
  refresh_policy:string|null;
  spatial_coverage:string;
  temporal_coverage:string;
  access_method:string;
  validation_status:'approved'|'rejected'|'pending_review';
  review_notes:string;
  adapter_version:string|null;
}
export interface SourceCatalogEntry {
  source:SourceEntry;
  latest_run:IngestionRunSummary|null;
}
export interface PublicNewsArticle {
  id:string;
  title:string;
  publisher_url:string;
  publisher_domain:string;
  source_seen_at:string|null;
  language:string|null;
  source_country:string|null;
  retrieved_at:string;
  provenance:string;
}
export interface NewsSnapshot {
  type:'news_snapshot';
  generated_at:string;
  query:string|null;
  source:SourceEntry;
  latest_run:IngestionRunSummary|null;
  articles:PublicNewsArticle[];
  limitations:string[];
}
export interface ConflictEvent {
  id:string;
  source_id:string;
  external_id:string;
  relation_id:string;
  dataset_version:string;
  event_date_start:string;
  event_date_end:string;
  country:string;
  region:string|null;
  place:string|null;
  conflict_name:string|null;
  type_of_violence:number;
  code_status:string|null;
  date_precision:number|null;
  location_precision:number|null;
  event_clarity:number|null;
  latitude:number|null;
  longitude:number|null;
  deaths_estimate_best:number|null;
  deaths_estimate_low:number|null;
  deaths_estimate_high:number|null;
  retrieved_at:string;
}
export interface ConflictSourceStatus {
  source:SourceEntry;
  dataset_version:string|null;
  last_successful_retrieved_at:string|null;
  latest_run:IngestionRunSummary|null;
}
export interface ConflictSnapshot {
  type:'conflict_snapshot';
  generated_at:string;
  year:number|null;
  country:string|null;
  region:string|null;
  offset:number;
  total_count:number;
  sources:ConflictSourceStatus[];
  events:ConflictEvent[];
  limitations:string[];
}
export interface ConflictTrendPoint {
  year:number;
  record_count:number;
}
export interface ConflictTrendSeries {
  source:SourceEntry;
  dataset_version:string|null;
  last_successful_retrieved_at:string|null;
  latest_run:IngestionRunSummary|null;
  points:ConflictTrendPoint[];
}
export interface ConflictTrendSnapshot {
  type:'conflict_trend_snapshot';
  generated_at:string;
  from_year:number;
  to_year:number;
  series:ConflictTrendSeries[];
  limitations:string[];
}
export interface CountryIndicator {
  id:string;
  name:string;
  value:number;
  unit:string;
  year:number;
}
export interface CountryProfile {
  retrieved_at:string;
  natural_earth_name:string;
  country_code:string;
  country_name:string;
  capital_city:string|null;
  region:string|null;
  income_level:string|null;
  source:SourceEntry;
  indicators:CountryIndicator[];
  limitations:string[];
}

export function dataLabel(observations: Observation[]): string {
  const sources = new Set(observations.map(row => row.source));
  if (!sources.size) return 'No data';
  const real = sources.has(USGS_SOURCE);
  if (real) return 'USGS real data';
  return 'Public data';
}

const timestamp = (v:unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v));
function observation(v:unknown): v is Observation {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string,unknown>;
  return ['id','title','detail','source'].every(k=>typeof r[k]==='string') &&
    r.source !== 'SIBYL synthetic dataset' &&
    categories.includes(r.category as Category) && timestamp(r.observed_at) &&
    typeof r.latitude==='number' && Math.abs(r.latitude)<=90 &&
    typeof r.longitude==='number' && Math.abs(r.longitude)<=180;
}
export function parseSnapshot(input:unknown):Snapshot {
  const data = input as Partial<Snapshot> | null;
  if (data?.type !== 'snapshot' || !timestamp(data.generated_at) || !Array.isArray(data.observations) ||
      !data.observations.every(observation)) throw new Error('Invalid observation response');
  return data as Snapshot;
}
function isSourceEntry(value:unknown): value is SourceEntry {
  if (!value || typeof value !== 'object') return false;
  const source = value as Record<string,unknown>;
  return ['id','name','provider','provenance','license_or_access','attribution',
    'retrieval_reference','spatial_coverage','temporal_coverage','access_method',
    'review_notes'].every(key => typeof source[key] === 'string') &&
    (source.kind === 'synthetic_fixture' || source.kind === 'public_dataset') &&
    typeof source.synthetic_only === 'boolean' &&
    source.spatial_reference === 'EPSG:4326' &&
    (source.refresh_policy === null || typeof source.refresh_policy === 'string') &&
    ['approved','rejected','pending_review'].includes(String(source.validation_status)) &&
    (source.adapter_version === null || typeof source.adapter_version === 'string');
}
function isIngestionRunSummary(value:unknown): value is IngestionRunSummary {
  if (!value || typeof value !== 'object') return false;
  const run = value as Record<string,unknown>;
  return ['running','succeeded','failed'].includes(String(run.status)) &&
    timestamp(run.started_at) &&
    (run.completed_at === null || timestamp(run.completed_at)) &&
    (run.retrieved_at === null || timestamp(run.retrieved_at)) &&
    Number.isInteger(run.accepted_count) && Number(run.accepted_count) >= 0 &&
    Number.isInteger(run.quarantined_count) && Number(run.quarantined_count) >= 0 &&
    (run.error === undefined || run.error === null || typeof run.error === 'string');
}
export function parseSourceCatalog(input:unknown): SourceCatalogEntry[] {
  if (!Array.isArray(input) || !input.every(value => {
    if (!value || typeof value !== 'object') return false;
    const entry = value as Record<string,unknown>;
    return isSourceEntry(entry.source) &&
      (entry.latest_run === null || isIngestionRunSummary(entry.latest_run));
  })) throw new Error('Invalid source catalog response');
  return input as SourceCatalogEntry[];
}
function isNewsArticle(value:unknown): value is PublicNewsArticle {
  if (!value || typeof value !== 'object') return false;
  const article = value as Record<string,unknown>;
  const securePublisherUrl = typeof article.publisher_url === 'string' &&
    (() => {
      try {
        const url = new URL(article.publisher_url);
        return url.protocol === 'https:' && !url.username && !url.password;
      } catch {
        return false;
      }
    })();
  return ['id','title','publisher_domain','provenance'].every(
    key => typeof article[key] === 'string',
  ) && securePublisherUrl && timestamp(article.retrieved_at) &&
    (article.source_seen_at === null || timestamp(article.source_seen_at)) &&
    (article.language === null || typeof article.language === 'string') &&
    (article.source_country === null || typeof article.source_country === 'string');
}
export function parseNewsSnapshot(input:unknown): NewsSnapshot {
  if (!input || typeof input !== 'object') throw new Error('Invalid public news response');
  const snapshot = input as Record<string,unknown>;
  if (snapshot.type !== 'news_snapshot' || !timestamp(snapshot.generated_at) ||
      !(snapshot.query === null || typeof snapshot.query === 'string') ||
      !isSourceEntry(snapshot.source) ||
      !(snapshot.latest_run === null || isIngestionRunSummary(snapshot.latest_run)) ||
      !Array.isArray(snapshot.articles) || !snapshot.articles.every(isNewsArticle) ||
      !Array.isArray(snapshot.limitations) ||
      !snapshot.limitations.every(item => typeof item === 'string')) {
    throw new Error('Invalid public news response');
  }
  return snapshot as unknown as NewsSnapshot;
}
export function parseConflictSnapshot(input:unknown): ConflictSnapshot {
  if (!input || typeof input !== 'object') throw new Error('Invalid conflict response');
  const snapshot = input as Record<string,unknown>;
  const validDate = (value:unknown): value is string => typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`));
  const nullableText = (value:unknown) => value === null || typeof value === 'string';
  const nullableInteger = (value:unknown) => value === null ||
    Number.isInteger(value) && Number(value) >= 0;
  const validEvent = (value:unknown): value is ConflictEvent => {
    if (!value || typeof value !== 'object') return false;
    const event = value as Record<string,unknown>;
    const validCoordinatePair = event.latitude === null && event.longitude === null ||
      typeof event.latitude === 'number' && Number.isFinite(event.latitude) &&
      Math.abs(event.latitude) <= 90 && typeof event.longitude === 'number' &&
      Number.isFinite(event.longitude) && Math.abs(event.longitude) <= 180;
    return ['id','source_id','external_id','relation_id','dataset_version','country'].every(
      key => typeof event[key] === 'string',
    ) && validDate(event.event_date_start) && validDate(event.event_date_end) &&
      event.event_date_end >= event.event_date_start &&
      nullableText(event.region) && nullableText(event.place) &&
      nullableText(event.conflict_name) && Number.isInteger(event.type_of_violence) &&
      Number(event.type_of_violence) >= 1 && Number(event.type_of_violence) <= 3 &&
      nullableText(event.code_status) && nullableInteger(event.date_precision) &&
      nullableInteger(event.location_precision) && nullableInteger(event.event_clarity) &&
      validCoordinatePair && nullableInteger(event.deaths_estimate_best) &&
      nullableInteger(event.deaths_estimate_low) && nullableInteger(event.deaths_estimate_high) &&
      timestamp(event.retrieved_at);
  };
  const validSourceStatus = (value:unknown): value is ConflictSourceStatus => {
    if (!value || typeof value !== 'object') return false;
    const status = value as Record<string,unknown>;
    return isSourceEntry(status.source) &&
      (status.dataset_version === null || typeof status.dataset_version === 'string') &&
      (status.last_successful_retrieved_at === null ||
        timestamp(status.last_successful_retrieved_at)) &&
      (status.latest_run === null || isIngestionRunSummary(status.latest_run));
  };
  if (snapshot.type !== 'conflict_snapshot' || !timestamp(snapshot.generated_at) ||
      !(snapshot.year === null || Number.isInteger(snapshot.year)) ||
      !nullableText(snapshot.country) || !nullableText(snapshot.region) ||
      !Number.isInteger(snapshot.offset) || Number(Number(snapshot.offset)) < 0 ||
      !Number.isInteger(snapshot.total_count) || Number(Number(snapshot.total_count)) < 0 ||
      !Array.isArray(snapshot.sources) || !snapshot.sources.every(validSourceStatus) ||
      !Array.isArray(snapshot.events) || !snapshot.events.every(validEvent) ||
      !Array.isArray(snapshot.limitations) ||
      !snapshot.limitations.every(item => typeof item === 'string')) {
    throw new Error('Invalid conflict response');
  }
  return snapshot as unknown as ConflictSnapshot;
}
export function parseConflictTrendSnapshot(input:unknown): ConflictTrendSnapshot {
  if (!input || typeof input !== 'object') throw new Error('Invalid conflict trends response');
  const snapshot = input as Record<string,unknown>;
  const validSeries = (value:unknown): value is ConflictTrendSeries => {
    if (!value || typeof value !== 'object') return false;
    const series = value as Record<string,unknown>;
    const validPoint = (point:unknown): point is ConflictTrendPoint => {
      if (!point || typeof point !== 'object') return false;
      const item = point as Record<string,unknown>;
      return Number.isInteger(item.year) && Number(item.year) >= 1989 &&
        Number(item.year) <= 2200 && Number.isInteger(item.record_count) &&
        Number(item.record_count) >= 0;
    };
    return isSourceEntry(series.source) &&
      (series.dataset_version === null || typeof series.dataset_version === 'string') &&
      (series.last_successful_retrieved_at === null ||
        timestamp(series.last_successful_retrieved_at)) &&
      (series.latest_run === null || isIngestionRunSummary(series.latest_run)) &&
      Array.isArray(series.points) &&
      series.points.length === Number(snapshot.to_year) - Number(snapshot.from_year) + 1 &&
      series.points.every((point, index) =>
        validPoint(point) && Number(point.year) === Number(snapshot.from_year) + index);
  };
  if (snapshot.type !== 'conflict_trend_snapshot' || !timestamp(snapshot.generated_at) ||
      !Number.isInteger(snapshot.from_year) || Number(Number(snapshot.from_year)) < 1989 ||
      Number(Number(snapshot.from_year)) > 2200 ||
      !Number.isInteger(snapshot.to_year) || Number(Number(snapshot.to_year)) > 2200 ||
      Number(snapshot.to_year) < Number(snapshot.from_year) ||
      Number(snapshot.to_year) - Number(snapshot.from_year) > 99 ||
      !Array.isArray(snapshot.series) || !snapshot.series.every(validSeries) ||
      !Array.isArray(snapshot.limitations) ||
      !snapshot.limitations.every(item => typeof item === 'string')) {
    throw new Error('Invalid conflict trends response');
  }
  return snapshot as unknown as ConflictTrendSnapshot;
}
export function parseCountryProfile(input:unknown): CountryProfile {
  if (!input || typeof input !== 'object') throw new Error('Invalid country profile response');
  const profile = input as Record<string,unknown>;
  const validIndicator = (value:unknown): value is CountryIndicator => {
    if (!value || typeof value !== 'object') return false;
    const indicator = value as Record<string,unknown>;
    return typeof indicator.id === 'string' && typeof indicator.name === 'string' &&
      typeof indicator.value === 'number' && Number.isFinite(indicator.value) &&
      typeof indicator.unit === 'string' && Number.isInteger(indicator.year);
  };
  if (!timestamp(profile.retrieved_at) || typeof profile.natural_earth_name !== 'string' ||
      typeof profile.country_code !== 'string' || !/^[A-Z]{3}$/.test(profile.country_code) ||
      typeof profile.country_name !== 'string' ||
      !(profile.capital_city === null || typeof profile.capital_city === 'string') ||
      !(profile.region === null || typeof profile.region === 'string') ||
      !(profile.income_level === null || typeof profile.income_level === 'string') ||
      !isSourceEntry(profile.source) || !Array.isArray(profile.indicators) ||
      !profile.indicators.every(validIndicator) || !Array.isArray(profile.limitations) ||
      !profile.limitations.every(item => typeof item === 'string')) {
    throw new Error('Invalid country profile response');
  }
  return profile as unknown as CountryProfile;
}
export async function fetchSnapshot(signal:AbortSignal) {
  const res = await fetch('/api/observations',{signal});
  if (!res.ok) throw new Error('Observation service unavailable');
  return parseSnapshot(await res.json());
}
export async function fetchSourceCatalog(signal:AbortSignal) {
  const res = await fetch('/api/v1/sources',{signal});
  if (!res.ok) throw new Error('Source catalog unavailable');
  return parseSourceCatalog(await res.json());
}
export async function fetchNewsSnapshot(signal:AbortSignal, query:string) {
  const params = new URLSearchParams({ limit: '50' });
  if (query.trim()) params.set('q', query.trim());
  const res = await fetch(`/api/v1/news?${params}`,{signal});
  if (!res.ok) throw new Error('Public news service unavailable');
  return parseNewsSnapshot(await res.json());
}
export async function fetchConflictSnapshot(
  signal:AbortSignal,
  filters:{
    year?:number;
    country?:string;
    region?:string;
    source_id?:'ucdp-ged'|'ucdp-candidate-events';
  } = {},
  offset = 0,
  limit = 100,
) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (filters.year !== undefined) params.set('year', String(filters.year));
  if (filters.country?.trim()) params.set('country', filters.country.trim());
  if (filters.region?.trim()) params.set('region', filters.region.trim());
  if (filters.source_id) params.set('source_id', filters.source_id);
  const res = await fetch(`/api/v1/conflicts/events?${params}`,{signal});
  if (!res.ok) {
    let detail = 'Conflict dataset unavailable';
    try {
      const error = await res.json() as { detail?: unknown };
      if (typeof error.detail === 'string') detail = error.detail;
    } catch {
      // Keep the generic error when the server does not return JSON.
    }
    throw new Error(detail);
  }
  return parseConflictSnapshot(await res.json());
}
export async function fetchConflictTrendSnapshot(
  signal:AbortSignal,
  range:{ from_year:number; to_year:number },
) {
  const params = new URLSearchParams({
    from_year: String(range.from_year),
    to_year: String(range.to_year),
  });
  const res = await fetch(`/api/v1/conflicts/trends?${params}`,{signal});
  if (!res.ok) {
    let detail = 'Conflict trend data unavailable';
    try {
      const error = await res.json() as { detail?: unknown };
      if (typeof error.detail === 'string') detail = error.detail;
    } catch {
      // Keep the generic error when the server does not return JSON.
    }
    throw new Error(detail);
  }
  return parseConflictTrendSnapshot(await res.json());
}
export async function fetchCountryProfile(signal:AbortSignal, naturalEarthName:string) {
  const params = new URLSearchParams({ name: naturalEarthName });
  const res = await fetch(`/api/v1/countries/profile?${params}`,{signal});
  if (!res.ok) {
    let detail = 'Country profile unavailable';
    try {
      const error = await res.json() as { detail?: unknown };
      if (typeof error.detail === 'string') detail = error.detail;
    } catch {
      // Keep the generic error when the server does not return JSON.
    }
    throw new Error(detail);
  }
  return parseCountryProfile(await res.json());
}
