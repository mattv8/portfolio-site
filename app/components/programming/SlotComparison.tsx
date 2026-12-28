import { useEffect, useRef, useState } from 'react';
import { DEFAULT_STEP, formatTime, FRAME_HEIGHT, FRAME_WIDTH, SLOT_FRAMES, TIME_TICKS } from '@/lib/slot-frames';
import styles from '@/styles/Trace.module.css';

const LAST_STEP = SLOT_FRAMES.length - 1;

function loadStep(step: number, onFinished: () => void): HTMLImageElement[] {
  const { solid, slotted } = SLOT_FRAMES[step];
  const sources = [solid.src, slotted.src];
  let pending = sources.length;
  const finishFile = () => {
    pending -= 1;
    if (pending === 0) onFinished();
  };
  return sources.map(src => {
    const image = new Image();
    image.onload = finishFile;
    image.onerror = finishFile;
    image.src = src;
    return image;
  });
}

export default function SlotComparison() {
  const [chosenStep, setChosenStep] = useState(DEFAULT_STEP);
  const [shownStep, setShownStep] = useState(DEFAULT_STEP);
  const [finishedSteps, setFinishedSteps] = useState<ReadonlySet<number>>(new Set());
  // public/ is served with max-age=0, so only a live reference spares a request each time a step is shown.
  const loadedImages = useRef<HTMLImageElement[]>([]);

  if (shownStep !== chosenStep && finishedSteps.has(chosenStep)) setShownStep(chosenStep);

  useEffect(() => {
    loadedImages.current = SLOT_FRAMES.flatMap((_, step) => loadStep(step, () => {
      setFinishedSteps(finished => new Set(finished).add(step));
    }));
    return () => { loadedImages.current = []; };
  }, []);

  const { timeNs, solid, slotted } = SLOT_FRAMES[shownStep];

  return <figure id="slot-comparison">
    <div className={styles.boards}>
      <div data-board="solid">
        <strong>Solid plane</strong>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={solid.src} alt={solid.alt} width={FRAME_WIDTH} height={FRAME_HEIGHT} decoding="sync" />
      </div>
      <div data-board="slotted">
        <strong>Slot cut in the plane</strong>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={slotted.src} alt={slotted.alt} width={FRAME_WIDTH} height={FRAME_HEIGHT} decoding="sync" />
      </div>
    </div>
    <div className={styles.scale} data-scale="current-density"><span>0.3</span><span className={styles.scaleBar} /><span>58 A/mm²</span></div>
    <div className={styles.timeControl} data-time-control>
      <label htmlFor="slot-time-slider">Time after the load changes</label>
      <output htmlFor="slot-time-slider" aria-hidden="true">{formatTime(timeNs)}</output>
      <input id="slot-time-slider" type="range" min="0" max={LAST_STEP} step="1" value={chosenStep} aria-valuetext={formatTime(SLOT_FRAMES[chosenStep].timeNs)} onChange={event => setChosenStep(Number(event.target.value))} />
      <div className={styles.ticks} data-time-ticks aria-hidden="true">
        {TIME_TICKS.map(({ step, label }) => <span key={step} style={{ left: `${100 * step / LAST_STEP}%` }}>{label}</span>)}
      </div>
    </div>
    <figcaption>Return current in the ground plane, calculated and shown on a log scale. The dashed line is the trace on top of the board.</figcaption>
  </figure>;
}
