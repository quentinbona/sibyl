interface StatusIndicatorProps {
  label: string;
  state: 'connected' | 'connecting' | 'planned' | 'error';
}

const labels = { connected: 'Connected', connecting: 'Connecting', planned: 'Planned', error: 'Error' };

export function StatusIndicator({ label, state }: StatusIndicatorProps) {
  return <span className={`status status--${state}`}><i aria-hidden="true" />{label}: {labels[state]}</span>;
}
