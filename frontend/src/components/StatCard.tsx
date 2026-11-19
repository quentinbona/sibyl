interface StatCardProps {
  label: string;
  value: string | number;
  detail: string;
  tone?: 'green' | 'blue' | 'amber' | 'purple';
}

export function StatCard({ label, value, detail, tone = 'blue' }: StatCardProps) {
  return <article className={`stat-card stat-card--${tone}`}>
    <span className="eyebrow">{label}</span>
    <strong>{value}</strong>
    <small>{detail}</small>
  </article>;
}
