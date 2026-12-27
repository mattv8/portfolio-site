import type { RunningHeartRateZones } from '@/types/running';
import styles from '@/styles/Running.module.css';
import { formatZoneDuration } from './pace-utils';

export function HeartRateZonesCard({ zones, durationSeconds }: { zones: RunningHeartRateZones; durationSeconds: number }) {
  const segments = [
    { key: 'light', label: 'Light', color: '#F9C4D0', seconds: zones.lightSeconds },
    { key: 'moderate', label: 'Moderate', color: '#F48BA3', seconds: zones.moderateSeconds },
    { key: 'vigorous', label: 'Vigorous', color: '#E5486E', seconds: zones.vigorousSeconds },
    { key: 'peak', label: 'Peak', color: '#A3173D', seconds: zones.peakSeconds },
  ];
  const zoneSum = segments.reduce((sum, segment) => sum + segment.seconds, 0);
  if (zoneSum <= 0) return null;
  const below = durationSeconds - zoneSum;
  if (below > 60) segments.push({ key: 'below', label: 'Below zones', color: '#ced4da', seconds: below });
  const total = segments.reduce((sum, segment) => sum + segment.seconds, 0);
  return <section id="running-zones" className={styles.telemetryCard}>
    <div className={styles.chartHeader}><h2>Heart Rate Zones</h2></div>
    <div className={styles.zonesBar} aria-hidden="true">
      {segments.filter((segment) => segment.seconds > 0).map((segment) => <div key={segment.key} className={styles.zonesSegment} style={{ backgroundColor: segment.color, width: `${segment.seconds / total * 100}%` }} />)}
    </div>
    <dl id="running-zones-legend" className={styles.zonesLegend}>{segments.map((segment) => <div key={segment.key} className={styles.zoneEntry} data-zone={segment.key}>
      <dt><span className={styles.zoneSwatch} style={{ backgroundColor: segment.color }} aria-hidden="true" />{segment.label}</dt>
      <dd>{formatZoneDuration(segment.seconds)} · {Math.round(segment.seconds / total * 100)}%</dd>
    </div>)}</dl>
  </section>;
}
