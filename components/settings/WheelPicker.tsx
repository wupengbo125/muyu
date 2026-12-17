'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

const ITEM_HEIGHT = 40;
const VISIBLE_ROWS = 5;
const PAD_ROWS = Math.floor(VISIBLE_ROWS / 2);

export function WheelPicker({
  values,
  value,
  onChange,
  formatLabel = (v) => String(v),
  ariaLabel,
}: {
  values: readonly number[];
  value: number;
  onChange: (next: number) => void;
  formatLabel?: (v: number) => string;
  ariaLabel: string;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const settleTimer = useRef<number | null>(null);
  const lastEmitted = useRef(value);
  const isUserScrolling = useRef(false);
  const [scrollIndex, setScrollIndex] = useState(() => Math.max(0, values.indexOf(value)));

  // 外部值变化（如初始从 localStorage 读取）时，同步滚动位置
  useEffect(() => {
    const idx = Math.max(0, values.indexOf(value));
    lastEmitted.current = value;
    setScrollIndex(idx);
    const el = scrollRef.current;
    if (!el || isUserScrolling.current) return;
    const targetTop = idx * ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - targetTop) > 1) {
      el.scrollTop = targetTop;
    }
  }, [value, values]);

  useEffect(() => {
    return () => {
      if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
    };
  }, []);

  const commitIndex = (idx: number) => {
    const clamped = Math.min(values.length - 1, Math.max(0, idx));
    const nextVal = values[clamped];
    if (nextVal !== lastEmitted.current) {
      lastEmitted.current = nextVal;
      onChange(nextVal);
    }
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    isUserScrolling.current = true;
    const rawIdx = el.scrollTop / ITEM_HEIGHT;
    setScrollIndex(rawIdx);
    const nearest = Math.round(rawIdx);
    if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => {
      settleTimer.current = null;
      isUserScrolling.current = false;
      commitIndex(nearest);
    }, 90);
  };

  const selectIndex = (idx: number) => {
    const clamped = Math.min(values.length - 1, Math.max(0, idx));
    const el = scrollRef.current;
    if (el) {
      el.scrollTo({ top: clamped * ITEM_HEIGHT, behavior: 'smooth' });
    }
    commitIndex(clamped);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIdx = Math.max(0, values.indexOf(value));
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      selectIndex(currentIdx - 1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      selectIndex(currentIdx + 1);
    }
  };

  return (
    <div
      className="wheel-picker"
      style={{ height: ITEM_HEIGHT * VISIBLE_ROWS }}
      role="listbox"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-activedescendant={`wheel-opt-${value}`}
      onKeyDown={handleKeyDown}
    >
      <div
        className="wheel-picker-band"
        style={{ height: ITEM_HEIGHT, top: ITEM_HEIGHT * PAD_ROWS }}
        aria-hidden="true"
      />
      <div className="wheel-picker-mask wheel-picker-mask-top" aria-hidden="true" />
      <div className="wheel-picker-mask wheel-picker-mask-bottom" aria-hidden="true" />
      <div
        ref={scrollRef}
        className="wheel-picker-track"
        style={{
          paddingTop: ITEM_HEIGHT * PAD_ROWS,
          paddingBottom: ITEM_HEIGHT * PAD_ROWS,
        }}
        onScroll={handleScroll}
      >
        {values.map((item, idx) => {
          const dist = Math.abs(scrollIndex - idx);
          const clamped = Math.min(3, dist);
          const opacity = Math.max(0.22, 1 - clamped * 0.28);
          const scale = Math.max(0.84, 1 - clamped * 0.055);
          const isSelected = Math.round(scrollIndex) === idx;
          return (
            <button
              key={item}
              id={`wheel-opt-${item}`}
              type="button"
              role="option"
              aria-selected={isSelected}
              className="wheel-picker-item"
              style={{
                height: ITEM_HEIGHT,
                opacity,
                transform: `scale(${scale})`,
              }}
              onClick={() => selectIndex(idx)}
            >
              {formatLabel(item)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
