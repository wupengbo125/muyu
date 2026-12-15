'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, MoreVertical, Plus, Save, Trash2, X } from 'lucide-react';
import type { Practice } from '@/lib/practice-types';
import styles from './PracticePages.module.css';

export interface PracticeEditorDraft {
  id?: string;
  name: string;
  description: string;
  target: string;
  targetKind: 'count' | 'time';
  minutes: string;
  idle: string;
  min: string;
  prompts: string[];
}

export function makePracticeEditor(item?: Practice): PracticeEditorDraft {
  return {
    id: item?.id,
    name: item?.name ?? '',
    description: item?.description ?? '',
    target: item ? String(item.target) : '10000',
    targetKind: item ? (item.targetKind === 'time' ? 'time' : 'count') : 'time',
    minutes: item?.targetSeconds ? String(Math.round(item.targetSeconds / 60)) : '60',
    idle: String(item?.idleSeconds || 20),
    min: !item ? '5' : item.targetKind === 'time'
      ? String(Math.round((item.minSeconds || 300) / 60))
      : String(item.minSeconds || 100),
    prompts: item ? [...item.prompts] : [],
  };
}


function PromptTextarea({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(44, el.scrollHeight)}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      className={`field ${styles.promptField}`}
      value={value}
      onChange={(event) => onChange(event.target.value.replace(/\r?\n/g, ''))}
    />
  );
}

function moveEntry<Value>(entries: Value[], index: number, direction: number): Value[] {
  const next = [...entries];
  const [entry] = next.splice(index, 1);
  next.splice(index + direction, 0, entry);
  return next;
}

