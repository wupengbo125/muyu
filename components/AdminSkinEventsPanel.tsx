'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, Gift, Pencil, Plus, Trash2 } from 'lucide-react';
import { FISH_SKINS, isSkinUnlocked, type FishSkin, type FishSkinId } from '@/lib/fish-skins';
import { isSkinEventActive, type SkinEvent } from '@/lib/skin-events';
import { useSkin } from './SkinContext';

function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultRange(): { startsAt: string; endsAt: string } {
  const now = new Date();
  now.setSeconds(0, 0);
  const end = new Date(now.getTime() + 3 * 24 * 3600 * 1000);
  return {
    startsAt: toLocalInputValue(now.toISOString()),
    endsAt: toLocalInputValue(end.toISOString()),
  };
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function eventStatusLabel(ev: SkinEvent): { text: string; state: 'active' | 'upcoming' | 'ended' | 'disabled' } {
  if (!ev.enabled) return { text: '已停用', state: 'disabled' };
  const now = Date.now();
  if (isSkinEventActive(ev, now)) return { text: '进行中', state: 'active' };
  if (Date.parse(ev.startsAt) > now) return { text: '未开始', state: 'upcoming' };
  return { text: '已结束', state: 'ended' };
}

// 默认只展示需要西游关卡解锁的皮肤，方便管理员快速勾选活动限免款
const PROGRESSION_SKINS: readonly FishSkin[] = FISH_SKINS.filter((s) => !isSkinUnlocked(s, 0, 0));

export function AdminSkinEventsPanel({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle: () => void;
}) {
  const { refreshSkinEvents } = useSkin();
  const [events, setEvents] = useState<SkinEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [startsAt, setStartsAt] = useState(() => defaultRange().startsAt);
  const [endsAt, setEndsAt] = useState(() => defaultRange().endsAt);
  const [selectedSkins, setSelectedSkins] = useState<FishSkinId[]>([]);

  const loadEvents = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/skin-events', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error('读取活动列表失败');
      const data = (await res.json()) as { events?: SkinEvent[] };
      setEvents(Array.isArray(data.events) ? data.events : []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取活动列表失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadEvents();
  }, []);

  const resetForm = () => {
    const range = defaultRange();
    setEditingId(null);
    setTitle('');
    setStartsAt(range.startsAt);
    setEndsAt(range.endsAt);
    setSelectedSkins([]);
    setShowForm(false);
    setError(null);
  };

  const startCreate = () => {
    const range = defaultRange();
    setEditingId(null);
    setTitle('');
    setStartsAt(range.startsAt);
    setEndsAt(range.endsAt);
    setSelectedSkins([]);
    setShowForm(true);
    setError(null);
  };

  const startEdit = (ev: SkinEvent) => {
    setEditingId(ev.id);
    setTitle(ev.title);
    setStartsAt(toLocalInputValue(ev.startsAt));
    setEndsAt(toLocalInputValue(ev.endsAt));
    setSelectedSkins([...ev.skinIds]);
    setShowForm(true);
    setError(null);
  };

  const toggleSkin = (id: FishSkinId) => {
    setSelectedSkins((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const submitForm = async () => {
    const trimmed = title.trim();
    if (!trimmed) { setError('请填写活动名称，例如：佛诞节限免'); return; }
    if (selectedSkins.length === 0) { setError('请至少选择一款体验皮肤'); return; }
    const sDate = new Date(startsAt);
    const eDate = new Date(endsAt);
    if (!Number.isFinite(sDate.getTime()) || !Number.isFinite(eDate.getTime()) || eDate <= sDate) {
      setError('结束时间必须晚于开始时间');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const url = editingId ? `/api/admin/skin-events/${encodeURIComponent(editingId)}` : '/api/admin/skin-events';
      const method = editingId ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: trimmed,
          skinIds: selectedSkins,
          startsAt: sDate.toISOString(),
          endsAt: eDate.toISOString(),
          ...(editingId ? {} : { enabled: true }),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || '保存活动失败');
      resetForm();
      await loadEvents();
      await refreshSkinEvents();
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存活动失败');
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (ev: SkinEvent) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/skin-events/${encodeURIComponent(ev.id)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !ev.enabled }),
      });
      if (!res.ok) throw new Error('更新状态失败');
      await loadEvents();
      await refreshSkinEvents();
    } catch (e) {
      setError(e instanceof Error ? e.message : '更新状态失败');
    } finally {
      setSaving(false);
    }
  };

  const deleteEvent = async (ev: SkinEvent) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/skin-events/${encodeURIComponent(ev.id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!res.ok) throw new Error('删除活动失败');
      await loadEvents();
      await refreshSkinEvents();
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除活动失败');
    } finally {
      setSaving(false);
    }
  };

  const activeCount = events.filter((e) => isSkinEventActive(e)).length;

  return (
    <section className="mine-group" aria-label="管理员活动管理">
      <div className="mine-item">
        <button type="button" className="mine-row" aria-expanded={open} onClick={onToggle}>
          <Gift size={18} className="mine-row-icon" />
          <span className="mine-row-title">活动管理</span>
          <span className="mine-row-value">
            {activeCount > 0 ? `${activeCount} 个进行中` : '管理员'}
          </span>
          <ChevronDown size={17} className="mine-row-chevron" data-open={open} />
        </button>

        {open && (
          <div className="mine-panel admin-events-panel">
            <div className="admin-events-head">
              <span className="admin-events-hint">设置节庆限免活动，全员在活动期内可免费体验所选木鱼皮肤</span>
              {!showForm && (
                <button type="button" className="secondary-button admin-new-btn" onClick={startCreate}>
                  <Plus size={15} />新建活动
                </button>
              )}
            </div>

            {error && <p className="error-message" style={{ margin: '8px 0' }}>{error}</p>}

            {showForm && (
              <div className="admin-event-form">
                <label className="admin-field-label">
                  <span>活动名称</span>
                  <input
                    className="field"
                    placeholder="例如：佛诞节限免体验"
                    maxLength={60}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>

                <div className="admin-time-grid">
                  <label className="admin-field-label">
                    <span>开始时间</span>
                    <input
                      type="datetime-local"
                      className="field"
                      value={startsAt}
                      onChange={(e) => setStartsAt(e.target.value)}
                    />
                  </label>
                  <label className="admin-field-label">
                    <span>结束时间</span>
                    <input
                      type="datetime-local"
                      className="field"
                      value={endsAt}
                      onChange={(e) => setEndsAt(e.target.value)}
                    />
                  </label>
                </div>

                <div className="admin-skin-picker-head">
                  <span>选择限免体验皮肤（已选 {selectedSkins.length} 款）</span>
                  <div className="admin-skin-quick">
                    <button
                      type="button"
                      className="admin-link-btn"
                      onClick={() => setSelectedSkins(PROGRESSION_SKINS.map((s) => s.id as FishSkinId))}
                    >
                      全选限定款
                    </button>
                    <button
                      type="button"
                      className="admin-link-btn"
                      onClick={() => setSelectedSkins([])}
                    >
                      清空
                    </button>
                  </div>
                </div>

                <div className="admin-skin-picker">
                  {PROGRESSION_SKINS.map((skin) => {
                    const checked = selectedSkins.includes(skin.id as FishSkinId);
                    return (
                      <button
                        key={skin.id}
                        type="button"
                        className="admin-skin-chip"
                        aria-pressed={checked}
                        onClick={() => toggleSkin(skin.id as FishSkinId)}
                      >
                        <img src={skin.src} alt="" className="admin-skin-chip-img" loading="lazy" />
                        <span className="admin-skin-chip-name">{skin.name}</span>
                        <span className="admin-skin-chip-tier">{skin.tier}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="admin-form-actions">
                  <button type="button" className="primary-button" disabled={saving} onClick={() => void submitForm()}>
                    {saving ? '保存中…' : editingId ? '保存修改' : '发布活动'}
                  </button>
                  <button type="button" className="secondary-button" disabled={saving} onClick={resetForm}>
                    取消
                  </button>
                </div>
              </div>
            )}

            {loading && events.length === 0 ? (
              <p className="admin-events-empty">载入活动中…</p>
            ) : events.length === 0 ? (
              <p className="admin-events-empty">暂未创建活动，点击右上角「新建活动」即可开始。</p>
            ) : (
              <div className="admin-events-list">
                {events.map((ev) => {
                  const st = eventStatusLabel(ev);
                  const skinNames = ev.skinIds
                    .map((id) => FISH_SKINS.find((s) => s.id === id)?.name ?? id)
                    .slice(0, 4)
                    .join('、');
                  const extra = ev.skinIds.length > 4 ? ` 等 ${ev.skinIds.length} 款` : `（${ev.skinIds.length} 款）`;
                  return (
                    <div key={ev.id} className="admin-event-card">
                      <div className="admin-event-top">
                        <span className="admin-event-title">{ev.title}</span>
                        <span className="admin-event-badge" data-state={st.state}>{st.text}</span>
                      </div>
                      <p className="admin-event-meta">
                        {formatShortTime(ev.startsAt)} ~ {formatShortTime(ev.endsAt)}
                      </p>
                      <p className="admin-event-skins">{skinNames}{extra}</p>
                      <div className="admin-event-ops">
                        <button type="button" className="admin-op-btn" disabled={saving} onClick={() => void toggleEnabled(ev)}>
                          {ev.enabled ? '停用' : '启用'}
                        </button>
                        <button type="button" className="admin-op-btn" disabled={saving} onClick={() => startEdit(ev)}>
                          <Pencil size={13} />编辑
                        </button>
                        <button type="button" className="admin-op-btn admin-op-danger" disabled={saving} onClick={() => void deleteEvent(ev)}>
                          <Trash2 size={13} />删除
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
