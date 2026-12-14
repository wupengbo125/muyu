'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Bookmark, ChevronDown, ChevronUp, Copy, EllipsisVertical, Pencil, Plus, RefreshCw, RotateCcw, Share2, Trash2 } from 'lucide-react';
import type { Practice } from '@/lib/practice-types';
import { clientTransport, TransportError } from '@/lib/client-transport';
import { loadSettings } from '@/lib/settings';
import { makePracticeEditor, PracticeEditor, type PracticeEditorDraft } from './PracticeEditor';
import { WishlistSection, WishlistSheets, type Wishlist } from './WishlistSheets';
import styles from './PracticePages.module.css';

export function durationLabel(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return hours > 0 ? `${hours} 时 ${minutes} 分` : `${minutes} 分`;
}

export function formatPracticeTarget(practice: Pick<Practice, 'target' | 'targetKind' | 'targetSeconds'>): string {
  return practice.targetKind === 'time'
    ? durationLabel(practice.targetSeconds || practice.target)
    : `${practice.target.toLocaleString()} 声`;
}

const visibilityLabels = { private: '私有', pending: '待审核', public: '已公开', rejected: '审核未通过' };

function practiceRequest<Result>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<Result> {
  return clientTransport.request<Result>(path, { method, body, signal, cache: 'no-store', authMode: 'silent' });
}

function timeZoneQuery(): string {
  return `?timeZone=${encodeURIComponent(loadSettings().timeZone)}`;
}

