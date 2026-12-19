'use client';

import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { storageNamespace } from '@/lib/brand';
import { hm, journeyState } from '@/lib/journey';
import type { JourneyStats } from '@/lib/journey-stats';

export function ProfileSection({
  open,
  onToggle,
  journeyStats,
}: {
  open: boolean;
  onToggle: () => void;
  journeyStats: JourneyStats | null;
}) {
  const [username, setUsername] = useState('修行者');
  const [nameInput, setNameInput] = useState('修行者');
  const [nameSaved, setNameSaved] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`${storageNamespace}:username`);
      if (saved) {
        setUsername(saved);
        setNameInput(saved);
      }
    } catch {}
  }, []);

  const seconds = journeyStats?.seconds ?? 0;
  const jState = journeyState(seconds);
  const levelSummary = jState.round > 1
    ? `第 ${jState.round} 轮 · 第 ${jState.current.id} 关 ${jState.current.name}`
    : jState.roundCleared > 0
      ? `已过 ${jState.roundCleared} 关 · 第 ${jState.current.id} 关 ${jState.current.name}`
      : `第 ${jState.current.id} 关 · ${jState.current.name}`;

  return (
    <section className="mine-group" aria-label="个人信息">
      <div className="mine-item">
        <button
          type="button"
          className="mine-row mine-profile"
          aria-expanded={open}
          onClick={() => {
            setNameInput(username);
            setNameSaved(false);
            onToggle();
          }}
        >
          <span className="mine-avatar" aria-hidden="true">{username.slice(0, 1).toUpperCase()}</span>
          <span className="mine-row-title">
            <span className="flex items-center gap-1.5 font-medium">
              <span>{username}</span>
            </span>
            <span className="block text-xs text-muted mt-0.5">
              {journeyStats ? levelSummary : '点击修改昵称'}
            </span>
          </span>
          <ChevronDown size={17} className="mine-row-chevron" data-open={open} />
        </button>

        {open && (
          <div className="mine-panel">
            <label className="block text-xs text-muted mb-1.5" htmlFor="mine-username-input">修改昵称</label>
            <form
              className="field-row"
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = nameInput.trim() || '修行者';
                setUsername(trimmed);
                setNameInput(trimmed);
                try { localStorage.setItem(`${storageNamespace}:username`, trimmed); } catch {}
                setNameSaved(true);
              }}
            >
              <input
                id="mine-username-input"
                className="field"
                value={nameInput}
                maxLength={20}
                placeholder="输入你的法号或昵称"
                onChange={(e) => { setNameInput(e.target.value); setNameSaved(false); }}
              />
              <button type="submit" className="secondary-button">保存</button>
            </form>
            {nameSaved && <p className="text-xs text-muted mt-1.5">已保存昵称</p>}
            {journeyStats && (
              <p className="text-xs text-muted mt-2">
                累计修行 {hm(journeyStats.seconds)} · 第 {jState.round} 轮 {jState.roundCleared} / 40 关
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
