import { useCallback, useEffect, useRef, useState } from 'react';

export type FlipPhase = 'idle' | 'flipping-forward' | 'flipped' | 'flipping-back';
export interface FlipMachineOptions {
  durationMs?: number;
  onMidpointForward?: () => void;
  onMidpointBack?: () => void;
}

export function useFlipMachine(options: FlipMachineOptions = {}) {
  const { durationMs = 500, onMidpointForward, onMidpointBack } = options;
  const [phase, setPhase] = useState<FlipPhase>('idle');
  const [showBack, setShowBack] = useState(false);
  const intended = useRef(false);
  const shown = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const callbacks = useRef({ onMidpointForward, onMidpointBack });
  useEffect(() => {
    callbacks.current = { onMidpointForward, onMidpointBack };
  }, [onMidpointForward, onMidpointBack]);
  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);
  useEffect(() => clearTimers, [clearTimers]);
  const move = useCallback((forward: boolean) => {
    if (intended.current === forward) return;
    intended.current = forward;
    clearTimers();
    setPhase(forward ? 'flipping-forward' : 'flipping-back');
    if (shown.current !== forward) {
      timers.current.push(setTimeout(() => {
        shown.current = forward;
        setShowBack(forward);
        if (forward) callbacks.current.onMidpointForward?.();
        else callbacks.current.onMidpointBack?.();
      }, durationMs / 2));
    }
    timers.current.push(setTimeout(() => setPhase(forward ? 'flipped' : 'idle'), durationMs));
  }, [clearTimers, durationMs]);
  const flipForward = useCallback(() => move(true), [move]);
  const flipBack = useCallback(() => move(false), [move]);
  const flipForwardOrActivate = useCallback((onActivate?: () => void) => {
    if (intended.current && shown.current) onActivate?.();
    else flipForward();
  }, [flipForward]);
  return { phase, showBack, isFlipped: phase === 'flipped', flipForward, flipBack, flipForwardOrActivate };
}
