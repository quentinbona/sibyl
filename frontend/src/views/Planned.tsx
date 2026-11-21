import { EmptyState } from '../components/EmptyState';

const content = {
  History: ['Timeline', 'Cross-module historical navigation and temporal filtering are not implemented yet.'],
} as const;
export type PlannedSection = keyof typeof content;

export function Planned({ section }: { section: PlannedSection }) {
  const [title, detail] = content[section];
  return <div className="page-content"><EmptyState title={title} detail={detail} /></div>;
}
