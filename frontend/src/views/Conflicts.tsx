import { useEffect, useMemo, useState } from 'react';
import { fetchConflictSnapshot, type ConflictEvent, type ConflictSnapshot } from '../api';
import { ConflictMap } from '../components/ConflictMap';
import { EmptyState } from '../components/EmptyState';
import { LoadingState } from '../components/LoadingState';
import { Panel } from '../components/Panel';
import { StatusIndicator } from '../components/StatusIndicator';

const GED_CODEBOOK = 'https://ucdp.uu.se/downloads/ged/ged261.pdf';
const CANDIDATE_CODEBOOK =
  'https://ucdp.uu.se/downloads/candidateged/ucdp-candidate-codebook1.5.pdf';

function runState(snapshot: ConflictSnapshot) {
  const runs = snapshot.sources.flatMap(source => source.latest_run ? [source.latest_run] : []);
  if (!runs.length) return 'planned';
  if (runs.some(run => run.status === 'failed')) return 'error';
  if (runs.some(run => run.status === 'running')) return 'connecting';
  return 'connected';
}

function runLabel(run: ConflictSnapshot['sources'][number]['latest_run']) {
  if (!run) return 'No retrieval recorded';
  if (!run.retrieved_at) return `Latest attempt: ${run.status}`;
  return `Retrieved ${new Date(run.retrieved_at).toLocaleString()} · ${run.status}`;
}

function eventDate(event: ConflictEvent) {
  return event.event_date_start === event.event_date_end
    ? event.event_date_start
    : `${event.event_date_start} – ${event.event_date_end}`;
}

function estimatedDeaths(event: ConflictEvent) {
  if (event.deaths_estimate_best === null &&
      event.deaths_estimate_low === null &&
      event.deaths_estimate_high === null) return 'No estimate available';
  const range = event.deaths_estimate_low === null && event.deaths_estimate_high === null
    ? 'range not available'
    : `${event.deaths_estimate_low ?? '?'}–${event.deaths_estimate_high ?? '?'}`;
  const best = event.deaths_estimate_best === null
    ? 'best estimate not available'
    : `best estimate ${event.deaths_estimate_best.toLocaleString()}`;
  return `${range}; ${best}`;
}

