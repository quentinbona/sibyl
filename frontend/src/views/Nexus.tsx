import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import { fetchConflictSnapshot, type ConflictEvent, type ConflictSnapshot } from '../api';
import { EmptyState } from '../components/EmptyState';
import { LoadingState } from '../components/LoadingState';
import { Panel } from '../components/Panel';

type NodeKind = 'source' | 'country' | 'conflict' | 'event';
interface GraphNode {
  id: string;
  kind: NodeKind;
  label: string;
}
interface GraphEdge {
  from: string;
  to: string;
}

const graphLimit = 25;
const columnX: Record<NodeKind, number> = {
  source: 24,
  country: 270,
  conflict: 516,
  event: 762,
};

function buildGraph(events: ConflictEvent[], sourceNames: Map<string, string>) {
  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  for (const event of events.slice(0, graphLimit)) {
    const sourceId = `source:${event.source_id}`;
    const countryId = `country:${event.source_id}:${event.country}`;
    const conflictId = `conflict:${event.source_id}:${event.relation_id}`;
    nodes.set(sourceId, {
      id: sourceId,
      kind: 'source',
      label: sourceNames.get(event.source_id) ?? event.source_id,
    });
    nodes.set(countryId, {
      id: countryId,
      kind: 'country',
      label: event.country,
    });
    nodes.set(conflictId, {
      id: conflictId,
      kind: 'conflict',
      label: event.relation_id,
    });
    nodes.set(event.id, {
      id: event.id,
      kind: 'event',
      label: `${event.event_date_start} · ${event.external_id}`,
    });
    edges.push(
      { from: sourceId, to: event.id },
      { from: event.id, to: countryId },
      { from: event.id, to: conflictId },
    );
  }

  const columns = new Map<NodeKind, GraphNode[]>();
  for (const kind of Object.keys(columnX) as NodeKind[]) {
    columns.set(
      kind,
      [...nodes.values()]
        .filter(node => node.kind === kind)
        .sort((left, right) => left.label.localeCompare(right.label)),
    );
  }
  const positions = new Map<string, { x: number; y: number }>();
  let height = 180;
  for (const [kind, columnNodes] of columns) {
    height = Math.max(height, columnNodes.length * 48 + 48);
    columnNodes.forEach((node, index) => {
      positions.set(node.id, { x: columnX[kind], y: 24 + index * 48 });
    });
  }
  return { columns, edges, height, nodes, positions };
}

function eventDate(event: ConflictEvent) {
  return event.event_date_start === event.event_date_end
    ? event.event_date_start
    : `${event.event_date_start} – ${event.event_date_end}`;
}

