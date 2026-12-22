import { RotateCcw } from 'lucide-react';

export function RetryButton({ onClick }: { onClick: () => void }) {
  return <button type="button" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={onClick}><RotateCcw size={14} strokeWidth={2.25} aria-hidden="true" />Retry</button>;
}
