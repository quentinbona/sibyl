import { lazy, Suspense, useState } from 'react';
import { LoadingState } from './components/LoadingState';
import { StatusIndicator } from './components/StatusIndicator';
import { useFeed } from './useFeed';
import { Overview } from './views/Overview';
import { Planned } from './views/Planned';

const Atlas = lazy(() => import('./views/Atlas').then(module => ({ default: module.Atlas })));
const navigation = ['Overview', 'Atlas', 'Analysis', 'Sources', 'Simulation'] as const;
type Section = typeof navigation[number];

export function App() {
  const { data, status } = useFeed();
  const [section, setSection] = useState<Section>('Overview');
  const connected = status === 'Connected';
  return <div className="app-shell">
    <aside className="side-nav"><div className="brand"><span aria-hidden="true">◈</span><div><strong>SIBYL</strong><small>Earth observatory</small></div></div>
      <nav aria-label="Primary navigation">{navigation.map(item => <button key={item} className={section === item ? 'is-active' : ''} onClick={() => setSection(item)}>{item}{['Analysis', 'Sources', 'Simulation'].includes(item) && <small>Planned</small>}</button>)}</nav>
      <div className="side-nav__footer"><StatusIndicator label="Stream" state={connected ? 'connected' : 'connecting'} /><small>Synthetic environmental data</small></div>
    </aside>
    <main className="app-main"><header className="topbar"><div><span className="eyebrow">{section}</span><span className="topbar__divider">/</span><span className="muted-text">SIBYL system console</span></div><StatusIndicator label="API" state={connected ? 'connected' : 'connecting'} /></header>
      {!data ? <LoadingState /> : section === 'Overview' ? <Overview data={data} connection={status} /> : section === 'Atlas' ? <Suspense fallback={<LoadingState label="Loading spatial atlas" />}><Atlas observations={data.observations} /></Suspense> : <Planned section={section} />}
    </main>
  </div>;
}
