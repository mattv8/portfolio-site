import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { useFlipMachine } from '@/hooks/useFlipMachine';
import { getReadableTextColorForRgb, hexToRgbTuple, rgbToCss } from '@/lib/hex-math';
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
  wrapBackText?: boolean;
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
  roundedRadius = 0, title, backContent, wrapBackText, backgroundImage, backgroundColor, flipColor,
  loadState = 'idle', isLogo, isInvisible, isInertBackground, isSquared, squaredDimensions, squaredMode,
  squaredBackgroundColor, squaredContent, onActivate, onMidpointForward, onRetry, extraClassName,
  dataAttributes, buttonTitle, href, linkLabel }: HexTileProps) {
  const { phase, showBack, flipForward, flipBack, toggleOrActivate } = useFlipMachine({ durationMs: 500, onMidpointForward });
  const titleRef = useRef<HTMLSpanElement>(null);
  const backTextRef = useRef<HTMLParagraphElement>(null);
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
  const [titleSize, setTitleSize] = useState(slot.height * 0.15);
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
  useLayoutEffect(() => {
    const baseSize = slot.height * 0.15;
    const span = titleRef.current;
    if (!span) return;
    span.style.fontSize = `${baseSize}px`;
    const width = span.offsetWidth;
    const next = width > slot.width * 0.92 ? baseSize * slot.width * 0.92 / width : baseSize;
    span.style.fontSize = `${next}px`;
    setTitleSize(next);
  }, [title, slot.width, slot.height, isSquared]);

  useLayoutEffect(() => {
    const paragraph = backTextRef.current;
    if (!paragraph) return;
    paragraph.style.paddingBlock = '0px';
    paragraph.style.paddingBlock = `${Math.max(0, (slot.height - paragraph.offsetHeight) / 2)}px`;
  }, [backContent, wrapBackText, slot.width, slot.height, isSquared, showBack]);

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
      shell.style.transition = 'transform 500ms ease-in-out';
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
      ? 'left 500ms ease-in-out, top 500ms ease-in-out, width 500ms ease-in-out, translate 500ms ease-in-out'
      : isSquared && squaredMode === 'metric-morph'
        ? 'left 500ms ease-in-out, top 500ms ease-in-out, width 500ms ease-in-out, height 500ms ease-in-out, translate 500ms ease-in-out'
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
    transition: isSquared ? squaredMode === 'landing-instant' ? 'none' : 'all 500ms ease-in-out' : undefined,
  };
  const floatStyle = { width: (0.5 * slot.height) / Math.tan(Math.PI / 3), height: slot.height };
  const flipRgb = typeof flipColor === 'string' ? hexToRgbTuple(flipColor) : flipColor;
  const backTextColor = flipRgb ? getReadableTextColorForRgb(flipRgb) : 'white';
  const inner = <div className={`hex_inner${isSquared ? ' squared' : ''}`} style={innerStyle}>
    {fadingBg && !isSquared && <div key={fadingBg.key} className="hex_bg_fade" aria-hidden="true"
      style={{ backgroundImage: `url("${fadingBg.src}")` }} onAnimationEnd={() => setFadingBg(null)} />}
    <div className="inner-span">
      {isSquared ? squaredContent : <div className="inner-title"><span ref={titleRef} style={{ fontSize: titleSize, display: 'inline-block', width: 'max-content' }}>{title}</span></div>}
    </div>
  </div>;
  const back = !isLogo && !isSquared && <div className="hex_back" style={{ backgroundColor: flipColor ? rgbToCss(flipColor) : backgroundColor }}>
        <div className={`inner-text-flipped${wrapBackText ? '' : ' no-wrap'}`}
          style={{ visibility: showBack ? 'visible' : 'hidden', height: '100%', color: backTextColor, textShadow: backTextColor === 'black' ? 'none' : undefined,
            ...(!wrapBackText ? { display: 'flex', alignItems: 'center', justifyContent: 'center' } : {}) }}>
          {wrapBackText ? <><div className="hex-wrap-before" style={floatStyle} /><div className="hex-wrap-after" style={floatStyle} />
            <p ref={backTextRef} style={{ margin: 0 }}>{backContent}</p></> : backContent}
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
  return <div {...dataAttributes} id={id} className={['hex', radiusClass, phaseClass, loadState !== 'idle' && `hex-${loadState}`, extraClassName].filter(Boolean).join(' ')}
    aria-hidden={isInertBackground || undefined} style={outerStyle}>
    {isSquared ? <div ref={shellRef} className="hex_dialog_shell" style={{ width: '100%', height: '100%' }}>{inner}</div>
      : isInvisible ? inner : href ? <Link ref={linkRef} href={href} className="hex_link" aria-label={linkLabel} title={buttonTitle}
        tabIndex={isInertBackground ? -1 : undefined}
        style={{ width: '100%', height: '100%', display: 'inline-block', position: 'relative', pointerEvents: 'none', overflow: 'visible' }}
        {...interactionHandlers}
        onClick={(event) => {
          if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          let activate = false;
          toggleOrActivate(() => { activate = true; });
          if (!activate) event.preventDefault();
        }}>
        {tileBody}
      </Link> : <button ref={buttonRef} type="button" className="hex_button" title={buttonTitle}
        tabIndex={isInertBackground ? -1 : undefined}
        style={{ width: '100%', height: '100%' }}
        {...interactionHandlers}
        onClick={() => isLogo ? onActivate?.() : toggleOrActivate(onActivate)}>
        {tileBody}
      </button>}
    {loadState === 'error' && onRetry && !isSquared && !isInvisible &&
      <button type="button" style={{ position: 'absolute', left: '50%', top: '75%', translate: '-50% -50%', pointerEvents: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6 }}
        onClick={(event) => { event.stopPropagation(); onRetry(); }}><RotateCcw size={14} strokeWidth={2.25} aria-hidden="true" />Retry</button>}
  </div>;
}
