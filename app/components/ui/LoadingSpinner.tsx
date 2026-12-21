import styles from '@/styles/Spinner.module.css';

export interface LoadingSpinnerProps {
  variant?: 'server' | 'running' | 'small';
  label?: string;
}

export function LoadingSpinner({ variant = 'running', label = 'Loading...' }: LoadingSpinnerProps) {
  return (
    <div className={`${styles.indicator} ${styles[variant] || ''}`} role="status" data-spinner-variant={variant}>
      <span className={styles.spinner} aria-hidden="true" />
      <span className={styles.text}>{label}</span>
    </div>
  );
}

export default LoadingSpinner;
