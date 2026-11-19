import { EmptyState } from '../components/EmptyState';

const content = {
  Analysis: ['Analysis workspace', 'Derived environmental analysis is planned. This phase does not add analytics or calculated operational conclusions.'],
  Sources: ['Source registry', 'The current application exposes only the bundled synthetic dataset. Real-data ingestion and source management are planned.'],
  Simulation: ['Simulation workspace', 'Scenario simulation is planned. This phase does not implement simulation inputs, models, or execution.'],
} as const;

export function Planned({ section }: { section: keyof typeof content }) {
  const [title, detail] = content[section];
  return <div className="page-content"><EmptyState title={title} detail={detail} /></div>;
}
