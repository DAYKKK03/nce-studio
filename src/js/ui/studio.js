import {
  createElement,
  AudioLines,
  Cloud,
  Moon,
  Sun,
  BookOpen,
  Star,
  Layers,
  X,
  Check,
  ArrowRight,
  ChevronLeft,
  PanelLeft,
  Headphones,
  Keyboard,
  BookText,
  Eye,
  EyeOff,
  Repeat,
  Mic,
  Ear,
  Square,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  Volume2,
  CircleCheck,
  ChevronRight,
  ArrowLeft,
  Radio,
  Sparkles,
  Settings2,
  Copy,
  Send,
  Zap,
  ThumbsUp,
  RotateCw,
} from 'lucide';
import { prefer, state, studySnapshot, applyState, minutes } from '../utils/study-state.js';
import { config, sync, initSync, login, logout, syncNow } from '../utils/cloud-sync.js';

const icons = {
  AudioLines,
  Cloud,
  Moon,
  Sun,
  BookOpen,
  Star,
  Layers,
  X,
  Check,
  ArrowRight,
  ChevronLeft,
  PanelLeft,
  Headphones,
  Keyboard,
  BookText,
  Eye,
  EyeOff,
  Repeat,
  Mic,
  Ear,
  Square,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  Volume2,
  CircleCheck,
  ChevronRight,
  ArrowLeft,
  Radio,
  Sparkles,
  Settings2,
  Copy,
  Send,
  Zap,
  ThumbsUp,
  RotateCw,
};
export const $ = (selector, parent = document) => parent.querySelector(selector);
export const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
export function icon(name, size = 18) {
  const svg = createElement(icons[name]);
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('aria-hidden', 'true');
  return svg.outerHTML;
}
export const tool = (id, label, name, extra = '') =>
  `<button class="tool" id="${id}" aria-label="${label}" title="${label}" ${extra}>${icon(name)}</button>`;
let toastTimer;
export function hideToast() {
  clearTimeout(toastTimer);
  const el = $('.studio-toast');
  if (el) el.hidden = true;
}
export function toast(msg) {
  let el = $('.studio-toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'studio-toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3400);
}
export const brand = `<a class="studio-brand" href="index.html">${icon('AudioLines', 28)}NCE Studio</a>`;
export const syncButton = `<button class="sync-badge" data-sync aria-label="云同步设置"></button>`;
export const themeButton = tool('theme', '切换深色模式', 'Moon', 'data-theme-toggle');
export function tabs(current) {
  return `<nav class="studio-tabs" aria-label="主导航">${[
    ['index', 'BookOpen', '学习'],
    ['saved', 'Star', '难句本'],
    ['vocabulary', 'Layers', '词卡'],
  ]
    .map(
      ([path, name, label]) =>
        `<a href="${path}.html" ${current === path ? 'aria-current="page"' : ''}>${icon(name)}${label}</a>`
    )
    .join('')}</nav>`;
}
export const books = (selected) =>
  `<div class="segments books" aria-label="选择册数">${[1, 2, 3, 4].map((b) => `<button data-book="${b}" aria-pressed="${b === selected}">Book ${b}</button>`).join('')}</div>`;
