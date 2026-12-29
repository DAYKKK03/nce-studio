import { Storage } from './storage.js';
import { applyState, studySnapshot } from './study-state.js';

const CONFIG = 'nce.supabase';
export const config = Storage.get(CONFIG) || {
  url: import.meta.env.VITE_SUPABASE_URL || '',
  key: import.meta.env.VITE_SUPABASE_ANON_KEY || '',
};
let client, user, syncing, pending, timer;
export const sync = { status: '本地已存', email: '', message: '' };
function status(label, message = '') {
  Object.assign(sync, { status: label, message, email: user?.email || '' });
  window.dispatchEvent(new Event('sync-change'));
}
async function connect(url, key) {
  const origin = new URL(url);
  if (origin.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(origin.hostname))
    throw new Error('请填写 HTTPS 项目地址');
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(origin.origin, key, { auth: { detectSessionInUrl: false } });
}
export async function login(url, key, email, password, register) {
  const db = client && config.url === url && config.key === key ? client : await connect(url, key);
  const { data, error } = await db.auth[register ? 'signUp' : 'signInWithPassword']({
    email,
    password,
  });
  if (error) throw error;
  Object.assign(config, { url, key });
  Storage.set(CONFIG, config);
  client = db;
  if (!data.session) {
    status('本地已存', '请先在邮箱确认注册，再回来登录。');
    return;
  }
  user = data.user;
  await syncNow();
}
export async function logout() {
  clearTimeout(timer);
  const db = client;
  user = null;
  status('本地已存');
  await db?.auth.signOut({ scope: 'local' });
}
// Compare-and-swap the revision. A concurrent edit retries with the new row.
function samePayload(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => samePayload(a[k], b[k]));
}
async function exchange(db, id) {
  for (let attempt = 0; attempt < 4 && user?.id === id; attempt++) {
    const table = () => db.from('studio_state');
    const { data, error } = await table()
      .select('payload,revision')
      .eq('user_id', id)
      .maybeSingle();
    if (error) throw error;
    if (user?.id !== id) return;
    applyState(data?.payload);
    const payload = studySnapshot();
    if (samePayload(data?.payload, payload)) return;
    const write = data
      ? table()
          .update({ payload, revision: data.revision + 1, updated_at: new Date().toISOString() })
          .eq('user_id', id)
          .eq('revision', data.revision)
      : table().insert({ user_id: id, payload });
    const result = await write.select('revision');
    if (result.error && result.error.code !== '23505') throw result.error;
    if (result.data?.length) return;
  }
  throw new Error('云端记录正在更新，请稍后重试');
}
export async function syncNow() {
  clearTimeout(timer);
  timer = null;
  if (!user) return;
  if (syncing) {
    pending = true;
    return syncing;
  }
  if (!navigator.onLine) {
    status('待同步', '离线中，联网后自动同步。');
    return;
  }
  status('同步中');
  syncing = exchange(client, user.id)
    .then(() => {
      if (user) status('云同步 · 已同步');
    })
    .catch((e) => {
      if (user) status('待同步', '进度已保存在本机。' + e.message);
    })
    .finally(() => {
      syncing = null;
      if (pending) {
        pending = false;
        syncNow();
      }
    });
  return syncing;
}
export async function initSync() {
  if (!config.url || !config.key) return;
  try {
    client = await connect(config.url, config.key);
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    user = data.session?.user;
    if (user) await syncNow();
  } catch {
    status('本地已存', '暂时无法连接，请检查同步设置。');
  }
}
window.addEventListener('study-change', (e) => {
  if (!user || ['remote', 'tab'].includes(e.detail)) return;
  if (e.detail === 'agent') return syncNow();
  if (e.detail === 'time' && timer) return;
  clearTimeout(timer);
  timer = setTimeout(
    () => {
      timer = null;
      syncNow();
    },
    e.detail === 'time' ? 15000 : 900
  );
});
window.addEventListener('online', syncNow);
window.addEventListener('offline', () => {
  if (user) status('待同步');
});
document.addEventListener('visibilitychange', syncNow);
setInterval(() => {
  if (user && !document.hidden) syncNow();
}, 60000);
