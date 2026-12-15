import { storageNamespace } from './brand';
import { SKIN_STORE_KEYS } from './skins/store';

export type ClearableStorage = Pick<Storage, 'removeItem' | 'key' | 'length'>;
export type AccountLoginStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

const ACCOUNT_KEYS = [
  `${storageNamespace}:cache:counters`,
  `${storageNamespace}:cache:journey`,
  `${storageNamespace}:cache:practices`,
  SKIN_STORE_KEYS.unlockSeen,
  SKIN_STORE_KEYS.activeSkin,
  `${storageNamespace}:journey-cleared`,
  `${storageNamespace}:selected-counter`,
  `${storageNamespace}:last-practice`,
  `${storageNamespace}:username`,
];

const ACCOUNT_PREFIXES = [
  `${storageNamespace}:pending-chant-reports:`,
  `${storageNamespace}:pending-chant-reports-rejected:`,
];

/**
 * 退出登录时清理当前账号在浏览器 localStorage 中的缓存、解锁水位线与待同步队列，
 * 避免切换账号后出现数据串号或通关/皮肤解锁弹窗失效。设备级偏好（主题、音效、时区等）保留。
 */
export function clearAccountLocalState(storage?: ClearableStorage | null): void {
  const store = storage === undefined ? (typeof window !== 'undefined' ? window.localStorage : null) : storage;
  if (!store) return;
  try {
    for (const key of ACCOUNT_KEYS) {
      store.removeItem(key);
    }
    const prefixed: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && ACCOUNT_PREFIXES.some((prefix) => k.startsWith(prefix))) {
        prefixed.push(k);
      }
    }
    for (const key of prefixed) {
      store.removeItem(key);
    }
  } catch {
    /* 隐私模式 / 存储不可用时忽略 */
  }
}

/**
 * 登录成功后同步本地账号标识：若浏览器里残留的是另一账号的数据则先清掉，
 * 同一账号因 session 过期重新登录时保留待同步队列。
 */
export function prepareAccountLocalStateForLogin(nextUsername: string, storage?: AccountLoginStorage | null): void {
  const store = storage === undefined ? (typeof window !== 'undefined' ? window.localStorage : null) : storage;
  if (!store) return;
  const trimmed = nextUsername.trim();
  const key = `${storageNamespace}:username`;
  try {
    const previous = store.getItem(key);
    if (previous !== null && previous !== trimmed) {
      clearAccountLocalState(store);
    }
    store.setItem(key, trimmed);
  } catch {
    /* 隐私模式 / 存储不可用时忽略 */
  }
}
