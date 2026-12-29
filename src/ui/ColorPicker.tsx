import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { CHROME_GROUP_COLORS, type ChromeGroupColor } from '../shared/types';
import { useI18n } from './useI18n';

export const CHROME_COLOR_HEX: Record<ChromeGroupColor, string> = {
  grey: '#5f6368',
  blue: '#1a73e8',
  red: '#d93025',
  yellow: '#f9ab00',
  green: '#188038',
  pink: '#d01884',
  purple: '#a142f4',
  cyan: '#007b83',
  orange: '#fa903e',
};

const PALETTE_WIDTH = 106;
const PALETTE_HEIGHT = 106;
const VIEWPORT_EDGE = 8;
const TRIGGER_GAP = 8;

interface ColorPickerProps {
  value: ChromeGroupColor;
  onChange: (color: ChromeGroupColor) => void;
  ariaLabel?: string;
  showLabel?: boolean;
  compact?: boolean;
}

interface ColorPickerPaletteProps {
  value: ChromeGroupColor;
  onChange: (color: ChromeGroupColor) => void;
  className?: string;
  style?: CSSProperties;
}

export function ColorPickerPalette({
  value,
  onChange,
  className = '',
  style,
}: ColorPickerPaletteProps) {
  const { t } = useI18n();
  return (
    <div
      role="group"
      aria-label={t('color.choose')}
      style={style}
      className={`dropdown-content mt-2 grid w-max grid-cols-3 gap-2 rounded-box border border-base-300 bg-base-100 p-2 shadow-lg ${className}`}
    >
      {CHROME_GROUP_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          aria-label={color}
          title={color}
          aria-pressed={color === value}
          className={`h-6 w-6 shrink-0 cursor-pointer rounded-full border-2 transition-transform hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-base-content ${
            color === value
              ? 'border-base-content ring-2 ring-base-content ring-offset-2 ring-offset-base-100'
              : 'border-transparent'
          }`}
          style={{ backgroundColor: CHROME_COLOR_HEX[color] }}
          onClick={() => onChange(color)}
        />
      ))}
    </div>
  );
}

function palettePosition(trigger: HTMLButtonElement | null): { top: number; left: number } | null {
  if (!trigger || typeof window === 'undefined') return null;
  const rect = trigger.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0 && rect.top === 0 && rect.left === 0) return null;
  const flipAbove = rect.bottom + TRIGGER_GAP + PALETTE_HEIGHT > window.innerHeight;
  const top = flipAbove
    ? Math.max(VIEWPORT_EDGE, rect.top - PALETTE_HEIGHT - TRIGGER_GAP)
    : Math.max(VIEWPORT_EDGE, rect.bottom + TRIGGER_GAP);
  const maxLeft = Math.max(VIEWPORT_EDGE, window.innerWidth - PALETTE_WIDTH - VIEWPORT_EDGE);
  const left = Math.min(Math.max(VIEWPORT_EDGE, rect.left), maxLeft);
  return { top, left };
}

export function ColorPicker({
  value,
  onChange,
  ariaLabel,
  showLabel = false,
  compact = false,
}: ColorPickerProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const paletteRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setPosition(palettePosition(triggerRef.current));
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || paletteRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    const close = () => setOpen(false);
    const openedScrollX = window.scrollX;
    const openedScrollY = window.scrollY;
    const onScroll = (event: Event) => {
      // Ignore stale document scroll events from the click that opened the palette.
      if (
        event.target === document &&
        window.scrollX === openedScrollX &&
        window.scrollY === openedScrollY
      ) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const paletteNode = open ? (
    <div
      ref={paletteRef}
      className="dropdown dropdown-open"
      style={
        position
          ? { position: 'fixed', top: position.top, left: position.left, zIndex: 9999 }
          : undefined
      }
    >
      <ColorPickerPalette
        value={value}
        onChange={(color) => {
          onChange(color);
          setOpen(false);
        }}
        className={position ? '' : 'left-0'}
        style={position ? { position: 'static', marginTop: 0 } : undefined}
      />
    </div>
  ) : null;

  return (
    <div
      ref={rootRef}
      className={`dropdown dropdown-bottom dropdown-start ${open ? 'dropdown-open' : ''}`}
    >
      <button
        ref={triggerRef}
        type="button"
        className={compact ? 'btn btn-ghost btn-xs btn-square' : 'btn btn-outline btn-sm gap-2'}
        aria-label={ariaLabel ?? t('color.pickAria', { color: value })}
        aria-expanded={open}
        onClick={() =>
          setOpen((previous) => {
            const next = !previous;
            if (next) setPosition(palettePosition(triggerRef.current));
            return next;
          })
        }
      >
        <span
          className="inline-block h-4 w-4 rounded-full border border-base-300"
          style={{ backgroundColor: CHROME_COLOR_HEX[value] }}
          aria-hidden="true"
        />
        {compact ? null : (
          <>
            {showLabel ? <span className="text-xs capitalize">{value}</span> : null}
            <span aria-hidden="true" className="text-xs opacity-60">
              ▾
            </span>
          </>
        )}
      </button>
      {paletteNode && typeof document !== 'undefined'
        ? createPortal(paletteNode, document.body)
        : paletteNode}
    </div>
  );
}

export default ColorPicker;
