import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

function useMinWidth(px: number) {
  const [ok, setOk] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${px}px)`);
    const fn = () => setOk(mq.matches);
    fn();
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [px]);
  return ok;
}

export type ThreeDMarqueeRow = ReactNode[];

export type ThreeDMarqueeProps = {
  /** Each array is one horizontal scrolling row (top to bottom). */
  rows: ThreeDMarqueeRow[];
  /** Seconds for one full loop (larger = slower). */
  durationSec?: number[];
  /** Second row scrolls opposite direction when true. */
  alternateDirection?: boolean;
  className?: string;
  /** Pause horizontal scroll on hover (desktop). */
  pauseOnHover?: boolean;
  /** Subtle tilt following pointer (desktop only). */
  parallaxTilt?: boolean;
  /** CSS perspective in px. */
  perspective?: number;
};

/**
 * Aceternity-style infinite marquee with 3D perspective.
 * Rows accept arbitrary React nodes (not only images).
 */
export function ThreeDMarquee({
  rows,
  durationSec,
  alternateDirection = true,
  className = '',
  pauseOnHover = true,
  parallaxTilt = true,
  perspective = 1100,
}: ThreeDMarqueeProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const desktop = useMinWidth(768);

  const onMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!parallaxTilt || !desktop || !rootRef.current) return;
      const r = rootRef.current.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      setTilt({ x: py * -4, y: px * 6 });
    },
    [parallaxTilt],
  );

  const onLeave = useCallback(() => {
    setTilt({ x: 0, y: 0 });
  }, []);

  const durations = useMemo(() => {
    return rows.map((_, i) => durationSec?.[i] ?? 42 + i * 8);
  }, [rows, durationSec]);

  return (
    <div
      ref={rootRef}
      className={`relative select-none ${className}`}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      style={{ perspective: `${perspective}px` }}
    >
      <div
        className="transform-gpu transition-transform duration-200 ease-out will-change-transform md:duration-300"
        style={{
          transform: desktop
            ? `rotateX(${4 + tilt.x}deg) rotateY(${tilt.y}deg)`
            : 'rotateX(4deg) rotateY(0deg)',
          transformStyle: 'preserve-3d',
        }}
      >
        <div className="flex flex-col gap-3 md:gap-4 [transform-style:preserve-3d]">
          {rows.map((cells, rowIndex) => (
            <MarqueeRow
              key={rowIndex}
              items={cells}
              reverse={alternateDirection && rowIndex % 2 === 1}
              durationSec={durations[rowIndex] ?? 45}
              pauseOnHover={pauseOnHover}
            />
          ))}
        </div>
      </div>
      {/* Edge fades */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-[#070b14] to-transparent md:w-24"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-[#070b14] to-transparent md:w-24"
        aria-hidden
      />
    </div>
  );
}

function MarqueeRow({
  items,
  reverse,
  durationSec,
  pauseOnHover,
}: {
  items: ReactNode[];
  reverse: boolean;
  durationSec: number;
  pauseOnHover: boolean;
}) {
  const content = (
    <div className="flex shrink-0 items-stretch gap-3 pr-3 md:gap-4 md:pr-4">
      {items.map((cell, i) => (
        <div
          key={i}
          className="flex shrink-0 [transform:translateZ(12px)]"
        >
          {cell}
        </div>
      ))}
    </div>
  );

  return (
    <div
      className={`relative overflow-hidden py-1 ${pauseOnHover ? 'group/marquee' : ''}`}
    >
      <div
        className={`marquee-animate flex w-max ${
          pauseOnHover ? 'group-hover/marquee:[animation-play-state:paused]' : ''
        }`}
        style={{
          animation: `marquee-scroll-fwd ${durationSec}s linear infinite`,
          animationDirection: reverse ? 'reverse' : 'normal',
        }}
      >
        {content}
        {content}
      </div>
    </div>
  );
}
