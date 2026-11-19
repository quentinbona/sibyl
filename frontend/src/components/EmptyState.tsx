import type { ReactNode } from 'react';

export function EmptyState({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return <section className="empty-state"><span className="eyebrow">Planned</span><h2>{title}</h2><p>{detail}</p>{action}</section>;
}
