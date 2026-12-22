import { useEffect, useMemo, useRef, useState } from 'react';
import { CELL_SIZE, COLUMNS, generatePattern, HEIGHT, judgePattern, resultMessage, WIDTH } from '@/lib/threshold-demo';
import styles from '@/styles/MachineVision.module.css';

export default function ThresholdDemo() {
  const [threshold, setThreshold] = useState(50);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pattern = useMemo(generatePattern, []);
  const results = useMemo(() => judgePattern(pattern, threshold), [pattern, threshold]);
  const message = resultMessage(results);

  useEffect(() => {
    const context = canvasRef.current?.getContext('2d');
    if (!context) return;
    const image = context.createImageData(WIDTH, HEIGHT);
    const data = image.data;
    for (let i = 0; i < pattern.length; i++) {
      const gray = pattern[i];
      const offset = i * 4;
      if (gray < threshold) {
        data[offset] = 15;
        data[offset + 1] = 95;
        data[offset + 2] = 99;
      } else {
        data[offset] = gray;
        data[offset + 1] = gray;
        data[offset + 2] = gray;
      }
      data[offset + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    results.forEach((result, index) => {
      context.strokeStyle = result === 'good' ? '#135c39' : result === 'flagged' ? '#a12323' : '#172f83';
      context.setLineDash(result === 'good' ? [] : result === 'flagged' ? [8, 4] : [2, 4]);
      context.lineWidth = 3;
      context.strokeRect((index % COLUMNS) * CELL_SIZE + 2, Math.floor(index / COLUMNS) * CELL_SIZE + 2, CELL_SIZE - 4, CELL_SIZE - 4);
    });
  }, [pattern, results, threshold]);

  return <figure id="threshold-demo" className={styles.demo}>
    <canvas ref={canvasRef} width={WIDTH} height={HEIGHT} role="img" aria-label="Illustrated sample cells classified by threshold" />
    <div className={styles.controls} data-demo-controls>
      <label htmlFor="threshold-slider">Threshold</label>
      <input id="threshold-slider" type="range" min="20" max="220" step="5" value={threshold} aria-valuetext={`${threshold}. ${message}`} onChange={event => setThreshold(Number(event.target.value))} />
      <output htmlFor="threshold-slider" aria-hidden="true">{threshold}</output>
      <p id="threshold-result">{message}</p>
      <ul id="threshold-legend" className={styles.legend} aria-label="Cell result legend">
        <li data-legend-state="good">Good</li>
        <li data-legend-state="flagged" className={styles.flagged}>Flagged as malformed</li>
        <li data-legend-state="missed" className={styles.missed}>No opening found</li>
      </ul>
    </div>
    <figcaption>I generated this pattern for illustration. It isn&apos;t real part geometry or data.</figcaption>
  </figure>;
}
