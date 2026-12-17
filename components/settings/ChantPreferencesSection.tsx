'use client';

import { useEffect, useState } from 'react';
import { Bell, ChevronDown, Globe, MessageSquare, Volume2 } from 'lucide-react';
import { FISH_SOUNDS, getFishSound, resolveFishSound, type FishSoundId } from '@/lib/fish-sounds';
import { playWoodFish, preloadWoodFishSound } from '@/lib/sound';
import {
  CAPTION_MAX_MS,
  CAPTION_MIN_MS,
  clampCaptionMs,
  defaultSettings,
  loadSettings,
  saveSettings,
  type Settings,
} from '@/lib/settings';

export type PrefKey = 'sound' | 'caption' | 'timezone';

export function ChantPreferencesSection({
  openKey,
  onToggle,
}: {
  openKey: string | null;
  onToggle: (key: PrefKey) => void;
}) {
  const [settings, setSettings] = useState<Settings>(defaultSettings());
  const [timeZoneInput, setTimeZoneInput] = useState('Asia/Shanghai');
  const [error, setError] = useState('');
  const [timeZoneSaved, setTimeZoneSaved] = useState(false);

  useEffect(() => {
    const loaded = loadSettings();
    setSettings(loaded);
    setTimeZoneInput(loaded.timeZone);
  }, []);

  const patch = (next: Partial<Settings>) => {
    const merged: Settings = {
      ...settings,
      ...next,
      captionMs: clampCaptionMs(next.captionMs ?? settings.captionMs),
      attentionEnabled: next.attentionEnabled ?? settings.attentionEnabled,
      soundVoice: resolveFishSound(next.soundVoice ?? settings.soundVoice),
    };
    setSettings(merged);
    saveSettings(merged);
    return merged;
  };

  const selectSound = (voice: FishSoundId) => {
    patch({ soundVoice: voice });
    playWoodFish(voice);
  };

  const saveTimeZone = () => {
    try {
      new Intl.DateTimeFormat('zh-CN', { timeZone: timeZoneInput.trim() });
      setTimeZoneSaved(timeZoneInput.trim() !== settings.timeZone);
      patch({ timeZone: timeZoneInput.trim() });
      setError('');
    } catch {
      setError('请输入有效时区，例如 Asia/Shanghai');
    }
  };

  const currentSound = getFishSound(settings.soundVoice);

  return (
    <section className="mine-group" aria-label="念诵偏好">
      <div className="mine-item">
        <button
          type="button"
          className="mine-row"
          aria-expanded={openKey === 'sound'}
          onClick={() => {
            const nextOpen = openKey !== 'sound';
            onToggle('sound');
            if (nextOpen) {
              for (const item of FISH_SOUNDS) preloadWoodFishSound(item.id);
            }
          }}
        >
          <Volume2 size={18} className="mine-row-icon" />
          <span className="mine-row-title">木鱼音色</span>
          <span className="mine-row-value">{currentSound.name}</span>
          <ChevronDown size={17} className="mine-row-chevron" data-open={openKey === 'sound'} />
        </button>
        {openKey === 'sound' && (
          <div className="mine-panel">
            <div className="sound-grid" role="group" aria-label="木鱼音色">
              {FISH_SOUNDS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="sound-option"
                  aria-pressed={settings.soundVoice === item.id}
                  onClick={() => selectSound(item.id)}
                >
                  <span className="sound-option-top">
                    <span className="sound-option-name">{item.name}</span>
                    <span className="sound-option-size">{item.size}</span>
                  </span>
                  <span className="sound-option-desc">{item.desc}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">点击即可试听并切换，均为真实木鱼不同木材与尺寸共鸣。</p>
          </div>
        )}
      </div>

      <div className="mine-item">
        <button type="button" className="mine-row" aria-expanded={openKey === 'caption'} onClick={() => onToggle('caption')}>
          <MessageSquare size={18} className="mine-row-icon" />
          <span className="mine-row-title">字幕停留</span>
          <span className="mine-row-value tabular-nums">{settings.captionMs / 1000} 秒</span>
          <ChevronDown size={17} className="mine-row-chevron" data-open={openKey === 'caption'} />
        </button>
        {openKey === 'caption' && (
          <div className="mine-panel">
            <input
              type="range"
              aria-label="字幕停留时间"
              min={CAPTION_MIN_MS}
              max={CAPTION_MAX_MS}
              step={100}
              value={settings.captionMs}
              onChange={(event) => patch({ captionMs: Number(event.target.value) })}
              className="h-8 w-full accent-[rgb(var(--c-accent))]"
            />
          </div>
        )}
      </div>

      <div className="mine-item">
        <button
          type="button"
          role="switch"
          aria-checked={settings.attentionEnabled}
          className="mine-row"
          onClick={() => patch({ attentionEnabled: !settings.attentionEnabled })}
        >
          <Bell size={18} className="mine-row-icon" />
          <span className="mine-row-title">
            <span>别走神提醒</span>
            <span className="mine-row-sub">50–100 秒随机出现小莲花</span>
          </span>
          <span className="mine-switch" data-checked={settings.attentionEnabled} aria-hidden="true">
            <i />
          </span>
        </button>
      </div>

      <div className="mine-item">
        <button type="button" className="mine-row" aria-expanded={openKey === 'timezone'} onClick={() => onToggle('timezone')}>
          <Globe size={18} className="mine-row-icon" />
          <span className="mine-row-title">每日计数时区</span>
          <span className="mine-row-value">{settings.timeZone}</span>
          <ChevronDown size={17} className="mine-row-chevron" data-open={openKey === 'timezone'} />
        </button>
        {openKey === 'timezone' && (
          <div className="mine-panel">
            <input
              type="text"
              aria-label="每日计数时区"
              value={timeZoneInput}
              onChange={(event) => { setTimeZoneInput(event.target.value); setTimeZoneSaved(false); }}
              onBlur={saveTimeZone}
              onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
              list="timezone-list"
              className="field"
            />
            <datalist id="timezone-list">
              <option value="Asia/Shanghai" />
              <option value="Asia/Tokyo" />
              <option value="UTC" />
              <option value="America/Los_Angeles" />
            </datalist>
            {error && <p className="error-message" role="alert">{error}</p>}
            {timeZoneSaved && !error && <p className="mt-2 text-xs text-muted" role="status">时区已保存</p>}
          </div>
        )}
      </div>
    </section>
  );
}
