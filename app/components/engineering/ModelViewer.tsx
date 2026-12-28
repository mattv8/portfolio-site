import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { EngineeringProject } from '@/types/project';
import { createModelScene, type ModelControls } from './modelScene';
import styles from '@/styles/ProjectGallery.module.css';

type Model = NonNullable<EngineeringProject['models']>[number];
type ViewerProps = { projectTitle: string; models: Model[]; focusOnLoad: boolean; onShowPhotos: () => void };

type TouchPosition = { x: number; y: number; distance: number };
function touchPosition(touches: TouchList): TouchPosition {
  const first = touches[0];
  const second = touches[1];
  return second
    ? { x: (first.clientX + second.clientX) / 2, y: (first.clientY + second.clientY) / 2, distance: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY) }
    : { x: first.clientX, y: first.clientY, distance: 0 };
}

export default function ModelViewer({ projectTitle, models, focusOnLoad, onShowPhotos }: ViewerProps) {
  const [index, setIndex] = useState(0);
  const [separation, setSeparation] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [multipart, setMultipart] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controlsRef = useRef<ModelControls | null>(null);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const focusPending = useRef(focusOnLoad);
  const model = models[index];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const focusedAtStart = document.activeElement;
    const dispose = createModelScene({
      canvas,
      model,
      onReady(controls, canSeparate) {
        controlsRef.current = controls;
        setMultipart(canSeparate);
        setState('ready');
        if (focusPending.current && document.activeElement === focusedAtStart) canvas.focus();
        focusPending.current = false;
      },
      onError() { focusPending.current = false; setState('error'); },
    });
    return () => { controlsRef.current = null; dispose(); };
  }, [model]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let previousTouch: TouchPosition | null = null;
    let touchCount = 0;
    const wheel = (event: WheelEvent) => {
      if (!controlsRef.current || (!event.ctrlKey && !event.metaKey)) return;
      event.preventDefault();
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? canvas.clientHeight : 1;
      const pixels = Math.max(-120, Math.min(120, event.deltaY * unit));
      controlsRef.current.zoom(Math.exp(pixels * 0.0015));
    };
    const startTouch = (event: TouchEvent) => {
      touchCount = event.touches.length;
      previousTouch = touchCount ? touchPosition(event.touches) : null;
    };
    const moveTouch = (event: TouchEvent) => {
      if (!event.touches.length) return;
      const current = touchPosition(event.touches);
      if (previousTouch && touchCount === event.touches.length) {
        const dx = current.x - previousTouch.x;
        const dy = current.y - previousTouch.y;
        if (touchCount >= 2) {
          event.preventDefault();
          if (current.distance > 0 && previousTouch.distance > 0) controlsRef.current?.zoom(previousTouch.distance / current.distance);
          controlsRef.current?.rotate(-dx * 0.01, dy * 0.01);
        } else if (Math.abs(dx) > Math.abs(dy)) {
          controlsRef.current?.rotate(-dx * 0.01, 0);
        }
      }
      previousTouch = current;
      touchCount = event.touches.length;
    };
    canvas.addEventListener('wheel', wheel, { passive: false });
    canvas.addEventListener('touchstart', startTouch, { passive: true });
    canvas.addEventListener('touchmove', moveTouch, { passive: false });
    canvas.addEventListener('touchend', startTouch, { passive: true });
    canvas.addEventListener('touchcancel', startTouch, { passive: true });
    return () => {
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('touchstart', startTouch);
      canvas.removeEventListener('touchmove', moveTouch);
      canvas.removeEventListener('touchend', startTouch);
      canvas.removeEventListener('touchcancel', startTouch);
    };
  }, []);

  function reset() { controlsRef.current?.reset(); setSeparation(0); }
  function selectVariant(next: number) {
    if (next === index) return;
    focusPending.current = false;
    setState('loading');
    setMultipart(false);
    setSeparation(0);
    setIndex(next);
  }
  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    const step = Math.PI / 12;
    switch (event.key) {
      case 'ArrowLeft': controlsRef.current?.rotate(-step, 0); break;
      case 'ArrowRight': controlsRef.current?.rotate(step, 0); break;
      case 'ArrowUp': controlsRef.current?.rotate(0, step); break;
      case 'ArrowDown': controlsRef.current?.rotate(0, -step); break;
      case '+': case '=': controlsRef.current?.zoom(0.85); break;
      case '-': controlsRef.current?.zoom(1.18); break;
      case '0': case 'Home': reset(); break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
  }
  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (event.pointerType === 'touch' || !pointerRef.current) return;
    const { x, y } = pointerRef.current;
    controlsRef.current?.rotate((x - event.clientX) * 0.01, (event.clientY - y) * 0.01);
    pointerRef.current = { x: event.clientX, y: event.clientY };
  }
  const valueText = separation === 0 ? 'Assembled' : separation === 100 ? 'Fully separated' : `${separation}% separated`;

  return (
    <div data-model-panel>
      {models.length > 1 && (
        <div data-model-variants role="group" aria-label="Model variant" className={styles.segmented}>
          {models.map((item, i) => (
            <button key={item.src} data-model-variant={item.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')} type="button" aria-pressed={i === index} onClick={() => selectVariant(i)}>
              {item.label}
            </button>
          ))}
        </div>
      )}
      <div data-model-viewport className={styles.modelCanvas}>
        <canvas
          ref={canvasRef}
          data-model-viewer
          tabIndex={0}
          role="application"
          aria-roledescription="3D viewer"
          aria-label={`${projectTitle} ${model.label}, 3D model. Arrow keys rotate, plus and minus zoom, 0 resets.`}
          onKeyDown={onKeyDown}
          onPointerDown={(event) => {
            if (event.pointerType === 'touch' || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            pointerRef.current = { x: event.clientX, y: event.clientY };
          }}
          onPointerMove={onPointerMove}
          onPointerUp={() => { pointerRef.current = null; }}
          onPointerCancel={() => { pointerRef.current = null; }}
          onLostPointerCapture={() => { pointerRef.current = null; }}
        />
        {state !== 'ready' && (
          <div className={styles.modelStatus} role="status">
            {state === 'loading' ? 'Loading 3D model…' : <>The 3D model could not be loaded. <button type="button" onClick={onShowPhotos}>Show photos</button></>}
          </div>
        )}
      </div>
      {state === 'ready' && (
        <div data-model-controls className={styles.modelControls}>
          <button type="button" onClick={reset}>Reset view</button>
          <button type="button" onClick={() => controlsRef.current?.zoom(0.85)}>Zoom in</button>
          <button type="button" onClick={() => controlsRef.current?.zoom(1.18)}>Zoom out</button>
          {multipart && (
            <label>
              Separate parts
              <input data-model-explode type="range" min="0" max="100" step="5" value={separation} aria-valuetext={valueText}
                onChange={(event) => { const value = Number(event.target.value); setSeparation(value); controlsRef.current?.separate(value); }} />
            </label>
          )}
          <span>Drag to rotate · Ctrl/⌘+scroll or pinch to zoom</span>
        </div>
      )}
      <p className={styles.caption} aria-live="polite">{model.label}</p>
    </div>
  );
}
