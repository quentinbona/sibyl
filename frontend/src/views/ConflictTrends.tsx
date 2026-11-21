import { useEffect, useState, type FormEvent } from 'react';
import {
  fetchConflictTrendSnapshot,
  type ConflictTrendSeries,
  type ConflictTrendSnapshot,
} from '../api';
import { EmptyState } from '../components/EmptyState';
import { LoadingState } from '../components/LoadingState';
import { Panel } from '../components/Panel';

const currentYear = new Date().getUTCFullYear();

function TrendChart({ series }: { series: ConflictTrendSeries }) {
  const maxCount = Math.max(1, ...series.points.map(point => point.record_count));
  const chartWidth = 760;
  const chartHeight = 150;
  const step = chartWidth / Math.max(1, series.points.length);
  const barWidth = Math.max(1, step * 0.78);
  const label = `${series.source.name} ${series.dataset_version ?? ''} records per year`;
  return <figure className="oracle-chart">
    <svg role="img" aria-label={label} viewBox={`0 0 ${chartWidth} ${chartHeight + 24}`}>
      <line x1="0" x2={chartWidth} y1={chartHeight} y2={chartHeight} />
      {series.points.map((point, index) => {
        const height = point.record_count / maxCount * (chartHeight - 8);
        return <rect
          key={point.year}
          className={series.source.id === 'ucdp-candidate-events'
            ? 'oracle-chart__bar oracle-chart__bar--candidate'
            : 'oracle-chart__bar'}
          x={index * step + (step - barWidth) / 2}
          y={chartHeight - height}
          width={barWidth}
          height={height}
        >
          <title>{point.year}: {point.record_count.toLocaleString()} source records</title>
        </rect>;
      })}
      <text x="0" y={chartHeight + 18}>{series.points[0]?.year ?? 'No records'}</text>
      <text x={chartWidth} y={chartHeight + 18} textAnchor="end">
        {series.points.at(-1)?.year ?? ''}
      </text>
    </svg>
    <figcaption>
      Bars show records in this release by event-start year; maximum {maxCount.toLocaleString()}.
      A zero is not evidence that no event occurred.
    </figcaption>
  </figure>;
}

function retrievalLabel(series: ConflictTrendSeries) {
  if (!series.last_successful_retrieved_at) return 'No successful retrieval recorded';
  return `Retrieved ${new Date(series.last_successful_retrieved_at).toLocaleString()}`;
}

export function ConflictTrends() {
  const [fromInput, setFromInput] = useState('1989');
  const [toInput, setToInput] = useState(String(currentYear));
  const [range, setRange] = useState({ from_year: 1989, to_year: currentYear });
  const [snapshot, setSnapshot] = useState<ConflictTrendSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let request: AbortController | null = null;
    const refresh = () => {
      request?.abort();
      request = new AbortController();
      fetchConflictTrendSnapshot(request.signal, range)
        .then(data => {
          if (!active) return;
          setSnapshot(data);
          setError(null);
          setLoading(false);
        })
        .catch((cause: unknown) => {
          if (!active || request?.signal.aborted) return;
          setError(cause instanceof Error ? cause.message : 'Conflict trends unavailable');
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
  }, [range]);

  const applyRange = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fromYear = Number(fromInput);
    const toYear = Number(toInput);
    if (!Number.isInteger(fromYear) || !Number.isInteger(toYear) ||
        fromYear < 1989 || toYear < fromYear || toYear - fromYear > 99) {
      setRangeError('Choose a range from 1989 onward that is no more than 100 years.');
      return;
    }
    setRangeError(null);
    setLoading(true);
    setRange({ from_year: fromYear, to_year: toYear });
  };

  return <div className="page-content oracle">
    <div className="page-heading">
      <div>
        <span className="eyebrow">Source-derived description</span>
        <h1>Oracle</h1>
        <p>Annual counts of records in UCDP releases. These are dataset trends, not event severity, causal findings, forecasts, or real-time coverage.</p>
      </div>
    </div>

    <form className="oracle__filters" onSubmit={applyRange}>
      <label>
        <span>From year</span>
        <input type="number" min="1989" max="2200" value={fromInput}
          onChange={event => setFromInput(event.target.value)} />
      </label>
      <label>
        <span>To year</span>
        <input type="number" min="1989" max="2200" value={toInput}
          onChange={event => setToInput(event.target.value)} />
      </label>
      <button type="submit">Apply range</button>
    </form>
    {rangeError && <p className="oracle__error" role="alert">{rangeError}</p>}

    {loading && !snapshot
      ? <LoadingState label="Loading source-coded conflict trends" />
      : error && !snapshot
        ? <Panel title="Trend data unavailable">
          <p role="alert">{error}. No synthetic trend values are shown.</p>
        </Panel>
        : snapshot && <>
          {error && <Panel title="Refresh failed">
            <p role="alert">Showing the last stored values. Latest refresh failed: {error}</p>
          </Panel>}
          <div className="oracle__series">
            {snapshot.series.map(series => <Panel
              key={series.source.id}
              title={series.source.name}
              action={<span className="source-badge">
                {series.dataset_version ? `Version ${series.dataset_version}` : 'Version unavailable'}
              </span>}
            >
              <p className="oracle__meta">{series.source.temporal_coverage} · {retrievalLabel(series)}</p>
              <a className="oracle__source" href={series.source.retrieval_reference}
                target="_blank" rel="noreferrer">{series.source.attribution}</a>
              {series.source.id === 'ucdp-candidate-events' &&
                <p className="oracle__notice">Candidate records are preliminary, not verified facts.</p>}
              <TrendChart series={series} />
            </Panel>)}
          </div>
          <ul className="oracle__limitations">
            {snapshot.limitations.map(limitation => <li key={limitation}>{limitation}</li>)}
          </ul>
        </>}
    {!loading && !error && !snapshot && <EmptyState title="No trend data available"
      detail="The selected range has no successfully retrieved UCDP records." />}
  </div>;
}
