import { useState } from 'react';
import Globe from '../Globe';
import { categories, type Category, type Observation } from '../api';
import { Panel } from '../components/Panel';
import { SourceBadge } from '../components/SourceBadge';

export function Atlas({ observations }: { observations: Observation[] }) {
  const [filter, setFilter] = useState<Category | 'All'>('All');
  const [selected, setSelected] = useState<string | null>(null);
  const rows = observations.filter(row => filter === 'All' || row.category === filter);
  const item = rows.find(row => row.id === selected);

  return <div className="atlas-page">
    <section className="atlas-map">
      <Globe observations={rows} selected={selected} onSelect={setSelected} />
      <div className="atlas-map__title"><span className="eyebrow">Spatial view</span><h1>Atlantic basin</h1></div>
      <p className="atlas-map__caption">WGS 84 / Geographic</p>
    </section>
    <aside className="atlas-sidebar">
      <Panel title="Observation feed" action={<SourceBadge source="Synthetic" />}>
        <label className="field-label" htmlFor="layer">Layer</label>
        <select id="layer" value={filter} onChange={event => { setFilter(event.target.value as Category | 'All'); setSelected(null); }}>
          <option value="All">All layers</option>
          {categories.map(category => <option key={category}>{category}</option>)}
        </select>
        <p className="table-count">{rows.length} available records</p>
        <div className="observation-list">{rows.map(row => <button key={row.id} className={row.id === selected ? 'is-selected' : ''} onClick={() => setSelected(row.id)}>
          <span className={`observation-symbol observation-symbol--${row.category.toLowerCase()}`} aria-hidden="true">{row.category === 'Ocean' ? '≈' : row.category === 'Weather' ? '☁' : '❄'}</span>
          <span><strong>{row.title}</strong><small>{row.category} · {row.observed_at.slice(11, 16)} UTC</small></span>
        </button>)}</div>
      </Panel>
      {item && <Panel className="observation-detail" title={item.id} action={<button className="icon-button" onClick={() => setSelected(null)} aria-label="Close observation">×</button>}>
        <h2>{item.title}</h2><p>{item.detail}</p>
        <dl><div><dt>Position</dt><dd>{item.latitude}°, {item.longitude}°</dd></div><div><dt>Observed</dt><dd>{new Date(item.observed_at).toUTCString()}</dd></div><div><dt>Source</dt><dd>{item.source}</dd></div></dl>
      </Panel>}
    </aside>
  </div>;
}
