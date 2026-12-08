import { lazy, Suspense, useState } from 'react';
import { LoadingState } from './components/LoadingState';
import { StatusIndicator } from './components/StatusIndicator';
import { useFeed } from './useFeed';
import { Overview } from './views/Overview';
import { Planned } from './views/Planned';
import { Signal } from './views/Signal';
import { Sources } from './views/Sources';
import type { PlannedSection } from './views/Planned';
import { dataLabel } from './api';

const Atlas = lazy(() => import('./views/Atlas').then(module => ({ default: module.Atlas })));
const Conflicts = lazy(() => import('./views/Conflicts').then(module => ({ default: module.Conflicts })));
const Oracle = lazy(() => import('./views/ConflictTrends').then(module => ({ default: module.ConflictTrends })));
const Countries = lazy(() => import('./views/Countries').then(module => ({ default: module.Countries })));
const Nexus = lazy(() => import('./views/Nexus').then(module => ({ default: module.Nexus })));
const navigation = ['Overview', 'Atlas', 'Signal', 'Countries', 'Conflicts', 'Nexus', 'Oracle', 'History', 'Sources'] as const;
type Section = typeof navigation[number];
const plannedSections = new Set<Section>(['History']);
function isPlannedSection(section: Section): section is PlannedSection {
  return plannedSections.has(section);
}

export function App() {
  const { data, status } = useFeed();
  const [section, setSection] = useState<Section>('Overview');
  const connected = status === 'Connected';
  const dataLabelText = data ? dataLabel(data.observations) : 'Loading data';
  return <div className="app-shell">
    <aside className="side-nav"><div className="brand"><span aria-hidden="true">◈</span><div><strong>SIBYL</strong><small>Intelligence workspace</small></div></div>
      <nav aria-label="Primary navigation">{navigation.map(item => <button key={item} className={section === item ? 'is-active' : ''} onClick={() => setSection(item)}>{item}{isPlannedSection(item) && <small>Planned</small>}</button>)}</nav>
      <div className="side-nav__footer"><StatusIndicator label="Stream" state={connected ? 'connected' : 'connecting'} /><small>{dataLabelText}</small></div>
    </aside>
    <main className="app-main"><header className="topbar"><div className="topbar__identity"><span className="eyebrow">{section}</span><span className="topbar__divider">/</span><span className="muted-text">SIBYL system console</span><span className="project-status">In Progress</span></div><StatusIndicator label="API" state={connected ? 'connected' : 'connecting'} /></header>
      {section === 'Signal' ? <Signal />
        : section === 'Conflicts' ? <Suspense fallback={<LoadingState label="Loading conflict explorer" />}><Conflicts /></Suspense>
        : section === 'Oracle' ? <Suspense fallback={<LoadingState label="Loading source-based trend analysis" />}><Oracle /></Suspense>
        : section === 'Countries' ? <Suspense fallback={<LoadingState label="Loading country profiles" />}><Countries /></Suspense>
        : section === 'Nexus' ? <Suspense fallback={<LoadingState label="Loading source relationship graph" />}><Nexus /></Suspense>
        : section === 'Sources' ? <Sources />
          : isPlannedSection(section) ? <Planned section={section} />
            : !data ? <LoadingState />
              : section === 'Overview' ? <Overview data={data} connection={status} />
                : <Suspense fallback={<LoadingState label="Loading spatial atlas" />}><Atlas observations={data.observations} /></Suspense>}
    </main>
  </div>;
}
