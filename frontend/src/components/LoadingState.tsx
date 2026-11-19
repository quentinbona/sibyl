export function LoadingState({ label = 'Loading observation snapshot' }: { label?: string }) {
  return <div className="loading-state" role="status"><i aria-hidden="true" />{label}</div>;
}
