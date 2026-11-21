import type { DataTableColumn } from '../components/DataTable';
import { DataTable } from '../components/DataTable';
import { EmptyState } from '../components/EmptyState';
import { Panel } from '../components/Panel';
import { SourceBadge } from '../components/SourceBadge';
import { StatCard } from '../components/StatCard';
import { StatusIndicator } from '../components/StatusIndicator';
import { dataLabel, type Observation, type Snapshot } from '../api';

const columns: DataTableColumn<Observation>[] = [
  { key: 'record', label: 'Record', render: row => <><strong>{row.title}</strong><small>{row.id}</small></> },
  { key: 'layer', label: 'Layer', render: row => row.category },
  { key: 'observed', label: 'Observed', render: row => `${row.observed_at.slice(0, 10)} ${row.observed_at.slice(11, 16)} UTC` },
];

export function Overview({ data, connection }: { data: Snapshot; connection: string }) {
  const sources = [...new Set(data.observations.map(row => row.source))];
  const categories = new Set(data.observations.map(row => row.category));
  const latest = data.observations.slice(0, 4);
  const isConnected = connection === 'Connected';
  const label = dataLabel(data.observations);
  return <div className="page-content">
    <div className="page-heading"><div><span className="eyebrow">System pulse</span><h1>Environmental observatory</h1><p>Current snapshot of the observations available to SIBYL.</p></div><StatusIndicator label="Stream" state={isConnected ? 'connected' : 'connecting'} /></div>
    <section className="stat-grid">
      <StatCard label="Available records" value={data.observations.length} detail="Current API snapshot" tone="green" />
      <StatCard label="Active layers" value={categories.size} detail="Categories represented" tone="blue" />
      <StatCard label="Provenance sources" value={sources.length} detail="Declared by API records" tone="purple" />
      <StatCard label="Snapshot time" value={data.generated_at.slice(11, 16)} detail="UTC delivery timestamp" tone="amber" />
    </section>
    <section className="overview-grid">
      <Panel title="Latest available records" action={<span className="muted-text">{latest.length} shown</span>}><DataTable rows={latest} columns={columns} getKey={row => row.id} caption={`Latest available ${label.toLowerCase()} observations`} /></Panel>
      <Panel title="Source status"><div className="source-list">{sources.map(source => <div key={source}><SourceBadge source={source} /><StatusIndicator label="API provenance" state="connected" /></div>)}</div></Panel>
    </section>
    <EmptyState title="Operational alerts" detail="Alerting rules and threshold analysis are planned. No alert status is inferred from the current observation feed." />
  </div>;
}
