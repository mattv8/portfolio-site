import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { HEX_DIALOG_SHELL_SELECTOR, HEX_GRID_SELECTOR, HOME_HEX_LINK_SELECTOR } from '@/lib/hex-dom';

export interface SquaredModalPanelProps {
  id?: string;
  title?: ReactNode;
  ariaLabel?: string;
  headerBackground?: string;
  headerTextColor?: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  closeLabel?: string;
}

const FOCUSABLE_SELECTOR = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function trapTabFocus(event: KeyboardEvent, dialog: HTMLElement | null) {
  if (!dialog) return;
  const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
    .filter((element) => element.tabIndex >= 0);
  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  if (event.shiftKey) {
    if (!dialog.contains(active) || active === first) { event.preventDefault(); last.focus(); }
  } else if (!dialog.contains(active) || active === last) {
    event.preventDefault();
    first.focus();
  }
}

export function SquaredModalPanel({ id, title, ariaLabel, headerBackground, headerTextColor, onClose, children,
  className, closeLabel }: SquaredModalPanelProps) {
  const headingId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const pointerDownInsideRef = useRef(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  // Keep focus from scrolling the document to the tile's mid-animation position.
  useEffect(() => { closeRef.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
      else if (event.key === 'Tab') trapTabFocus(event, dialogRef.current);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
  useEffect(() => {
    const getShell = () => dialogRef.current?.closest(HEX_DIALOG_SHELL_SELECTOR) ?? dialogRef.current;
    const handleMouseDown = (event: MouseEvent) => {
      pointerDownInsideRef.current = Boolean(event.target instanceof Node && getShell()?.contains(event.target));
    };
    const handleClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest(HOME_HEX_LINK_SELECTOR)) {
        pointerDownInsideRef.current = false;
        return;
      }
      if (pointerDownInsideRef.current) {
        pointerDownInsideRef.current = false;
        return;
      }
      const shell = getShell();
      if (event.target instanceof Node && shell && !shell.contains(event.target)) {
        event.stopPropagation();
        if (event.target instanceof Element && event.target.closest(HEX_GRID_SELECTOR)) event.preventDefault();
        onCloseRef.current();
      }
    };
    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('click', handleClick, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('click', handleClick, true);
    };
  }, []);
  const closeButton = <button ref={closeRef} type="button" className="hex_dialog_close" aria-label={closeLabel || 'Close panel'} onClick={onClose}>
    <X size={20} strokeWidth={2.25} aria-hidden="true" focusable="false"
      style={!title && headerTextColor === 'white' ? { filter: 'drop-shadow(1px 1px 2px rgba(0, 0, 0, 0.6))' } : undefined} />
  </button>;
  return <div ref={dialogRef} id={id} className={className} role="dialog" aria-modal="true" aria-labelledby={title ? headingId : undefined} aria-label={title ? undefined : ariaLabel} style={{ transform: 'scaleX(-1)', position: 'relative', display: 'flex', flexDirection: 'column', height: '100%', overflow: title ? 'hidden' : 'auto', color: title ? undefined : headerTextColor }}>
    {title ? <><div data-dialog-header style={{ display: 'flex', flex: 'none', alignItems: 'center', background: headerBackground, color: headerTextColor }}>
      <h1 id={headingId} style={{ background: headerBackground, color: headerTextColor, flex: 1 }}>{title}</h1>
      {closeButton}
    </div><div className="hex_dialog_scroll" data-dialog-scroll tabIndex={0}>{children}</div></> : <><div data-dialog-close-rail className="hex_dialog_close_rail" style={{ color: headerTextColor }}>{closeButton}</div>
      <div className="hex_dialog_body" data-dialog-body>{children}</div></>}
  </div>;
}