export function PracticeLibrary() {
  const router = useRouter();
  const [practices, setPractices] = useState<Practice[]>([]);
  const [wishlists, setWishlists] = useState<Wishlist[]>([]);
  const [activeList, setActiveList] = useState('all');
  const [listMenu, setListMenu] = useState<Wishlist | null>(null);
  const [listEditor, setListEditor] = useState<{ id?: string; name: string } | null>(null);
  const [adding, setAdding] = useState<Practice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [needsLogin, setNeedsLogin] = useState(false);
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [lastPracticeId, setLastPracticeId] = useState('');
  const [editor, setEditor] = useState<PracticeEditorDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<{ item: Practice; action: 'delete' | 'restart' | 'zero' } | null>(null);
  const [menu, setMenu] = useState<Practice | null>(null);
  const [foldOpen, setFoldOpen] = useState(false);
  const [allListsOpen, setAllListsOpen] = useState(false);
  const [listQuery, setListQuery] = useState('');

  function showError(failure: unknown) {
    setError(failure instanceof Error ? failure.message : '操作失败');
    setNeedsLogin(failure instanceof TransportError && failure.status === 401);
  }

  const loadedRef = useRef(false);
  useEffect(() => { if (loadedRef.current) clientTransport.writeCache('practices', { practices, wishlists }); }, [practices, wishlists]);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setNeedsLogin(false);
    const cached = clientTransport.readCache('practices') as { practices: Practice[]; wishlists: Wishlist[] } | null;
    if (cached) {
      setPractices(cached.practices);
      setWishlists(cached.wishlists);
      loadedRef.current = true;
      setLoading(false);
    } else {
      setLoading(true);
    }
    Promise.all([
      practiceRequest<Practice[]>(`/api/practices${timeZoneQuery()}`, 'GET', undefined, controller.signal),
      practiceRequest<Wishlist[]>('/api/wishlists', 'GET', undefined, controller.signal).catch(() => [] as Wishlist[]),
    ])
      .then(([owned, lists]) => {
        loadedRef.current = true;
        setWishlists(lists);
        setPractices(owned);
        const editId = new URLSearchParams(window.location.search).get('edit');
        const selected = owned.find((item) => item.id === editId);
        if (selected) setEditor(makePracticeEditor(selected));
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) showError(failure);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => { try { setLastPracticeId(window.localStorage.getItem('muyu:last-practice') ?? ''); } catch {} }, []);

  const modalOpen = Boolean(editor || menu || listMenu || adding || allListsOpen || listEditor || confirmation);
  useEffect(() => {
    if (!modalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || busy) return;
      if (confirmation) setConfirmation(null);
      else if (listEditor) setListEditor(null);
      else if (adding) setAdding(null);
      else if (allListsOpen) setAllListsOpen(false);
      else if (listMenu) setListMenu(null);
      else if (menu) setMenu(null);
      else if (editor) setEditor(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [modalOpen, busy, confirmation, listEditor, adding, allListsOpen, listMenu, menu, editor]);

  const activeListIds = activeList === 'all' ? null : new Set(wishlists.find((list) => list.id === activeList)?.practiceIds ?? []);
  const visible = activeListIds ? practices.filter((entry) => activeListIds.has(entry.id)) : practices;
  const foldDone = visible.filter((entry) => Boolean(entry.roundDone));
  const items = visible.filter((entry) => !entry.roundDone);
  const editingItem = editor?.id ? practices.find((entry) => entry.id === editor.id) : undefined;
  const menuIndex = menu ? practices.findIndex((entry) => entry.id === menu.id) : -1;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!editor || busy) return;
    const problem = !editor.name.trim() ? '名称不能为空'
      : editor.targetKind === 'count' && !(Number(editor.target) >= 1) ? '目标次数必须是大于 0 的整数'
      : editor.targetKind === 'time' && !(Number(editor.minutes) >= 1) ? '目标时长（分钟）必须大于 0'
      : !(Number(editor.idle) >= 1 && Number(editor.idle) <= 60) ? '超时（秒）要在 1 到 60 之间'
      : !(Number(editor.min) >= 1) ? `最少坚持（${editor.targetKind === 'count' ? '声' : '分钟'}）必须大于 0`
      : '';
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const body = {
        name: editor.name.trim(),
        description: editor.description.trim(),
        prompts: editor.prompts.map((prompt) => prompt.trim()).filter(Boolean),
        target: editor.targetKind === 'count' ? Math.round(Number(editor.target)) : Math.max(1, Math.round(Number(editor.target) || 10000)),
        targetKind: editor.targetKind,
        targetSeconds: editor.targetKind === 'time' ? Math.round(Number(editor.minutes) * 60) : 0,
        idleSeconds: Math.min(60, Math.max(1, Number(editor.idle) || 20)),
        minSeconds: editor.targetKind === 'count' ? Math.max(1, Math.round(Number(editor.min) || 100)) : Math.max(1, Math.round((Number(editor.min) || 5) * 60)),
      };
      const result = await practiceRequest<Practice>(editor.id ? `/api/practices/${encodeURIComponent(editor.id)}${timeZoneQuery()}` : '/api/practices', editor.id ? 'PATCH' : 'POST', body);
      setPractices((previous) => editor.id ? previous.map((item) => item.id === result.id ? result : item) : [...previous, result]);
      setEditor(null);
      setNotice(`已保存发愿 · ${visibilityLabels[result.visibility]}`);
      window.history.replaceState(null, '', '/practices');
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

  async function mutate(item: Practice, action: 'publish' | 'unpublish' | 'copy' | 'delete') {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const query = action === 'publish' || action === 'unpublish' ? timeZoneQuery() : '';
      const result = await practiceRequest<Practice>(`/api/practices/${encodeURIComponent(item.id)}${query}`, action === 'delete' ? 'DELETE' : 'POST', action === 'delete' ? undefined : { action });
      if (action === 'delete') {
        setPractices((previous) => previous.filter((entry) => entry.id !== item.id));
        setWishlists((previous) =>
          previous.map((list) =>
            list.practiceIds.includes(item.id)
              ? { ...list, practiceIds: list.practiceIds.filter((id) => id !== item.id) }
              : list,
          ),
        );
        if (editor?.id === item.id) setEditor(null);
        setNotice('已删除发愿');
      } else {
        setPractices((previous) => action === 'copy' ? [...previous, result] : previous.map((entry) => entry.id === result.id ? result : entry));
        if (action === 'copy') setEditor(makePracticeEditor(result));
        setNotice(action === 'copy' ? '已复制' : `${result.name} · ${visibilityLabels[result.visibility]}`);
        if (result.visibility === 'rejected') setError('审核未通过，修改内容后可重新提交。');
      }
      setConfirmation(null);
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

  async function restartRound(item: Practice) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await practiceRequest(`/api/practices/${encodeURIComponent(item.id)}`, 'POST', { action: 'restart' });
      setPractices((previous) => previous.map((entry) => entry.id === item.id ? { ...entry, roundDone: false, roundsDone: (entry.roundsDone ?? 0) + 1 } : entry));
      setNotice('已回到未完成，可以再念一次');
      setConfirmation(null);
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

  async function zeroPractice(item: Practice) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await practiceRequest(`/api/practices/${encodeURIComponent(item.id)}`, 'POST', { action: 'zero' });
      setPractices((previous) => previous.map((entry) => entry.id === item.id ? { ...entry, personal_total: 0, today_total: 0, roundDone: false, roundsDone: 0 } : entry));
      setNotice('已归零：今日与累计清零');
      setConfirmation(null);
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

  async function startPractice(practice: Practice) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      try { window.localStorage.setItem('muyu:last-practice', practice.id); } catch {}
      router.push(`/?counter=${encodeURIComponent(practice.id)}`);
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

  async function movePractice(item: Practice, direction: number) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await practiceRequest(`/api/practices/${encodeURIComponent(item.id)}`, 'POST', { action: direction < 0 ? 'up' : 'down' });
      setPractices((previous) => {
        const index = previous.findIndex((entry) => entry.id === item.id);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= previous.length) return previous;
        const next = [...previous];
        [next[index], next[target]] = [next[target], next[index]];
        return next;
      });
      setNotice(direction < 0 ? '已上移' : '已下移');
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

  async function share(item: Practice) {
    setError('');
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/discover/practices/${encodeURIComponent(item.id)}`);
      setNotice('分享链接已复制');
    } catch {
      setError('无法复制链接，请稍后重试。');
    }
  }

  async function saveList(event: React.FormEvent) {
    event.preventDefault();
    if (!listEditor || busy) return;
    const name = listEditor.name.trim();
    if (!name) { setError('愿单名称不能为空'); return; }
    setBusy(true);
    setError('');
    try {
      const saved = await practiceRequest<Wishlist>(listEditor.id ? `/api/wishlists/${encodeURIComponent(listEditor.id)}` : '/api/wishlists', listEditor.id ? 'PATCH' : 'POST', { name });
      setWishlists((previous) => listEditor.id ? previous.map((entry) => entry.id === saved.id ? saved : entry) : [...previous, saved]);
      setActiveList(saved.id);
      setNotice(listEditor.id ? '愿单已改名' : `已新建愿单「${name}」`);
      setListEditor(null);
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

  async function deleteList(id: string) {
    if (busy) return;
    setListMenu(null);
    setBusy(true);
    setError('');
    try {
      await practiceRequest(`/api/wishlists/${encodeURIComponent(id)}`, 'DELETE');
      setWishlists((previous) => previous.filter((entry) => entry.id !== id));
      if (activeList === id) setActiveList('all');
      setListEditor(null);
      setNotice('愿单已删除');
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

  async function toggleMembership(practice: Practice, listId: string) {
    if (busy) return;
    const list = wishlists.find((entry) => entry.id === listId);
    if (!list) return;
    const inside = list.practiceIds.includes(practice.id);
    const next = inside ? list.practiceIds.filter((id) => id !== practice.id) : [...list.practiceIds, practice.id];
    setBusy(true);
    setError('');
    try {
      const saved = await practiceRequest<Wishlist>(`/api/wishlists/${encodeURIComponent(listId)}`, 'PATCH', { practiceIds: next });
      setWishlists((previous) => previous.map((entry) => entry.id === listId ? saved : entry));
      setNotice(inside ? `已从「${list.name}」移出` : `已加入「${list.name}」`);
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

  const isRunning = (item: Practice) => item.id === lastPracticeId;
  const progressOf = (item: Practice) => {
    const target = item.targetKind === 'time' ? Math.max(1, item.targetSeconds) : Math.max(1, item.target);
    const done = (item.personal_total ?? 0) - (item.roundsDone ?? 0) * target;
    return Math.min(100, Math.max(0, (done / target) * 100));
  };

  const renderCard = (item: Practice) => (
    <li className={`${styles.contentRow} ${isRunning(item) ? styles.runningRow : ''}`} key={item.id}>
      <div className={styles.rowHeading}>
        <button type="button" className={styles.rowMain} disabled={busy} onClick={() => startPractice(item)}>
          <div className={styles.rowTitleLine}>
            <h2 className={styles.contentTitle}>{item.name}</h2>
            {item.visibility === 'public' && <span className={styles.publicBadge} title="已公开到发现" aria-label="已公开">P</span>}
          </div>
          <p className={`${styles.rowMeta} ${isRunning(item) ? styles.rowMetaRunning : ''}`}>
            {item.targetKind === 'time'
              ? `今日 ${durationLabel(item.today_total ?? 0)} · 累计 ${durationLabel(item.personal_total ?? 0)} · 目标 ${durationLabel(item.targetSeconds)}`
              : `今日 ${(item.today_total ?? 0).toLocaleString()} · 累计 ${(item.personal_total ?? 0).toLocaleString()} · 目标 ${item.target.toLocaleString()}`}
          </p>
        </button>
        <div className={styles.cardButtons}>
          <button type="button" className={styles.more} title={`${item.name} 的更多操作`} aria-label={`${item.name} 的更多操作`} aria-haspopup="dialog" aria-expanded={menu?.id === item.id} disabled={busy} onClick={() => { setMenu(item); setConfirmation(null); }}>
            <EllipsisVertical size={18} />
          </button>
        </div>
      </div>
      <div className={styles.rowProgress} data-done={item.roundDone ? 'true' : 'false'} aria-hidden="true">
        <i style={{ width: `${progressOf(item)}%` }} />
      </div>
    </li>
  );

  return (
    <main className={`page ${styles.root}`}>
      <header className="page-header">
        <div><p className="eyebrow">我的内容</p><h1 className="page-title">我的发愿</h1></div>
        <button type="button" className="icon-button bg-accent-soft text-accent" title="新增发愿" aria-label="新增发愿" disabled={loading || busy} onClick={() => { setEditor(makePracticeEditor()); setError(''); setConfirmation(null); }}>
          <Plus size={22} />
        </button>
      </header>
      {!loading && practices.length > 0 && (
        <p className={styles.summary}>
          <b>{practices.length}</b>个发愿 · 今日念 {practices.reduce((sum, item) => sum + (item.targetKind === 'count' ? (item.today_total ?? 0) : 0), 0).toLocaleString()} 声
        </p>
      )}

      <WishlistSection
        practicesCount={practices.length}
        wishlists={wishlists}
        activeList={activeList}
        busy={busy}
        onSelectList={setActiveList}
        onOpenAllLists={() => { setListQuery(''); setAllListsOpen(true); }}
        onOpenListMenu={setListMenu}
      />

      {error && (
        <div role="alert" className="error-message">
          {error}
          {needsLogin && <> <Link href="/login" className={styles.textLink}>登录</Link></>}
          <button type="button" className="icon-button" title="重新载入" aria-label="重新载入" disabled={busy} onClick={() => setRevision((value) => value + 1)}>
            <RefreshCw size={17} />
          </button>
        </div>
      )}
      <p className={styles.notice} role="status" aria-live="polite">{notice}</p>

      {editor && (
        <PracticeEditor
          editor={editor}
          editingItem={editingItem}
          busy={busy}
          error={error}
          onChange={setEditor}
          onSave={save}
          onClose={() => setEditor(null)}
          onTogglePublish={(item, action) => mutate(item, action)}
        />
      )}

      {confirmation && (
        <div className={styles.confirmOverlay} onClick={() => !busy && setConfirmation(null)}>
          <section className={styles.confirmation} role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()} aria-labelledby="confirmation-title">
            <h2 id="confirmation-title">
              {confirmation.action === 'delete' ? '删除' : confirmation.action === 'zero' ? '归零' : '再念一次'}「{confirmation.item.name}」？
            </h2>
            <p>
              {confirmation.action === 'delete' ? '发愿将被删除，无法恢复。'
                : confirmation.action === 'zero' ? '今日与累计都会清零，进度条从头开始。'
                : '回到未完成，可以重新念一轮；今日与累计不清零。'}
            </p>
            <div className={styles.actions}>
              <button type="button" disabled={busy} className="secondary-button" onClick={() => setConfirmation(null)}>取消</button>
              <button
                type="button"
                disabled={busy}
                className={confirmation.action === 'delete' ? 'danger-button' : 'primary-button'}
                onClick={() => confirmation.action === 'delete' ? mutate(confirmation.item, 'delete') : confirmation.action === 'zero' ? zeroPractice(confirmation.item) : restartRound(confirmation.item)}
              >
                {confirmation.action === 'delete' ? <Trash2 size={17} /> : <RotateCcw size={17} />}
                {busy ? '正在处理...' : confirmation.action === 'delete' ? '删除' : '确认'}
              </button>
            </div>
          </section>
        </div>
      )}

      {loading ? (
        <div role="status" aria-label="正在载入" className="skeleton-list">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton-card">
              <div className="skeleton-bar" style={{ width: '48%', height: 18 }} />
              <div className="skeleton-bar" style={{ width: '74%', height: 11 }} />
              <div className="skeleton-bar" style={{ width: '100%', height: 3 }} />
            </div>
          ))}
        </div>
      ) : items.length === 0 && foldDone.length === 0 && !error ? (
        <div className="empty-state">
          <p>{activeList === 'all' ? '暂无发愿' : '这个愿单里还没有发愿'}</p>
          <button className="secondary-button" type="button" onClick={() => setEditor(makePracticeEditor())}><Plus size={17} />新增发愿</button>
        </div>
      ) : (
        <ul className={styles.contentList}>{items.map(renderCard)}</ul>
      )}

      {!loading && foldDone.length > 0 && (
        <section className={styles.fold}>
          <button type="button" className={styles.foldHead} aria-expanded={foldOpen} onClick={() => setFoldOpen((value) => !value)}>
            <span>已完成 · {foldDone.length}</span>
            <span>{foldOpen ? '收起' : '展开'}{foldOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</span>
          </button>
          {foldOpen && <ul className={`${styles.contentList} ${styles.foldBody}`}>{foldDone.map(renderCard)}</ul>}
        </section>
      )}

      {menu && <div className={styles.scrim} onClick={() => setMenu(null)} />}
      {menu && (
        <div className={styles.sheet} role="dialog" aria-modal="true" aria-label={`${menu.name} 的更多操作`}>
          <div className={styles.sheetGrab} />
          <p className={styles.sheetK}>可以做什么</p>
          <h2 className={styles.sheetTitle}>{menu.name}</h2>
          <button type="button" className={styles.sheetRow} disabled={busy} onClick={() => { setEditor(makePracticeEditor(menu)); setMenu(null); }}><Pencil size={18} />编辑<span className={styles.sheetHint}>名称 · 目标 · 弹幕</span></button>
          <button type="button" className={styles.sheetRow} disabled={busy || menuIndex <= 0} onClick={() => { void movePractice(menu, -1); setMenu(null); }}><ArrowUp size={18} />上移<span className={styles.sheetHint}>往列表上面挪一位</span></button>
          <button type="button" className={styles.sheetRow} disabled={busy || menuIndex < 0 || menuIndex >= practices.length - 1} onClick={() => { void movePractice(menu, 1); setMenu(null); }}><ArrowDown size={18} />下移<span className={styles.sheetHint}>往列表下面挪一位</span></button>
          <button type="button" className={styles.sheetRow} disabled={busy} onClick={() => { mutate(menu, 'copy'); setMenu(null); }}><Copy size={18} />复制<span className={styles.sheetHint}>含弹幕与目标</span></button>
          {menu.visibility === 'public' && <button type="button" className={styles.sheetRow} disabled={busy} onClick={() => { share(menu); setMenu(null); }}><Share2 size={18} />复制分享链接</button>}
          <button type="button" className={styles.sheetRow} disabled={busy} onClick={() => { setAdding(menu); setMenu(null); }}><Bookmark size={18} />加入愿单<span className={styles.sheetHint}>可多选</span></button>
          {activeList !== 'all' && <button type="button" className={styles.sheetRow} disabled={busy} onClick={() => { const list = wishlists.find((entry) => entry.id === activeList); if (list) void toggleMembership(menu, list.id); setMenu(null); }}><Bookmark size={18} />移出当前愿单<span className={styles.sheetHint}>{wishlists.find((entry) => entry.id === activeList)?.name}</span></button>}
          {menu.roundDone && <button type="button" className={styles.sheetRow} disabled={busy} onClick={() => { setConfirmation({ item: menu, action: 'restart' }); setMenu(null); }}><RotateCcw size={18} />再念一次<span className={styles.sheetHint}>回到未完成</span></button>}
          <button type="button" className={styles.sheetRow} disabled={busy} onClick={() => { setConfirmation({ item: menu, action: 'zero' }); setMenu(null); }}><RotateCcw size={18} />归零<span className={styles.sheetHint}>今日与累计清零</span></button>
          <button type="button" className={`${styles.sheetRow} ${styles.sheetDanger}`} disabled={busy} onClick={() => { setConfirmation({ item: menu, action: 'delete' }); setMenu(null); }}><Trash2 size={18} />删除<span className={styles.sheetHint}>不可恢复</span></button>
          <button type="button" className={styles.sheetCancel} onClick={() => setMenu(null)}>取消</button>
        </div>
      )}

      <WishlistSheets
        practicesCount={practices.length}
        wishlists={wishlists}
        activeList={activeList}
        busy={busy}
        listMenu={listMenu}
        adding={adding}
        allListsOpen={allListsOpen}
        listQuery={listQuery}
        listEditor={listEditor}
        onCloseListMenu={() => setListMenu(null)}
        onEditList={(list) => { setListEditor({ id: list.id, name: list.name }); setListMenu(null); setError(''); }}
        onDeleteList={(id) => { void deleteList(id); }}
        onCloseAdding={() => setAdding(null)}
        onToggleMembership={(p, id) => { void toggleMembership(p, id); }}
        onCreateListFromAdding={() => { setAdding(null); setListEditor({ name: '' }); }}
        onCloseAllLists={() => setAllListsOpen(false)}
        onChangeListQuery={setListQuery}
        onSelectList={setActiveList}
        onCreateListFromAll={() => { setAllListsOpen(false); setListEditor({ name: '' }); setError(''); }}
        onChangeListEditor={setListEditor}
        onSaveList={saveList}
        onCloseListEditor={() => setListEditor(null)}
      />
    </main>
  );
}
