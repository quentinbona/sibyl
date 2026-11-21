import { useEffect, useState } from 'react';
import { fetchSourceCatalog, type SourceCatalogEntry } from '../api';
import { EmptyState } from '../components/EmptyState';
import { LoadingState } from '../components/LoadingState';
import { Panel } from '../components/Panel';
import { SourceBadge } from '../components/SourceBadge';
import { StatusIndicator } from '../components/StatusIndicator';

function runLabel(entry: SourceCatalogEntry) {
  const run = entry.latest_run;
  if (!run) return 'No retrieval recorded';
  if (!run.retrieved_at) return `Latest run ${run.status}`;
  return `Retrieved ${new Date(run.retrieved_at).toLocaleString()} · ${run.status}`;
}

export function Sources() {
  const [entries, setEntries] = useState<SourceCatalogEntry[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    fetchSourceCatalog(abort.signal)
      .then(setEntries)
      .catch(() => {
        if (!abort.signal.aborted) setError(true);
      });
    return () => abort.abort();
  }, []);

  if (error) {
    return <div className="page-content"><Panel title="Source catalog unavailable">
      <p role="alert">SIBYL could not retrieve source metadata. The catalog is not showing a success-shaped empty result.</p>
    </Panel></div>;
  }
  if (!entries) return <LoadingState label="Loading source catalog" />;

  return <div className="page-content">
    <div className="page-heading">
      <div>
        <span className="eyebrow">Data provenance</span>
        <h1>Sources</h1>
        <p>Registered ingestion sources, rights notes, and the latest recorded retrieval.</p>
      </div>
    </div>
    {entries.length === 0
      ? <EmptyState title="No registered sources" detail="No source adapters are currently registered." />
      : <div className="source-catalog">{entries.map(({ source, latest_run }) => (
        <Panel key={source.id} className="source-record" title={source.name}
          action={<SourceBadge source={source.validation_status} />}>
          <div className="source-record__status">
            <StatusIndicator
              label={latest_run ? `Latest run: ${latest_run.status}` : 'No retrieval recorded'}
              state={latest_run?.status === 'succeeded'
                ? 'connected'
                : latest_run?.status === 'failed'
                  ? 'error'
                  : latest_run?.status === 'running'
                    ? 'connecting'
                    : 'planned'}
            />
            {latest_run?.retrieved_at && <time dateTime={latest_run.retrieved_at}>
              {new Date(latest_run.retrieved_at).toLocaleString()}
            </time>}
          </div>
          <dl>
            <div><dt>Provider</dt><dd>{source.provider}</dd></div>
            <div><dt>Provenance</dt><dd>{source.provenance}</dd></div>
            <div><dt>Access</dt><dd>{source.access_method}</dd></div>
            <div><dt>License / access terms</dt><dd>{source.license_or_access}</dd></div>
            <div><dt>Attribution</dt><dd>{source.attribution}</dd></div>
            <div><dt>Coverage</dt><dd>{source.spatial_coverage}; {source.temporal_coverage}</dd></div>
            <div><dt>Spatial reference</dt><dd>{source.spatial_reference}</dd></div>
            <div><dt>Retrieval</dt><dd><a href={source.retrieval_reference} target="_blank" rel="noreferrer">
              {source.retrieval_reference}
            </a></dd></div>
          </dl>
          {latest_run && <p className="source-record__counts">
            {runLabel({ source, latest_run })} · {latest_run.accepted_count} accepted · {latest_run.quarantined_count} quarantined
          </p>}
          {latest_run?.error && <p className="source-record__error" role="alert">
            Latest retrieval error: {latest_run.error}
          </p>}
        </Panel>
      ))}</div>}
  </div>;
}