export function Nexus() {
  const [yearInput, setYearInput] = useState('');
  const [year, setYear] = useState<number | undefined>();
  const [countryInput, setCountryInput] = useState('');
  const [country, setCountry] = useState('');
  const [sourceInput, setSourceInput] = useState<'' | 'ucdp-ged' | 'ucdp-candidate-events'>('');
  const [sourceId, setSourceId] = useState<'ucdp-ged' | 'ucdp-candidate-events' | undefined>();
  const [offset, setOffset] = useState(0);
  const [snapshot, setSnapshot] = useState<ConflictSnapshot | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let request: AbortController | null = null;
    const refresh = () => {
      request?.abort();
      request = new AbortController();
      const filters = {
        ...(year === undefined ? {} : { year }),
        ...(country ? { country } : {}),
        ...(sourceId ? { source_id: sourceId } : {}),
      };
      fetchConflictSnapshot(request.signal, filters, offset, graphLimit)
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
          setError(cause instanceof Error ? cause.message : 'Source graph unavailable');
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
  }, [year, country, sourceId, offset]);

  const sourceNames = useMemo(() => new Map(
    snapshot?.sources.map(status => [status.source.id, status.source.name]) ?? [],
  ), [snapshot]);
  const events = useMemo(() => snapshot?.events ?? [], [snapshot]);
  const graph = useMemo(() => buildGraph(events, sourceNames), [events, sourceNames]);
  const selectedEvent = events.find(event => event.id === selectedId) ?? null;
  const selectedSource = snapshot?.sources.find(
    status => status.source.id === selectedEvent?.source_id,
  )?.source;

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = yearInput.trim() ? Number(yearInput) : undefined;
    if (value !== undefined && (!Number.isInteger(value) || value < 1989 || value > 2200)) {
      setRangeError('Choose a year from 1989 through 2200.');
      return;
    }
    const nextCountry = countryInput.trim();
    if (nextCountry.length > 120) {
      setRangeError('Country search must be 120 characters or fewer.');
      return;
    }
    setRangeError(null);
    const nextSource = sourceInput || undefined;
    if (value !== year || nextCountry !== country || nextSource !== sourceId) {
      setLoading(true);
      setOffset(0);
      setYear(value);
      setCountry(nextCountry);
      setSourceId(nextSource);
    }
  };

  return <div className="page-content nexus">
    <div className="page-heading">
      <div>
        <span className="eyebrow">Source-linked relationships</span>
        <h1>Nexus</h1>
        <p>Explore source-coded event, country, conflict-relation, and dataset links. Select an event node or record to inspect its lineage.</p>
      </div>
    </div>
    <form className="nexus__filters" onSubmit={applyFilters}>
      <label>
        <span>Event-start year</span>
        <input type="number" min="1989" max="2200" value={yearInput}
          onChange={event => setYearInput(event.target.value)} placeholder="All years" />
      </label>
      <label>
        <span>Country contains</span>
        <input type="search" maxLength={120} value={countryInput}
          onChange={event => setCountryInput(event.target.value)} placeholder="All countries" />
      </label>
      <label>
        <span>Source dataset</span>
        <select value={sourceInput} onChange={event => {
          const value = event.target.value;
          if (value === '' || value === 'ucdp-ged' || value === 'ucdp-candidate-events') {
            setSourceInput(value);
          }
        }}>
          <option value="">All UCDP datasets</option>
          <option value="ucdp-ged">UCDP Georeferenced Event Dataset</option>
          <option value="ucdp-candidate-events">UCDP Candidate Events (preliminary)</option>
        </select>
      </label>
      <button type="submit">Apply filters</button>
    </form>
    {rangeError && <p className="nexus__error" role="alert">{rangeError}</p>}

    {loading && !snapshot
      ? <LoadingState label="Loading source-linked relationships" />
      : error && !snapshot
        ? <Panel title="Relationship data unavailable">
          <p role="alert">{error}. No synthetic graph data is shown.</p>
        </Panel>
        : snapshot && <>
          {error && <Panel title="Refresh failed">
            <p role="alert">Showing the last stored records. Latest refresh failed: {error}</p>
          </Panel>}
          <p className="nexus__count" aria-live="polite" aria-busy={loading}>
            {loading && 'Updating results. '}
            Showing {events.length ? offset + 1 : 0}–{offset + events.length} of {snapshot.total_count.toLocaleString()} matching records.
            Links reflect UCDP-coded fields and are not independent corroboration.
          </p>
          <nav className="nexus__pagination" aria-label="Source record pages">
            <button type="button" disabled={offset === 0 || loading}
              onClick={() => { setLoading(true); setOffset(Math.max(0, offset - graphLimit)); }}>
              Previous
            </button>
            <span>Page {Math.floor(offset / graphLimit) + 1}</span>
            <button type="button" disabled={offset + events.length >= snapshot.total_count || loading}
              onClick={() => { setLoading(true); setOffset(offset + graphLimit); }}>
              Next
            </button>
          </nav>
          {events.length === 0
            ? <EmptyState title="No source records in this range"
              detail="This does not establish that no events occurred." />
            : <div className="nexus__layout">
              <Panel title="UCDP relationship graph">
                <p className="nexus__count">
                  Lines connect each dataset to its event, then link the event to its coded country and conflict relation.
                </p>
                <div className="nexus__graph-scroll">
                  <svg
                    className="nexus__graph"
                    role="group"
                    aria-label="UCDP source to event, country, and conflict-relation graph"
                    viewBox={`0 0 960 ${graph.height}`}
                  >
                    {(['source', 'country', 'conflict', 'event'] as NodeKind[]).map(kind =>
                      <text key={kind} className="nexus__column-title"
                        x={columnX[kind] + 8} y="16">
                        {{ source: 'DATASET', country: 'COUNTRY', conflict: 'RELATION', event: 'EVENT' }[kind]}
                      </text>,
                    )}
                    {graph.edges.map((edge, index) => {
                      const from = graph.positions.get(edge.from);
                      const to = graph.positions.get(edge.to);
                      if (!from || !to) return null;
                      return <line
                        key={`${edge.from}:${edge.to}:${index}`}
                        x1={from.x + 168}
                        y1={from.y + 16}
                        x2={to.x}
                        y2={to.y + 16}
                      />;
                    })}
                    {[...graph.nodes.values()].map(node => {
                      const position = graph.positions.get(node.id);
                      if (!position) return null;
                      const linkedEvent = node.kind === 'event'
                        ? events.find(event => event.id === node.id)
                        : undefined;
                      const isSelected = node.kind === 'event' && node.id === selectedId;
                      return <g key={node.id}
                        className={`nexus__node nexus__node--${node.kind}${isSelected ? ' is-selected' : ''}`}
                        {...(linkedEvent ? {
                          role: 'button',
                          tabIndex: 0,
                          'aria-label': `Select event ${linkedEvent.external_id} in ${linkedEvent.country}`,
                          'aria-pressed': isSelected,
                          onClick: () => setSelectedId(linkedEvent.id),
                          onKeyDown: (keyEvent: KeyboardEvent<SVGGElement>) => {
                            if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
                              keyEvent.preventDefault();
                              setSelectedId(linkedEvent.id);
                            }
                          },
                        } : {})}
                      >
                        <rect x={position.x} y={position.y} width="168" height="32" rx="4" />
                        <text x={position.x + 8} y={position.y + 20}>
                          {node.label.length > 23 ? `${node.label.slice(0, 20)}…` : node.label}
                        </text>
                        <title>{node.label}</title>
                      </g>;
                    })}
                  </svg>
                </div>
                <div className="nexus__legend" aria-label="Graph node types">
                  <span>Dataset</span><span>Country</span><span>Conflict relation</span><span>Event</span>
                </div>
              </Panel>
              <Panel title="Source records">
                <div className="nexus__events">
                  {events.map(event => <button
                    key={event.id}
                    type="button"
                    className={event.id === selectedId ? 'is-selected' : ''}
                    aria-pressed={event.id === selectedId}
                    onClick={() => setSelectedId(event.id)}
                  >
                    <strong>{event.country}</strong>
                    <span>{eventDate(event)} · {event.conflict_name ?? event.relation_id}</span>
                    <small>{sourceNames.get(event.source_id) ?? event.source_id} · {event.external_id}</small>
                  </button>)}
                </div>
              </Panel>
            </div>}
          {selectedEvent && <Panel title="Selected record lineage">
            <dl className="nexus__lineage">
              <div><dt>Source</dt><dd>{sourceNames.get(selectedEvent.source_id) ?? selectedEvent.source_id} · {selectedEvent.dataset_version}</dd></div>
              <div><dt>Country</dt><dd>{selectedEvent.country} · UCDP-coded</dd></div>
              <div><dt>Conflict relation</dt><dd>{selectedEvent.conflict_name ?? selectedEvent.relation_id} · {selectedEvent.relation_id}</dd></div>
              <div><dt>Event</dt><dd>{selectedEvent.external_id} · {eventDate(selectedEvent)} · date precision {selectedEvent.date_precision ?? 'not recorded'}</dd></div>
              <div><dt>Observation time</dt><dd>{selectedEvent.retrieved_at}</dd></div>
              {selectedSource && <div><dt>Attribution</dt><dd>
                {selectedSource.attribution}
                {selectedSource.retrieval_reference && <> · <a href={selectedSource.retrieval_reference}
                  target="_blank" rel="noreferrer">Source record</a></>}
              </dd></div>}
            </dl>
          </Panel>}
          <ul className="nexus__limitations">
            {snapshot.limitations.map(limitation => <li key={limitation}>{limitation}</li>)}
            <li>Organization entities and cross-source identity matching are not available in this graph.</li>
          </ul>
        </>}
  </div>;
}
