import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { useFlipMachine } from '@/hooks/useFlipMachine';
import { HEX_BUTTON_CLASS, HEX_CLASS, HEX_DIALOG_SHELL_CLASS } from '@/lib/hex-dom';
import { getReadableTextColorForRgb, hexToRgbTuple, rgbToCss } from '@/lib/hex-math';
import { HEX_FLIP_DURATION_MS, HEX_MORPH_DURATION_MS } from '@/lib/ui-constants';
import type { HexLayoutSlot, RGBTuple, SquaredDimensions } from '@/types/hex';

const HOVER_LEAVE_GRACE_MS = 35;
const BACKGROUND_FADE_TIMEOUT_MS = 550;
const POSITION_EASING = 'cubic-bezier(0.37, 0, 0.63, 1)';

export interface HexTileProps {
  id: string;
  slot: HexLayoutSlot;
  spawnPoint?: { x: number; y: number };
  spawnReady?: boolean;
  offsetOverride?: { x: number; y: number };
  transitionDurationMs?: number;
  roundedRadius?: 10 | 5 | 0;
  title?: ReactNode;
  backContent?: ReactNode;
  backgroundImage?: string;
  backgroundColor?: string;
  flipColor?: RGBTuple | string;
  loadState?: 'idle' | 'loading' | 'loaded' | 'error';
  isLogo?: boolean;
  isInvisible?: boolean;
  isInertBackground?: boolean;
  isSquared?: boolean;
  squaredDimensions?: SquaredDimensions;
  squaredMode?: 'landing-instant' | 'metric-morph';
  squaredBackgroundColor?: string;
  squaredContent?: ReactNode;
  onActivate?: () => void;
  onMidpointForward?: () => void;
  onRetry?: () => void;
  extraClassName?: string;
  dataAttributes?: Record<string, string>;
  buttonTitle?: string;
  href?: string;
  linkLabel?: string;
}

