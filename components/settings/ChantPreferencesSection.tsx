'use client';

import { useEffect, useState } from 'react';
import { Bell, ChevronDown, ChevronRight, Globe, MessageSquare, Repeat, Volume2 } from 'lucide-react';
import {
  ATTENTION_SOUNDS,
  getAttentionSound,
  resolveAttentionSound,
  type AttentionSoundId,
} from '@/lib/attention-sounds';
import { FISH_SOUNDS, getFishSound, resolveFishSound, type FishSoundId } from '@/lib/fish-sounds';
import {
  playAttentionChime,
  playWoodFish,
  preloadAttentionSound,
  preloadWoodFishSound,
} from '@/lib/sound';
import {
  AUTO_TAP_MAX_SECONDS,
  AUTO_TAP_MIN_SECONDS,
  CAPTION_MAX_MS,
  CAPTION_MIN_MS,
  clampAutoTapSeconds,
  clampCaptionMs,
  defaultSettings,
  loadSettings,
  saveSettings,
  type Settings,
} from '@/lib/settings';
import { WheelPicker } from './WheelPicker';

const AUTO_TAP_OPTIONS = Array.from(
  { length: AUTO_TAP_MAX_SECONDS - AUTO_TAP_MIN_SECONDS + 1 },
  (_, i) => AUTO_TAP_MIN_SECONDS + i,
);

export type PrefKey = 'sound' | 'caption' | 'attention' | 'timezone';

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
  const [autoTapSheetOpen, setAutoTapSheetOpen] = useState(false);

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
      attentionSound: resolveAttentionSound(next.attentionSound ?? settings.attentionSound),
      autoTapEnabled: next.autoTapEnabled ?? settings.autoTapEnabled,
      autoTapSeconds: clampAutoTapSeconds(next.autoTapSeconds ?? settings.autoTapSeconds),
    };
    setSettings(merged);
    saveSettings(merged);
    return merged;
  };

  const selectSound = (voice: FishSoundId) => {
    patch({ soundVoice: voice });
    playWoodFish(voice);
  };

  const selectAttentionSound = (sound: AttentionSoundId) => {
    patch({ attentionSound: sound });
    playAttentionChime(sound);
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
  const currentAttentionSound = getAttentionSound(settings.attentionSound);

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
          className="mine-row"
          aria-haspopup="dialog"
          aria-expanded={autoTapSheetOpen}
          onClick={() => setAutoTapSheetOpen(true)}
        >
          <Repeat size={18} className="mine-row-icon" />
          <span className="mine-row-title">自动敲击</span>
          <span className="mine-row-value tabular-nums">
            {settings.autoTapEnabled ? `每 ${settings.autoTapSeconds} 秒` : '已关闭'}
          </span>
          <ChevronRight size={17} className="mine-row-chevron" />
        </button>
      </div>

      <div className="mine-item">
        <button
          type="button"
          className="mine-row"
          aria-expanded={openKey === 'attention'}
          onClick={() => {
            const nextOpen = openKey !== 'attention';
            onToggle('attention');
            if (nextOpen) {
              for (const item of ATTENTION_SOUNDS) preloadAttentionSound(item.id);
            }
          }}
        >
          <Bell size={18} className="mine-row-icon" />
          <span className="mine-row-title">别走神提醒</span>
          <span className="mine-row-value">
            {settings.attentionEnabled ? currentAttentionSound.name : '已关闭'}
          </span>
          <ChevronDown size={17} className="mine-row-chevron" data-open={openKey === 'attention'} />
        </button>
        {openKey === 'attention' && (
          <div className="mine-panel">
            <button
              type="button"
              role="switch"
              aria-checked={settings.attentionEnabled}
              className="mine-subswitch"
              onClick={() => patch({ attentionEnabled: !settings.attentionEnabled })}
            >
              <span className="mine-row-title">
                <span>开启别走神提醒</span>
                <span className="mine-row-sub">50–100 秒随机出现小莲花</span>
              </span>
              <span className="mine-switch" data-checked={settings.attentionEnabled} aria-hidden="true">
                <i />
              </span>
            </button>
            <div className="sound-grid mt-3" role="group" aria-label="别走神提醒音效">
              {ATTENTION_SOUNDS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="sound-option"
                  aria-pressed={settings.attentionSound === item.id}
                  onClick={() => selectAttentionSound(item.id)}
                >
                  <span className="sound-option-top">
                    <span className="sound-option-name">{item.name}</span>
                    <span className="sound-option-size">{item.tag}</span>
                  </span>
                  <span className="sound-option-desc">{item.desc}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">点击即可试听并切换，木鱼静音时依然发声。</p>
          </div>
        )}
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
      {autoTapSheetOpen && (
        <>
          <div
            className="settings-sheet-scrim"
            aria-hidden="true"
            onClick={() => setAutoTapSheetOpen(false)}
          />
          <div
            className="settings-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="自动敲击设置"
          >
            <div className="settings-sheet-grab" aria-hidden="true" />
            <div className="settings-sheet-head">
              <h2 className="settings-sheet-title">自动敲击</h2>
              <button
                type="button"
                className="settings-sheet-done"
                onClick={() => setAutoTapSheetOpen(false)}
              >
                完成
              </button>
            </div>
            <div className="settings-sheet-body">
              <button
                type="button"
                role="switch"
                aria-checked={settings.autoTapEnabled}
                className="mine-subswitch"
                onClick={() => patch({ autoTapEnabled: !settings.autoTapEnabled })}
              >
                <span className="mine-row-title">
                  <span>开启自动敲击</span>
                  <span className="mine-row-sub">首页点一下木鱼开始，再点一下停止</span>
                </span>
                <span className="mine-switch" data-checked={settings.autoTapEnabled} aria-hidden="true">
                  <i />
                </span>
              </button>
              <p className="settings-sheet-label">敲击间隔</p>
              <WheelPicker
                values={AUTO_TAP_OPTIONS}
                value={settings.autoTapSeconds}
                onChange={(autoTapSeconds) => patch({ autoTapSeconds })}
                formatLabel={(s) => `${s} 秒`}
                ariaLabel="自动敲击间隔（2 到 10 秒）"
              />
            </div>
          </div>
        </>
      )}
    </section>
  );
}