export function Conflicts() {
  const [yearInput, setYearInput] = useState('');
  const [countryInput, setCountryInput] = useState('');
  const [regionInput, setRegionInput] = useState('');
  const [filters, setFilters] = useState<{ year?: number; country?: string; region?: string }>({});
  const [offset, setOffset] = useState(0);
  const [snapshot, setSnapshot] = useState<ConflictSnapshot | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const sourceById = useMemo(
    () => new Map(snapshot?.sources.map(item => [item.source.id, item]) ?? []),
    [snapshot],
  );
  const selectedEvent = snapshot?.events.find(event => event.id === selectedId) ?? null;

  useEffect(() => {
    let active = true;
    let request: AbortController | null = null;
    const refresh = () => {
      request?.abort();
      request = new AbortController();
      fetchConflictSnapshot(request.signal, filters, offset)
        .then(data => {
          if (!active) return;
          setSnapshot(data);
          setSelectedId(current => data.events.some(event => event.id === current)
            ? current
            : data.events[0]?.id ?? null);
          setError(null);
          setLoading(false);
        })
        .catch((cause: unknown) => {
          if (!active || request?.signal.aborted) return;
          setError(cause instanceof Error ? cause.message : 'Conflict data unavailable');
          setLoading(false);
        });
    };
    refresh();
    const timer = window.setInterval(refresh, 5 * 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
      request?.abort();
    };
  }, [filters, offset]);

  return <div className="page-content conflicts">
    <div className="page-heading">
      <div>
        <span className="eyebrow">Source-coded event data</span>
        <h1>Conflicts</h1>
        <p>Explore UCDP georeferenced historical events and the separate monthly candidate release. Candidate records are preliminary, not verified facts.</p>
      </div>
    </div>

    <form className="conflicts__filters" onSubmit={event => {
      event.preventDefault();
      const year = yearInput.trim() ? Number(yearInput) : undefined;
      setLoading(true);
      setOffset(0);
      setFilters({
        ...(year === undefined ? {} : { year }),
        ...(countryInput.trim() ? { country: countryInput.trim() } : {}),
        ...(regionInput.trim() ? { region: regionInput.trim() } : {}),
      });
    }}>
      <label>
        <span>Year</span>
        <input type="number" min="1989" max="2200" value={yearInput}
          onChange={event => setYearInput(event.target.value)} placeholder="All years" />
      </label>
      <label>
        <span>Country</span>
        <input type="search" maxLength={120} value={countryInput}
          onChange={event => setCountryInput(event.target.value)} placeholder="Filter by country" />
      </label>
      <label>
        <span>Region</span>
        <input type="search" maxLength={120} value={regionInput}
          onChange={event => setRegionInput(event.target.value)} placeholder="Filter by region" />
      </label>
      <button type="submit">Apply filters</button>
    </form>

    {loading && !snapshot
      ? <LoadingState label="Loading UCDP conflict datasets" />
      : error && !snapshot
        ? <Panel title="Conflict datasets unavailable">
          <p role="alert">{error}. No synthetic or sample events are shown.</p>
        </Panel>
        : snapshot && <>
          {error && <Panel title="Refresh failed">
            <p role="alert">Showing the last stored dataset. Latest refresh failed: {error}</p>
          </Panel>}
          <Panel title="Source releases" action={
            <StatusIndicator label="UCDP ingestion" state={runState(snapshot)} />
          }>
            <div className="conflicts__sources">
              {snapshot.sources.map(status => (
                <section key={status.source.id} className="conflicts__source">
                  <div className="conflicts__source-heading">
                    <h2>{status.source.name}</h2>
                    <StatusIndicator
                      label={status.latest_run?.status ?? 'No retrieval'}
                      state={!status.latest_run ? 'planned'
                        : status.latest_run.status === 'succeeded' ? 'connected'
                          : status.latest_run.status === 'running' ? 'connecting' : 'error'}
                    />
                  </div>
                  <p>{status.source.temporal_coverage}</p>
                  <p>{status.source.attribution}</p>
                  <div className="conflicts__meta">
                    <span>Version {status.dataset_version ?? 'not available'}</span>
                    <span>{status.last_successful_retrieved_at
                      ? `Last successful retrieval ${new Date(status.last_successful_retrieved_at).toLocaleString()}`
                      : 'No successful retrieval recorded'}</span>
                    <span>{runLabel(status.latest_run)}</span>
                    <a href={status.source.retrieval_reference} target="_blank" rel="noreferrer">
                      Official dataset
                    </a>
                    <a href={status.source.id === 'ucdp-ged' ? GED_CODEBOOK : CANDIDATE_CODEBOOK}
                      target="_blank" rel="noreferrer">Codebook</a>
                  </div>
                  {status.latest_run?.error && <p className="conflicts__error" role="alert">
                    Latest retrieval error: {status.latest_run.error}
                  </p>}
                </section>
              ))}
            </div>
          </Panel>

          <div className="conflicts__grid">
            <Panel title="Mapped events">
              <p className="conflicts__count">
                Showing {snapshot.total_count === 0 ? 0 : snapshot.offset + 1}–{Math.min(
                  snapshot.offset + snapshot.events.length,
                  snapshot.total_count,
                )} of {snapshot.total_count.toLocaleString()} matching records.
                Map points are included only when UCDP supplied coordinates.
              </p>
              <div className="conflicts__pagination">
                <button type="button" disabled={snapshot.offset === 0 || loading}
                  onClick={() => { setLoading(true); setOffset(value => Math.max(0, value - 100)); }}>
                  Previous
                </button>
                <button type="button"
                  disabled={snapshot.offset + snapshot.events.length >= snapshot.total_count || loading}
                  onClick={() => { setLoading(true); setOffset(value => value + 100); }}>
                  Next
                </button>
              </div>
              <ConflictMap events={snapshot.events} selected={selectedId} onSelect={setSelectedId} />
            </Panel>
            <Panel title="Event records">
              {snapshot.events.length === 0
                ? <EmptyState title="No matching UCDP events"
                  detail="No records match these filters in the stored releases. This is not a claim that no events occurred." />
                : <div className="conflicts__events">
                  {snapshot.events.map(event => {
                    const source = sourceById.get(event.source_id)?.source;
                    return <button key={event.id} type="button"
                      className={selectedId === event.id ? 'is-selected' : ''}
                      aria-pressed={selectedId === event.id}
                      onClick={() => setSelectedId(event.id)}>
                      <strong>{event.country}{event.region ? ` · ${event.region}` : ''}</strong>
                      <span>{eventDate(event)} · {event.place ?? 'Place not specified'}</span>
                      <small>{source?.provenance ?? event.source_id} · type code {event.type_of_violence} · {event.code_status ?? 'code status unavailable'}</small>
                    </button>;
                  })}
                </div>}
            </Panel>
          </div>

          {selectedEvent && <Panel title="Selected source record">
            <dl className="conflicts__detail">
              <div><dt>Country / region</dt><dd>{selectedEvent.country}{selectedEvent.region ? ` · ${selectedEvent.region}` : ''}</dd></div>
              <div><dt>Date range</dt><dd>{eventDate(selectedEvent)} · UCDP precision code {selectedEvent.date_precision ?? 'not recorded'}</dd></div>
              <div><dt>Location</dt><dd>{selectedEvent.place ?? 'Not specified'} · precision code {selectedEvent.location_precision ?? 'not recorded'}</dd></div>
              <div><dt>Conflict label</dt><dd>{selectedEvent.conflict_name ?? 'Not provided by source'}</dd></div>
              <div><dt>UCDP-coded death estimate</dt><dd>{estimatedDeaths(selectedEvent)}. Estimates are uncertain and are not severity scores.</dd></div>
              <div><dt>Dataset / source record</dt><dd>{sourceById.get(selectedEvent.source_id)?.source.provenance} · {selectedEvent.dataset_version} · {selectedEvent.external_id}</dd></div>
              <div><dt>Retrieved</dt><dd>{new Date(selectedEvent.retrieved_at).toLocaleString()}</dd></div>
            </dl>
          </Panel>}

          <ul className="conflicts__limitations">
            {snapshot.limitations.map(limitation => <li key={limitation}>{limitation}</li>)}
          </ul>
        </>}
  </div>;
}