export function HexTile({ id, slot, spawnPoint, spawnReady = true, offsetOverride, transitionDurationMs = 400,
  roundedRadius = 0, title, backContent, backgroundImage, backgroundColor, flipColor,
  loadState = 'idle', isLogo, isInvisible, isInertBackground, isSquared, squaredDimensions, squaredMode,
  squaredBackgroundColor, squaredContent, onActivate, onMidpointForward, onRetry, extraClassName,
  dataAttributes, buttonTitle, href, linkLabel }: HexTileProps) {
  const { phase, showBack, flipForward, flipBack, flipForwardOrActivate } = useFlipMachine({ durationMs: HEX_FLIP_DURATION_MS, onMidpointForward });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const lastSpreadRef = useRef({ x: 0, y: 0 });
  const wasMorphSquaredRef = useRef(isSquared);
  const wasFocusSquaredRef = useRef(isSquared);
  const restoringFocusRef = useRef(false);
  const leaveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const prevBgRef = useRef(backgroundImage);
  const nextKeyRef = useRef(0);
  const [fadingBg, setFadingBg] = useState<{ src: string; key: number } | null>(null);
  useLayoutEffect(() => {
    const previous = prevBgRef.current;
    prevBgRef.current = backgroundImage;
    if (previous && backgroundImage && previous !== backgroundImage && !isSquared) {
      setFadingBg({ src: previous, key: nextKeyRef.current++ });
      const timer = setTimeout(() => setFadingBg(null), BACKGROUND_FADE_TIMEOUT_MS);
      return () => clearTimeout(timer);
    }
    setFadingBg(null);
  }, [backgroundImage, isSquared]);
  useEffect(() => () => clearTimeout(leaveTimerRef.current), []);
  useEffect(() => {
    if (wasFocusSquaredRef.current && !isSquared) {
      flipBack();
      restoringFocusRef.current = true;
      (linkRef.current ?? buttonRef.current)?.focus();
      restoringFocusRef.current = false;
    }
    wasFocusSquaredRef.current = isSquared;
  }, [isSquared, flipBack]);

  const position = !spawnReady && spawnPoint ? spawnPoint : slot;
  const spread = spawnReady && offsetOverride ? { x: offsetOverride.x - slot.x, y: offsetOverride.y - slot.y } : { x: 0, y: 0 };
  useLayoutEffect(() => {
    if (!isSquared) lastSpreadRef.current = { x: spread.x, y: spread.y };
  }, [isSquared, spread.x, spread.y]);
  useLayoutEffect(() => {
    const wasSquaredBefore = wasMorphSquaredRef.current;
    wasMorphSquaredRef.current = isSquared;
    const shell = shellRef.current;
    const { x, y } = lastSpreadRef.current;
    if (!shell || !isSquared || wasSquaredBefore || squaredMode !== 'landing-instant' || (x === 0 && y === 0)) return;
    shell.style.transition = 'none';
    shell.style.transform = `translate(${-x}px, ${y}px)`;
    const frame = requestAnimationFrame(() => {
      shell.style.transition = `transform ${HEX_MORPH_DURATION_MS}ms ease-in-out`;
      shell.style.transform = 'translate(0px, 0px)';
    });
    return () => {
      cancelAnimationFrame(frame);
      shell.style.transition = '';
      shell.style.transform = '';
    };
  }, [isSquared, squaredMode]);
  const squared = isSquared ? squaredDimensions : undefined;
  const phaseClass = phase === 'flipping-forward' ? 'flipping' : phase === 'flipping-back' ? 'flip-back' : phase === 'flipped' ? 'flipped' : '';
  const radiusClass = roundedRadius === 10 ? 'rounded-10' : roundedRadius === 5 ? 'rounded-5' : 'hex-shadow';
  const outerStyle: CSSProperties = {
    left: squared ? '50%' : position.x,
    top: squared ? squared.top : position.y,
    width: squared ? squared.width : slot.width,
    height: squared ? squared.height : slot.height,
    translate: squared ? '-50%' : '0%',
    transform: isSquared ? 'perspective(800px) rotateY(180deg)' : undefined,
    zIndex: isSquared ? 10 : undefined,
    visibility: isInvisible ? 'hidden' : undefined,
    transition: isSquared && squaredMode === 'landing-instant'
      ? `left ${HEX_MORPH_DURATION_MS}ms ease-in-out, top ${HEX_MORPH_DURATION_MS}ms ease-in-out, width ${HEX_MORPH_DURATION_MS}ms ease-in-out, translate ${HEX_MORPH_DURATION_MS}ms ease-in-out`
      : isSquared && squaredMode === 'metric-morph'
        ? `left ${HEX_MORPH_DURATION_MS}ms ease-in-out, top ${HEX_MORPH_DURATION_MS}ms ease-in-out, width ${HEX_MORPH_DURATION_MS}ms ease-in-out, height ${HEX_MORPH_DURATION_MS}ms ease-in-out, translate ${HEX_MORPH_DURATION_MS}ms ease-in-out`
        : `left ${transitionDurationMs}ms ${POSITION_EASING}, top ${transitionDurationMs}ms ${POSITION_EASING}`,
  };
  const spreadStyle: CSSProperties = {
    transform: `translate(${spread.x}px, ${spread.y}px)`,
    transition: `transform ${transitionDurationMs}ms ${POSITION_EASING}`,
  };
  const innerStyle: CSSProperties = {
    width: '100%', height: '100%',
    backgroundImage: backgroundImage && !isSquared ? `url("${backgroundImage}")` : undefined,
    backgroundColor: isSquared ? squaredBackgroundColor ?? backgroundColor : backgroundColor,
    transition: isSquared ? squaredMode === 'landing-instant' ? 'none' : `all ${HEX_MORPH_DURATION_MS}ms ease-in-out` : undefined,
  };
  const flipRgb = typeof flipColor === 'string' ? hexToRgbTuple(flipColor) : flipColor;
  const backTextColor = flipRgb ? getReadableTextColorForRgb(flipRgb) : 'white';
  const inner = <div data-hex-face="front" className={`hex_inner${isSquared ? ' squared' : ''}`} style={innerStyle}>
    {fadingBg && !isSquared && <div key={fadingBg.key} className="hex_bg_fade" aria-hidden="true"
      style={{ backgroundImage: `url("${fadingBg.src}")` }} onAnimationEnd={() => setFadingBg(null)} />}
    <div className="inner-span">
      {isSquared ? squaredContent : <div className="inner-title"><span data-hex-text="title">{title}</span></div>}
    </div>
  </div>;
  const back = !isLogo && !isSquared && <div data-hex-face="back" className="hex_back" style={{ backgroundColor: flipColor ? rgbToCss(flipColor) : backgroundColor }}>
        <div className="inner-text-flipped"
          style={{ visibility: showBack ? 'visible' : 'hidden', color: backTextColor }}>
          <div data-hex-text="back" style={{ textShadow: backTextColor === 'black' ? 'none' : undefined }}>{backContent}</div>
        </div>
  </div>;
  const hitArea = <span className="hex_hit_area" aria-hidden="true" style={isInertBackground ? { pointerEvents: 'none' } : undefined} />;
  const tileBody = <>
    {/* The resting hit area stays put so the spread cannot slide the tile out from under the pointer. */}
    {hitArea}
    <div className="hex_spread" style={spreadStyle}>
      {hitArea}
      <div className="hex_flipper">{inner}{back}</div>
    </div>
  </>;
  const interactionHandlers = {
    onMouseEnter: () => { clearTimeout(leaveTimerRef.current); if (!isLogo && !isInertBackground) flipForward(); },
    onMouseLeave: () => { if (!isLogo && !isInertBackground) leaveTimerRef.current = setTimeout(flipBack, HOVER_LEAVE_GRACE_MS); },
    onFocus: () => { if (!isLogo && !isInertBackground && !restoringFocusRef.current) flipForward(); },
    onBlur: () => { clearTimeout(leaveTimerRef.current); if (!isLogo) flipBack(); },
  };
  return <div {...dataAttributes} id={id} className={[HEX_CLASS, radiusClass, phaseClass, loadState !== 'idle' && `hex-${loadState}`, extraClassName].filter(Boolean).join(' ')}
    aria-hidden={isInertBackground || undefined} style={outerStyle}>
    {isSquared ? <div ref={shellRef} data-hex-dialog-shell className={HEX_DIALOG_SHELL_CLASS} style={{ width: '100%', height: '100%' }}>{inner}</div>
      : isInvisible ? inner : href ? <Link ref={linkRef} href={href} className="hex_link" aria-label={linkLabel} title={buttonTitle}
        tabIndex={isInertBackground ? -1 : undefined}
        style={{ width: '100%', height: '100%', display: 'inline-block', position: 'relative', pointerEvents: 'none', overflow: 'visible' }}
        {...interactionHandlers}
        onClick={(event) => {
          if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          let activate = false;
          flipForwardOrActivate(() => { activate = true; });
          if (!activate) event.preventDefault();
        }}>
        {tileBody}
      </Link> : <button ref={buttonRef} type="button" className={HEX_BUTTON_CLASS} title={buttonTitle}
        tabIndex={isInertBackground ? -1 : undefined}
        style={{ width: '100%', height: '100%' }}
        {...interactionHandlers}
        onClick={() => isLogo ? onActivate?.() : flipForwardOrActivate(onActivate)}>
        {tileBody}
      </button>}
    {loadState === 'error' && onRetry && !isSquared && !isInvisible &&
      <button data-hex-retry type="button" style={{ position: 'absolute', left: '50%', top: '75%', translate: '-50% -50%', pointerEvents: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6 }}
        onClick={(event) => { event.stopPropagation(); onRetry(); }}><RotateCcw size={14} strokeWidth={2.25} aria-hidden="true" />Retry</button>}
  </div>;
}
