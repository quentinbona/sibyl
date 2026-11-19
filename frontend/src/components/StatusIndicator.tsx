interface StatusIndicatorProps {
  label: string;
  state: 'connected' | 'connecting' | 'planned';
}

const labels = { connected: 'Connected', connecting: 'Connecting', planned: 'Planned' };

export function StatusIndicator({ label, state }: StatusIndicatorProps) {
  return <span className={`status status--${state}`}><i aria-hidden="true" />{label}: {labels[state]}</span>;
}
