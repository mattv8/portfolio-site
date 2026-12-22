import { SquaredModalPanel } from '@/components/hex/SquaredModalPanel';
import { RunningTelemetryCharts } from '@/components/charts/RunningTelemetryCharts';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import type { RunningActivityDetail } from '@/types/running';
import styles from '@/styles/Running.module.css';

export function ActivityDetailPanel({ detail, detailLoading, detailError, color, headerTextColor, onClose }: {
  detail: RunningActivityDetail; detailLoading: boolean; detailError: boolean;
  color: string; headerTextColor: string; onClose: () => void;
}) {
  const hasChartData = detail.chartData && [detail.chartData.heartRate, detail.chartData.spo2, detail.chartData.temperature]
    .some((values) => values.some((value) => value !== null));
  return <SquaredModalPanel id="activity-details" title={`${detail.type} on ${detail.date}`}
    headerBackground={color} headerTextColor={headerTextColor} onClose={onClose}>
    <div className={styles.activitySummary} data-activity-summary>
      {[['Distance', `${detail.summary.distanceMiles} mi`], ['Duration', detail.summary.durationFormatted],
        ['Pace', `${detail.summary.paceFormatted} min/mi`], ['Calories', detail.calories]].map(([label, value]) =>
        <div className={styles.summaryItem} key={label} data-summary-card={String(label).toLowerCase()}><div className={styles.summaryLabel}>{label}</div>
          <div className={styles.summaryValue}>{value}</div></div>)}
    </div>
    {detailLoading ? <LoadingSpinner variant="small" label="Loading detailed charts..." /> :
      detailError ? <div className={styles.errorMessage} data-detail-state="error">Failed to load activity data. Please check your connection.</div> :
        hasChartData && detail.chartData ? <RunningTelemetryCharts chartData={detail.chartData} /> :
          <div className={styles.noDataMessage} data-detail-state="empty">No detailed metrics available for this activity.</div>}
  </SquaredModalPanel>;
}