export function PracticeEditor({
  editor,
  editingItem,
  busy,
  error,
  onChange,
  onSave,
  onClose,
  onTogglePublish,
}: {
  editor: PracticeEditorDraft;
  editingItem?: Practice;
  busy: boolean;
  error: string;
  onChange: (next: PracticeEditorDraft) => void;
  onSave: (event: React.FormEvent) => void;
  onClose: () => void;
  onTogglePublish: (item: Practice, action: 'publish' | 'unpublish') => void;
}) {
  const [openPromptMenu, setOpenPromptMenu] = useState<number | null>(null);
  const menuContainerRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (openPromptMenu === null) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target as Node)) {
        setOpenPromptMenu(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopImmediatePropagation();
        setOpenPromptMenu(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, [openPromptMenu]);

  return (
    <>
      <div className={styles.scrim} onClick={() => !busy && onClose()} />
      <section className={styles.editor} role="dialog" aria-modal="true" aria-labelledby="editor-title">
        <div className={styles.sectionHeading}>
          <h2 id="editor-title">{editor.id ? '编辑' : '新增'}发愿</h2>
          <button type="button" className="icon-button" disabled={busy} title="关闭编辑" aria-label="关闭编辑" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {error && <p role="alert" className="error-message">{error}</p>}
        <form onSubmit={onSave}>
          <fieldset disabled={busy} className={styles.fields}>
            <label className={styles.label} htmlFor="practice-name">名称（必填）
              <input id="practice-name" className="field" required value={editor.name} onChange={(event) => onChange({ ...editor, name: event.target.value })} />
            </label>
            <label className={styles.label} htmlFor="practice-description">简介
              <textarea id="practice-description" className="field" rows={2} value={editor.description} onChange={(event) => onChange({ ...editor, description: event.target.value })} />
            </label>
            <div className={styles.typeRow} role="group" aria-label="目标类型">
              <button type="button" aria-pressed={editor.targetKind === 'time'} className={`${styles.typeButton} ${editor.targetKind === 'time' ? styles.typeActive : ''}`} onClick={() => onChange({ ...editor, targetKind: 'time', min: editor.min === '100' ? '5' : editor.min })}>时长</button>
              <button type="button" aria-pressed={editor.targetKind === 'count'} className={`${styles.typeButton} ${editor.targetKind === 'count' ? styles.typeActive : ''}`} onClick={() => onChange({ ...editor, targetKind: 'count', min: editor.min === '5' ? '100' : editor.min })}>次数</button>
            </div>
            {editor.targetKind === 'count' ? (
              <div className={styles.timeFields}>
                <label className={styles.label} htmlFor="practice-target">目标次数（必填）
                  <input id="practice-target" className="field" type="number" min="1" step="1" required inputMode="numeric" value={editor.target} onChange={(event) => onChange({ ...editor, target: event.target.value })} />
                </label>
                <label className={styles.label} htmlFor="practice-idle-count">超时（秒）
                  <input id="practice-idle-count" className="field" type="number" min="1" max="60" step="1" required inputMode="numeric" value={editor.idle} onChange={(event) => onChange({ ...editor, idle: event.target.value })} />
                </label>
                <label className={styles.label} htmlFor="practice-min-count">最少坚持（声）
                  <input id="practice-min-count" className="field" type="number" min="1" max="10000" step="1" required inputMode="numeric" value={editor.min} onChange={(event) => onChange({ ...editor, min: event.target.value })} />
                </label>
                <p className={styles.meta}>超过这么久没有敲击，就认为人不在，本次累计作废、停止计数；再敲一下重新开始。本地攒满「最少坚持」之后，每满这么多声才上报一次；没攒满就离开，本地数据直接作废。</p>
              </div>
            ) : (
              <div className={styles.timeFields}>
                <label className={styles.label} htmlFor="practice-minutes">目标时长（分钟）
                  <input id="practice-minutes" className="field" type="number" min="1" max="10080" step="1" required inputMode="numeric" value={editor.minutes} onChange={(event) => onChange({ ...editor, minutes: event.target.value })} />
                </label>
                <label className={styles.label} htmlFor="practice-idle">超时时长（秒）
                  <input id="practice-idle" className="field" type="number" min="1" max="60" step="1" required inputMode="numeric" value={editor.idle} onChange={(event) => onChange({ ...editor, idle: event.target.value })} />
                </label>
                <label className={styles.label} htmlFor="practice-min">最少坚持（分钟）
                  <input id="practice-min" className="field" type="number" min="1" max="600" step="1" inputMode="numeric" value={editor.min} onChange={(event) => onChange({ ...editor, min: event.target.value })} />
                </label>
                <p className={styles.meta}>超过这么久没有敲击，就认为人不在，本次累计作废、停止计时；再敲一下重新开始。本地攒满「最少坚持」之后，每满一分钟才上报一次；没攒满就离开，本地数据直接作废。</p>
              </div>
            )}
            <div>
              <div className={styles.sectionHeading}><h3>弹幕</h3></div>
              <ol ref={menuContainerRef} className={styles.editList}>
                {editor.prompts.map((prompt, index) => (
                  <li key={index} className={styles.editRow}>
                    <label className={styles.grow}>
                      <span className={styles.srOnly}>弹幕 {index + 1}</span>
                      <PromptTextarea value={prompt} onChange={(next) => onChange({ ...editor, prompts: editor.prompts.map((value, position) => position === index ? next : value) })} />
                    </label>
                    <div className={styles.promptMenuWrap}>
                      <button
                        type="button"
                        className={`icon-button ${styles.promptMenuTrigger}`}
                        title={`弹幕 ${index + 1} 更多操作`}
                        aria-label={`弹幕 ${index + 1} 更多操作`}
                        aria-haspopup="menu"
                        aria-expanded={openPromptMenu === index}
                        onClick={() => setOpenPromptMenu((current) => current === index ? null : index)}
                      >
                        <MoreVertical size={18} />
                      </button>
                      {openPromptMenu === index && (
                        <div className={styles.promptMenu} role="menu" aria-label={`弹幕 ${index + 1} 操作`}>
                          <button
                            type="button"
                            role="menuitem"
                            className={styles.promptMenuItem}
                            disabled={index === 0}
                            onClick={() => { onChange({ ...editor, prompts: moveEntry(editor.prompts, index, -1) }); setOpenPromptMenu(null); }}
                          >
                            <ArrowUp size={15} />上移
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className={styles.promptMenuItem}
                            disabled={index === editor.prompts.length - 1}
                            onClick={() => { onChange({ ...editor, prompts: moveEntry(editor.prompts, index, 1) }); setOpenPromptMenu(null); }}
                          >
                            <ArrowDown size={15} />下移
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className={`${styles.promptMenuItem} ${styles.promptMenuDanger}`}
                            onClick={() => { onChange({ ...editor, prompts: editor.prompts.filter((_, position) => position !== index) }); setOpenPromptMenu(null); }}
                          >
                            <Trash2 size={15} />删除
                          </button>
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
              <button type="button" className="secondary-button" disabled={busy || editor.prompts.length >= 100} onClick={() => onChange({ ...editor, prompts: [...editor.prompts, ''] })}>
                <Plus size={16} />添加弹幕
              </button>
            </div>
            {editingItem && (
              <div className={styles.pubRow}>
                <div className={styles.grow}>
                  <p className={styles.pubTitle}>公开到发现</p>
                  <p className={styles.meta}>
                    {editingItem.visibility === 'rejected' ? '上次审核未通过，改完再打开这里重新送审'
                      : editingItem.visibility === 'pending' ? '正在审核，关掉就是撤回'
                      : editingItem.visibility === 'public' ? '同修能在发现页看到这一页'
                      : '打开后送审，通过就在发现页出现'}
                  </p>
                </div>
                <button
                  type="button"
                  className={styles.switch}
                  data-status={editingItem.visibility}
                  role="switch"
                  aria-checked={editingItem.visibility === 'public' || editingItem.visibility === 'pending'}
                  aria-label={`${editingItem.name} 是否公开到发现`}
                  disabled={busy}
                  onClick={() => onTogglePublish(editingItem, editingItem.visibility === 'public' || editingItem.visibility === 'pending' ? 'unpublish' : 'publish')}
                >
                  <i />
                </button>
              </div>
            )}
            <div className={styles.actions}>
              <button type="submit" className="primary-button" disabled={!editor.name.trim()}>
                <Save size={18} />{busy ? '正在保存...' : '保存'}
              </button>
              <button type="button" className="secondary-button" onClick={onClose}>取消</button>
            </div>
          </fieldset>
        </form>
      </section>
    </>
  );
}