export const goal = () => `今日 <b>${minutes()}</b> / 25 min`;
function renderStatus() {
  document
    .querySelectorAll('[data-sync]')
    .forEach(
      (el) =>
        (el.innerHTML = `${icon(sync.status.includes('已同步') ? 'CircleCheck' : 'Cloud', 15)}<span>${sync.status}</span>`)
    );
  const dialog = $('#sync-modal');
  if (!dialog) return;
  $('#sync-note').textContent = [sync.email, sync.status, sync.message].filter(Boolean).join(' · ');
  $('#cloud-fields').hidden = !!sync.email;
  $('#cloud-user').hidden = !sync.email;
}
function renderTheme() {
  const dark = state.preferences.theme === 'dark';
  document.documentElement.dataset.theme = state.preferences.theme;
  $('meta[name="theme-color"]').content = dark ? '#151413' : '#F7F6F2';
  document.querySelectorAll('[data-theme-toggle]').forEach((el) => {
    el.innerHTML = icon(dark ? 'Sun' : 'Moon', 19);
    el.title = dark ? '切换浅色模式' : '切换深色模式';
    el.setAttribute('aria-label', el.title);
  });
}
function modal() {
  if (!$('#sync-modal')) {
    document.body.insertAdjacentHTML(
      'beforeend',
      `<dialog id="sync-modal" class="studio" aria-labelledby="sync-title">
      <div class="row"><h2 id="sync-title">云同步设置</h2>${tool('close-sync', '关闭', 'X')}</div>
      <p id="sync-note" role="status"></p>
      <form id="cloud-fields">
        <label>Supabase URL<input required type="url" name="url" placeholder="https://…supabase.co"></label>
        <label>Anon Key<input required name="key" type="password" autocomplete="off" placeholder="公开密钥"></label>
        <label>邮箱<input required type="email" name="email" autocomplete="username"></label>
        <label>密码<input required type="password" name="password" autocomplete="current-password" minlength="6"></label>
        <div class="row"><button class="primary">登录并同步</button><button class="pill" value="signup">注册</button></div>
      </form>
      <div class="row" id="cloud-user"><button class="primary" id="sync-now">立即同步</button><button class="pill" id="logout">退出登录</button></div>
      <div class="backup"><strong>本地备份</strong>
      <div class="row"><button class="pill" id="export">导出 JSON</button><button class="pill" id="import">导入 JSON</button>
      <input id="backup" type="file" accept=".json,application/json" hidden></div></div>
    </dialog>`
    );
    const form = $('#cloud-fields');
    form.elements.url.value = config.url;
    form.elements.key.value = config.key;
    $('#close-sync').onclick = () => $('#sync-modal').close();
    form.onsubmit = async (e) => {
      e.preventDefault();
      const { url, key, email, password } = Object.fromEntries(new FormData(form));
      e.submitter.disabled = true;
      try {
        await login(url.trim(), key.trim(), email.trim(), password, e.submitter.value === 'signup');
        form.elements.password.value = '';
      } catch (err) {
        $('#sync-note').textContent = '连接失败 · ' + err.message;
      } finally {
        e.submitter.disabled = false;
      }
    };
    $('#sync-now').onclick = syncNow;
    $('#logout').onclick = logout;
    $('#export').onclick = () => {
      const a = document.createElement('a');
      a.download = 'nce-studio.json';
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(studySnapshot(), null, 2)], { type: 'application/json' })
      );
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $('#import').onclick = () => $('#backup').click();
    $('#backup').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const backup = JSON.parse(await file.text());
        if (!backup) throw new Error();
        applyState(backup, 'import');
        $('#sync-modal').close();
        toast('已合并学习记录');
      } catch {
        $('#sync-note').textContent = '无法导入，请选择 NCE Studio 的 JSON 备份。';
      }
      e.target.value = '';
    };
  }
  renderStatus();
  $('#sync-modal').showModal();
}
export function mount(current) {
  if (current) {
    document.body.insertAdjacentHTML(
      'afterbegin',
      `<header class="studio studio-header">${brand}${tabs(current)}
      <div class="inline">${syncButton}${themeButton}</div></header>`
    );
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-sync], [data-settings]')) modal();
    if (e.target.closest('[data-theme-toggle]'))
      prefer({ theme: state.preferences.theme === 'dark' ? 'light' : 'dark' });
  });
  window.addEventListener('sync-change', renderStatus);
  window.addEventListener('storage-full', () => toast('本机空间不足，未能保存，请先导出备份。'));
  window.addEventListener('study-change', (e) => {
    if (['preferences', 'import', 'remote', 'tab'].includes(e.detail)) renderTheme();
  });
  renderStatus();
  renderTheme();
  initSync();
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .register(import.meta.env.BASE_URL + 'sw.js')
      .catch(() => toast('离线缓存暂不可用'));
  }
}
