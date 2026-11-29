import React, { useRef, useEffect, useState } from 'react';

interface TickerItem {
  label: string;
  value: string;
  trend?: 'up' | 'down' | 'neutral';
  color?: string;
}

const DEFAULT_ITEMS: TickerItem[] = [
  { label: 'Projects Active', value: '247', trend: 'up', color: '#21C8D8' },
  { label: 'Scans Processed', value: '1,834', trend: 'up', color: '#6577FF' },
  { label: 'Deviations Detected', value: '12,456', trend: 'up', color: '#F05252' },
  { label: 'Critical Issues', value: '342', trend: 'down', color: '#F05252' },
  { label: 'Resolved This Month', value: '1,203', trend: 'up', color: '#20B981' },
  { label: 'Avg. Detection Accuracy', value: '94.7%', trend: 'up', color: '#21C8D8' },
  { label: 'Construction Sites Monitored', value: '89', trend: 'up', color: '#6577FF' },
  { label: 'Reports Generated', value: '2,156', trend: 'up', color: '#8B5CF6' },
];

export default function TickerStrip({
  items = DEFAULT_ITEMS,
  speed = 30,
  paused = false,
  className = '',
}: {
  items?: TickerItem[];
  speed?: number;
  paused?: boolean;
  className?: string;
}) {
  const [width, setWidth] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (containerRef.current && contentRef.current) {
      setWidth(contentRef.current.scrollWidth);
    }
  }, []);

  useEffect(() => {
    if (paused) return;

    let animationId: number;
    let lastTime = 0;
    let position = 0;

    const animate = (time: number) => {
      if (!lastTime) lastTime = time;
      const delta = (time - lastTime) / 1000;
      lastTime = time;

      position -= speed * delta;

      if (contentRef.current && Math.abs(position) >= width / 2) {
        position += width / 2;
      }

      if (contentRef.current) {
        contentRef.current.style.transform = `translateX(${position}px)`;
      }

      animationId = requestAnimationFrame(animate);
    };

    animationId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationId);
  }, [paused, speed, width]);

  const duplicatedItems = [...items, ...items];

  return (
    <div
      ref={containerRef}
      className={`overflow-hidden relative ${className}`}
      onMouseEnter={() => {}}
      onMouseLeave={() => {}}
    >
      <div
        ref={contentRef}
        className="flex whitespace-nowrap will-change-transform"
        style={{ width: 'max-content' }}
      >
        {duplicatedItems.map((item, index) => (
          <div
            key={index}
            className="flex items-center gap-3 px-6 py-3 min-w-[280px] bg-bg-card/50 backdrop-blur-xl border border-border-subtle/50 rounded-xl"
          >
            <div
              className="w-2 h-2 rounded-full flex-shrink-0"
              style={{ backgroundColor: item.color }}
            />
            <span className="font-mono text-sm font-medium text-text-primary">
              {item.label}
            </span>
            <span className="font-display font-bold text-lg text-text-primary ml-auto">
              {item.value}
            </span>
            <span
              className={`flex items-center gap-1 text-xs font-semibold ${
                item.trend === 'up'
                  ? 'text-[rgb(var(--severity-success))]'
                  : item.trend === 'down'
                  ? 'text-[rgb(var(--severity-critical))]'
                  : 'text-text-muted'
              }`}
            >
              {item.trend === 'up' && '↑'}
              {item.trend === 'down' && '↓'}
              {item.trend === 'neutral' && '—'}
            </span>
          </div>
        ))}
      </div>
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `
            linear-gradient(to right, rgb(var(--bg-primary)), transparent 15%),
            linear-gradient(to left, rgb(var(--bg-primary)), transparent 15%)
          `,
        }}
      />
    </div>
  );
}