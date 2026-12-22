import { SquaredModalPanel } from '@/components/hex/SquaredModalPanel';
import { RunningTelemetryCharts } from '@/components/charts/RunningTelemetryCharts';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { RetryButton } from '@/components/ui/RetryButton';
import type { RunningActivityDetail } from '@/types/running';
import styles from '@/styles/Running.module.css';

export function ActivityDetailPanel({ detail, detailLoading, detailError, color, headerTextColor, onClose, onRetryDetail }: {
  detail: RunningActivityDetail; detailLoading: boolean; detailError: boolean;
  color: string; headerTextColor: string; onClose: () => void; onRetryDetail?: () => void;
}) {
  const { summary, chartData, heartRateZones, splits } = detail;
  const enriched = Boolean(summary.averageHeartRate !== undefined || summary.elevationGainFeet !== undefined ||
    summary.cadenceSpm !== undefined || summary.steps !== undefined || heartRateZones || splits?.length || chartData?.pace);
  const heartRates = chartData?.heartRate.filter((value): value is number => value !== null && Number.isFinite(value)) ?? [];
  const resolvedAvgHr = summary.averageHeartRate ?? (heartRates.length ? Math.round(heartRates.reduce((sum, value) => sum + value, 0) / heartRates.length) : null);
  const mainCards = enriched ? [
    ['distance', 'Distance', `${summary.distanceMiles} mi`], ['duration', 'Duration', summary.durationFormatted],
    ['pace', 'Avg Pace', `${summary.paceFormatted} /mi`], ['avg-hr', 'Avg HR', resolvedAvgHr !== null ? `${resolvedAvgHr} bpm` : '—'],
  ] : [
    ['distance', 'Distance', `${summary.distanceMiles} mi`], ['duration', 'Duration', summary.durationFormatted],
    ['pace', 'Pace', `${summary.paceFormatted} min/mi`], ['calories', 'Calories', detail.calories],
  ];
  const compactCards = [
    ...(detail.calories > 0 ? [['calories', 'Calories', `${detail.calories} cal`]] : []),
    ...(summary.elevationGainFeet !== undefined && summary.elevationGainFeet > 0 ? [['elevation', 'Elevation', `+${summary.elevationGainFeet} ft`]] : []),
    ...(summary.cadenceSpm !== undefined ? [['cadence', 'Cadence', `${summary.cadenceSpm} spm`]] : []),
  ];
  const hasTelemetry = Boolean((chartData && ([chartData.heartRate, chartData.spo2, chartData.temperature]
    .some((values) => values.some((value) => value !== null)) || chartData.pace?.paceMinPerMile.some((value) => value !== null))) ||
    (heartRateZones && heartRateZones.lightSeconds + heartRateZones.moderateSeconds + heartRateZones.vigorousSeconds + heartRateZones.peakSeconds > 0) || splits?.length);
  return <SquaredModalPanel id="activity-details" title={`${detail.type} on ${detail.date}`}
    headerBackground={color} headerTextColor={headerTextColor} onClose={onClose}>
    <div className={styles.activitySummaryBand} data-activity-summary>
      <div className={styles.activitySummary} data-summary-main>
        {mainCards.map(([id, label, value]) => <div className={styles.summaryItem} key={id} data-summary-card={id}>
          <div className={styles.summaryLabel}>{label}</div><div className={styles.summaryValue}>{value}</div></div>)}
      </div>
      {enriched && compactCards.length > 0 && <div className={styles.activitySummaryCompact} data-summary-compact>
        {compactCards.map(([id, label, value]) => <div className={styles.summaryItemCompact} key={id} data-summary-card={id}>
          <div className={styles.summaryLabelCompact}>{label}</div><div className={styles.summaryValueCompact}>{value}</div></div>)}
      </div>}
    </div>
    {detailLoading ? <div className={styles.detailLoadingState} data-detail-state="loading"><LoadingSpinner variant="small" label="Loading detailed charts..." /></div> :
      detailError ? <div className={styles.errorMessage} role="alert" data-detail-state="error"><span>Failed to load activity data. Please check your connection.</span>{onRetryDetail && <RetryButton onClick={onRetryDetail} />}</div> :
        hasTelemetry ? <RunningTelemetryCharts chartData={chartData} summary={summary} heartRateZones={heartRateZones} splits={splits} /> :
          <div className={styles.noDataMessage} data-detail-state="empty">No detailed metrics available for this activity.</div>}
  </SquaredModalPanel>;
}
