import { lazy, Suspense, useEffect, useState } from 'react';
import { ObservationMap2D } from '../ObservationMap2D';
import {
  categories,
  dataLabel,
  fetchConflictSnapshot,
  type Category,
  type ConflictSnapshot,
  type Observation,
} from '../api';
import { CountryProfilePanel } from '../components/CountryProfilePanel';
import { Panel } from '../components/Panel';
import { SourceBadge } from '../components/SourceBadge';

const Globe = lazy(() => import('../Globe'));

export function Atlas({ observations }: { observations: Observation[] }) {
  const [filter, setFilter] = useState<Category | 'All'>('All');
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedCountry, setSelectedCountry] = useState<{ id: string; name: string } | null>(null);
  const [renderer, setRenderer] = useState<'2D' | '3D'>('3D');
  const [conflictsEnabled, setConflictsEnabled] = useState(false);
  const [conflictSnapshot, setConflictSnapshot] = useState<ConflictSnapshot | null>(null);
  const [selectedConflict, setSelectedConflict] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const rows = observations.filter(row => filter === 'All' || row.category === filter);
  const item = rows.find(row => row.id === selected);
  const label = dataLabel(observations);
  const conflictEvents = conflictsEnabled ? conflictSnapshot?.events ?? [] : [];

  useEffect(() => {
    if (!conflictsEnabled) return;
    let active = true;
    let request: AbortController | null = null;
    const refresh = () => {
      request?.abort();
      request = new AbortController();
      fetchConflictSnapshot(request.signal)
        .then(snapshot => {
          if (!active) return;
          setConflictSnapshot(snapshot);
          setSelectedConflict(current => snapshot.events.some(event => event.id === current)
            ? current
            : null);
          setConflictError(null);
        })
        .catch((cause: unknown) => {
          if (!active || request?.signal.aborted) return;
          setConflictError(cause instanceof Error
            ? cause.message
            : 'Conflict data unavailable');
        });
    };
    refresh();
    const timer = window.setInterval(refresh, 5 * 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
      request?.abort();
    };
  }, [conflictsEnabled]);

  const selectObservation = (id: string) => {
    setSelected(id);
    setSelectedConflict(null);
  };
  const selectConflict = (id: string) => {
    setSelectedConflict(id);
    setSelected(null);
  };
  const selectedConflictEvent = conflictEvents.find(event => event.id === selectedConflict);

  return <div className="atlas-page">
    <section className="atlas-map">
      {renderer === '3D'
        ? <Suspense fallback={<div className="map-renderer-loading" role="status">Loading 3D globe</div>}>
          <Globe
            observations={rows}
            selected={selected}
            onSelect={selectObservation}
            selectedCountry={selectedCountry?.id ?? null}
            onCountrySelect={(id, name) => setSelectedCountry({ id, name })}
            conflictEvents={conflictEvents}
            selectedConflict={selectedConflict}
            onConflictSelect={selectConflict}
          />
        </Suspense>
        : <ObservationMap2D
          observations={rows}
          selected={selected}
          onSelect={selectObservation}
          selectedCountry={selectedCountry?.id ?? null}
          onCountrySelect={(id, name) => setSelectedCountry({ id, name })}
          conflictEvents={conflictEvents}
          selectedConflict={selectedConflict}
          onConflictSelect={selectConflict}
        />}
      <div className="atlas-map__title"><span className="eyebrow">Spatial view</span><h1>Global intelligence map</h1></div>
      <div className="atlas-map__controls" role="group" aria-label="Map renderer">
        {(['2D', '3D'] as const).map(mode => (
          <button
            key={mode}
            type="button"
            aria-pressed={renderer === mode}
            className={renderer === mode ? 'is-active' : ''}
            onClick={() => setRenderer(mode)}
          >
            {mode}
          </button>
        ))}
      </div>
      <p className="atlas-map__caption">
        {renderer === '3D' ? 'WGS 84 / EPSG:4326 · Globe' : 'MapLibre · Natural Earth 1:110m'}
      </p>
    </section>
    <aside className="atlas-sidebar">
      <Panel title="Observation feed" action={<SourceBadge source={label} />}>
        <label className="field-label" htmlFor="layer">Layer</label>
        <select id="layer" value={filter} onChange={event => { setFilter(event.target.value as Category | 'All'); setSelected(null); }}>
          <option value="All">All layers</option>
          {categories.map(category => <option key={category}>{category}</option>)}
        </select>
        <p className="table-count">{rows.length} available records</p>
        <div className="observation-list">{rows.map(row => <button key={row.id} className={row.id === selected ? 'is-selected' : ''} onClick={() => selectObservation(row.id)}>
          <span className={`observation-symbol observation-symbol--${row.category.toLowerCase()}`} aria-hidden="true">{row.category === 'Ocean' ? '≈' : row.category === 'Weather' ? '☁' : row.category === 'Cryosphere' ? '❄' : '⌁'}</span>
          <span><strong>{row.title}</strong><small>{row.category} · {row.observed_at.slice(11, 16)} UTC</small></span>
        </button>)}</div>
      </Panel>
      <Panel title="Strategic overlays">
        <label className="atlas-overlay-toggle">
          <input
            type="checkbox"
            checked={conflictsEnabled}
            onChange={event => {
              const enabled = event.target.checked;
              setConflictsEnabled(enabled);
              if (!enabled) setSelectedConflict(null);
            }}
          />
          <span>UCDP conflict events</span>
        </label>
        {!conflictsEnabled && <p className="table-count">Off · source records load only when enabled.</p>}
        {conflictsEnabled && conflictError && <p className="atlas-overlay-error" role="alert">
          {conflictError}. No synthetic events are shown.
        </p>}
        {conflictsEnabled && !conflictSnapshot && !conflictError &&
          <p className="table-count" role="status">Loading source-coded events…</p>}
        {conflictsEnabled && conflictSnapshot && <>
          <p className="table-count">
            Showing {conflictEvents.length} of {conflictSnapshot.total_count.toLocaleString()} records
            · first page, newest event dates. Candidate records are preliminary, not verified facts;
            coordinates may be imprecise.
          </p>
          <div className="atlas-overlay-attribution">
            {conflictSnapshot.sources.map(({ source, dataset_version }) => (
              <p key={source.id}>
                <a href={source.retrieval_reference} target="_blank" rel="noreferrer">
                  {source.name} {dataset_version ?? ''}
                </a>
                {' · '}{source.attribution}
              </p>
            ))}
          </div>
        </>}
      </Panel>
      {item && <Panel className="observation-detail" title={item.id} action={<button className="icon-button" onClick={() => setSelected(null)} aria-label="Close observation">×</button>}>
        <h2>{item.title}</h2><p>{item.detail}</p>
        <dl><div><dt>Position</dt><dd>{item.latitude}°, {item.longitude}°</dd></div><div><dt>Observed</dt><dd>{new Date(item.observed_at).toUTCString()}</dd></div><div><dt>Source</dt><dd>{item.source}</dd></div></dl>
      </Panel>}
      {selectedConflictEvent && <Panel title="Selected UCDP record">
        <h2>{selectedConflictEvent.country}{selectedConflictEvent.region
          ? ` · ${selectedConflictEvent.region}`
          : ''}</h2>
        <p>{selectedConflictEvent.event_date_start === selectedConflictEvent.event_date_end
          ? selectedConflictEvent.event_date_start
          : `${selectedConflictEvent.event_date_start} – ${selectedConflictEvent.event_date_end}`}
          . Location estimates and coordinates may be imprecise.</p>
        <dl>
          <div><dt>Source record</dt><dd>{selectedConflictEvent.source_id} · {selectedConflictEvent.external_id}</dd></div>
          <div><dt>Coded deaths estimate</dt><dd>{selectedConflictEvent.deaths_estimate_best === null
            ? 'Not available'
            : `${selectedConflictEvent.deaths_estimate_best.toLocaleString()} best estimate`}</dd></div>
        </dl>
      </Panel>}
      {selectedCountry && <CountryProfilePanel
        name={selectedCountry.name}
        onClose={() => setSelectedCountry(null)}
      />}
    </aside>
  </div>;
}
