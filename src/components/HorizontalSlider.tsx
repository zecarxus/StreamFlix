import { type MouseEvent, type ReactNode, useRef } from 'react';

interface HorizontalSliderProps {
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}

/**
 * Arrow-free horizontal slider built for natural finger swiping on mobile
 * and smooth click-and-drag scrolling on desktop.
 */
export function HorizontalSlider({
  children,
  className = '',
  ariaLabel,
}: HorizontalSliderProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({ active: false, startX: 0, startScrollLeft: 0, moved: false });

  const handleMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = scrollerRef.current;
    if (!el) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.active) return;
    const el = scrollerRef.current;
    if (!el) return;
    const dx = e.clientX - state.startX;
    if (Math.abs(dx) > 6) state.moved = true;
    if (state.moved) {
      el.scrollLeft = state.startScrollLeft - dx;
    }
  };

  const handleMouseUp = () => {
    dragStateRef.current.active = false;
  };

  const handleClickCapture = (e: MouseEvent<HTMLDivElement>) => {
    if (dragStateRef.current.moved) {
      e.preventDefault();
      e.stopPropagation();
      dragStateRef.current.moved = false;
    }
  };

  return (
    <div
      ref={scrollerRef}
      aria-label={ariaLabel}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onClickCapture={handleClickCapture}
      className={`sv-scroll-x w-full min-w-0 cursor-grab active:cursor-grabbing ${className}`}
    >
      {children}
    </div>
  );
}
