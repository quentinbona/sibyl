import type { ReactNode } from 'react';

interface PanelProps {
  children: ReactNode;
  className?: string;
  title?: string;
  action?: ReactNode;
}

export function Panel({ children, className = '', title, action }: PanelProps) {
  return <section className={`panel ${className}`}>
    {(title || action) && <header className="panel__header">
      {title && <h2 className="panel__title">{title}</h2>}
      {action}
    </header>}
    {children}
  </section>;
}
