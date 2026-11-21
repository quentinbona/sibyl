import { useEffect, useState } from 'react';
import { fetchNewsSnapshot, type NewsSnapshot } from '../api';
import { EmptyState } from '../components/EmptyState';
import { LoadingState } from '../components/LoadingState';
import { Panel } from '../components/Panel';
import { StatusIndicator } from '../components/StatusIndicator';

function runState(snapshot: NewsSnapshot) {
  if (!snapshot.latest_run) return 'planned';
  if (snapshot.latest_run.status === 'succeeded') return 'connected';
  if (snapshot.latest_run.status === 'running') return 'connecting';
  return 'error';
}

function runLabel(snapshot: NewsSnapshot) {
  const run = snapshot.latest_run;
  if (!run) return 'No retrieval has been recorded';
  if (!run.retrieved_at) return `Latest retrieval attempt: ${run.status}`;
  return `Last retrieved ${new Date(run.retrieved_at).toLocaleString()} · ${run.status}`;
}

export function Signal() {
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [snapshot, setSnapshot] = useState<NewsSnapshot | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let request: AbortController | null = null;
    const refresh = () => {
      request?.abort();
      request = new AbortController();
      fetchNewsSnapshot(request.signal, query)
        .then(data => {
          if (!active) return;
          setSnapshot(data);
          setError(false);
          setLoading(false);
        })
        .catch(() => {
          if (!active || request?.signal.aborted) return;
          setError(true);
          setLoading(false);
        });
    };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
      request?.abort();
    };
  }, [query]);

  return <div className="page-content signal">
    <div className="page-heading">
      <div>
        <span className="eyebrow">Public reporting</span>
        <h1>Signal</h1>
        <p>Search source-attributed geopolitical reporting metadata. Reports are not independently verified facts.</p>
      </div>
    </div>
    <form className="signal__search" onSubmit={event => {
      event.preventDefault();
      setLoading(true);
      setQuery(queryInput.trim());
    }}>
      <label htmlFor="signal-query">Search titles</label>
      <input id="signal-query" type="search" value={queryInput}
        onChange={event => setQueryInput(event.target.value)} maxLength={200}
        placeholder="Search captured article titles" />
      <button type="submit">Search</button>
    </form>
    {loading && !snapshot
      ? <LoadingState label="Loading public reporting metadata" />
      : error && !snapshot
        ? <Panel title="Signal unavailable">
          <p role="alert">The live news store could not be reached. No fixture or sample reporting is shown.</p>
        </Panel>
        : snapshot && <>
          {error && <Panel title="Refresh failed">
            <p role="alert">Showing the last stored retrieval. The latest refresh failed.</p>
          </Panel>}
          <Panel title={snapshot.source.name}
            action={<StatusIndicator label={snapshot.latest_run?.status ?? 'No retrieval'}
              state={runState(snapshot)} />}>
            <div className="signal__source">
              <span>{snapshot.source.provenance}</span>
              <span>{runLabel(snapshot)}</span>
              <span>Refresh policy: {snapshot.source.refresh_policy}</span>
            </div>
            {snapshot.latest_run?.error && <p className="signal__error" role="alert">
              Latest retrieval error: {snapshot.latest_run.error}
            </p>}
            {snapshot.articles.length === 0
              ? <EmptyState title={snapshot.latest_run?.status === 'failed'
                  ? 'Latest retrieval failed'
                  : 'No captured reports'}
                detail={snapshot.latest_run?.status === 'failed'
                  ? 'The source did not return a usable result. Check Sources for access and retrieval details.'
                  : 'No matching metadata is currently stored. The feed does not use synthetic or fallback reports.'} />
              : <div className="signal__articles">
                {snapshot.articles.map(article => (
                  <article key={article.id} className="signal__article">
                    <h2><a href={article.publisher_url} target="_blank" rel="noreferrer">{article.title}</a></h2>
                    <div className="signal__meta">
                      <span>{article.publisher_domain}</span>
                      {article.source_seen_at && <time dateTime={article.source_seen_at}>
                        Seen {new Date(article.source_seen_at).toLocaleString()}
                      </time>}
                      <time dateTime={article.retrieved_at}>
                        Retrieved {new Date(article.retrieved_at).toLocaleString()}
                      </time>
                    </div>
                    <p>{article.provenance} · Publisher reporting; not independently corroborated.</p>
                  </article>
                ))}
              </div>}
            <ul className="signal__limitations">
              {snapshot.limitations.map(limitation => <li key={limitation}>{limitation}</li>)}
            </ul>
          </Panel>
        </>}
  </div>;
}
