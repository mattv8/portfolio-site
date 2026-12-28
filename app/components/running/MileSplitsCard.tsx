import type { RunningSplit } from '@/types/running';
import styles from '@/styles/Running.module.css';

export function MileSplitsCard({ splits }: { splits: RunningSplit[] }) {
  if (!splits.length) return null;
  const fullSplits = splits.filter((split) => !split.isPartial);
  const fastest = fullSplits.length ? Math.min(...fullSplits.map((split) => split.paceMinPerMile)) : null;
  const speedBase = fullSplits.length ? fullSplits : splits;
  const maxSpeed = Math.max(...speedBase.map((split) => 1 / split.paceMinPerMile));
  return <section id="running-splits" className={styles.telemetryCard}>
    <div className={styles.chartHeader}><h2>Mile Splits</h2></div>
    <table id="running-splits-table" className={styles.splitsTable}>
      <caption className={styles.visuallyHidden}>Mile splits</caption>
      <thead><tr><th scope="col">Mile</th><th scope="col">Pace</th><th scope="col" className={styles.visuallyHidden}>Relative speed</th></tr></thead>
      <tbody>{splits.map((split) => {
        const isFastest = !split.isPartial && split.paceMinPerMile === fastest;
        const widthPct = Math.min(100, Math.round((1 / split.paceMinPerMile) / maxSpeed * 100));
        return <tr key={split.mile} data-split={split.mile} data-partial={split.isPartial ? 'true' : undefined} className={isFastest ? styles.splitRowFastest : undefined}>
          <td>{split.isPartial ? <>{(split.distanceMeters / 1609.344).toFixed(2)} mi<span className={styles.visuallyHidden}> (partial split)</span></> : String(split.mile)}</td>
          <td>{split.paceFormatted} {isFastest && <span className={styles.fastestTag}>Fastest</span>}</td>
          <td><div className={styles.splitBarTrack} aria-hidden="true"><div className={`${styles.splitBarFill} ${split.isPartial ? styles.splitBarPartial : ''}`} style={{ width: `${widthPct}%` }} /></div><span className={styles.visuallyHidden}>{widthPct}% of top speed</span></td>
        </tr>;
      })}</tbody>
    </table>
  </section>;
}
