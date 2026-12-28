import { reviewCard } from './ui/review-deck.js';
import { mountRadio } from './ui/commute-radio.js';
import { catalog, formatTime, keyOf, lessonUrl } from './data/catalog.js';
import { state, minutes } from './utils/study-state.js';
import { mount, $, esc, books, icon } from './ui/studio.js';

mount('index');
const root = $('main');
let list, selected;
function relative(stamp) {
  const elapsed = Math.max(0, Math.floor((Date.now() - Date.parse(stamp)) / 60000));
  return elapsed < 1
    ? '刚刚'
    : elapsed < 60
      ? elapsed + ' 分钟前'
      : elapsed < 1440
        ? Math.floor(elapsed / 60) + ' 小时前'
        : Math.floor(elapsed / 1440) + ' 天前';
}
function render() {
  if (!list) return;
  const session = state.last_session;
  const resume = list.find((l) => session && keyOf(l) === keyOf(session));
  const current = resume || list.find((l) => l.book === 1 && l.lessonId === 49);
  const book = selected || current.book;
  const lessons = list.filter((l) => l.book === book);
  const count = lessons.filter((l) => state.completed_lessons[keyOf(l)]).length;
  root.innerHTML = `<section class="resume surface">
    <div class="ring" style="--progress:${Math.min(100, minutes() * 4)}%"><div><small>今日</small><span><b>${minutes()}</b>/25</span><small>min</small></div></div>
    <div class="resume-info"><div class="kicker">BOOK ${current.book} · LESSON ${current.lessonId}</div>
    <h1>${resume ? `${relative(session.updatedAt)}在 ${esc(session.deviceLabel)} 学到第 ${session.sentenceIndex + 1} 句` : '从一段日常对话开始'}</h1></div>
    <a class="primary" href="${lessonUrl(current, session?.sentenceIndex || 0)}">${icon('Play', 16)} ${resume ? '继续' : '开始'} · L${current.lessonId} ${esc(current.title)}</a>
    </section>
    ${reviewCard()}
    <div class="row directory">${books(book)}<small>已学完 ${count} / ${lessons.length} 课</small></div>
    <div class="lesson-grid">${lessons
      .map((l) => {
        const key = keyOf(l),
          done = state.completed_lessons[key],
          active = key === keyOf(current);
        const idx = state.progress[key]?.sentenceIndex;
        return `<a class="lesson-link surface ${active ? 'current' : ''}" href="${lessonUrl(l, idx)}">
      <div class="row"><span class="lesson-no">L${String(l.lessonId).padStart(2, '0')}</span>
      ${done ? `<span class="done">${icon('CircleCheck', 15)} 已学完</span>` : `<small>${idx != null ? '第 ' + (idx + 1) + ' 句 · ' : ''}${formatTime(l.duration)}</small>`}</div>
      <strong>${esc(l.title)}</strong></a>`;
      })
      .join('')}</div>
    <footer><a href="guide.html">学习指导</a> · <a href="downloads.html">资源下载</a> · <a href="https://wxaiway.com/ipa/">国际音标</a></footer>`;
}
function readBook() {
  const b = Number(
    (new URLSearchParams(location.search).get('book') || location.hash.slice(1)).replace(
      /^nce/i,
      ''
    )
  );
  selected = [1, 2, 3, 4].includes(b) ? b : null;
  render();
}
root.onclick = (e) => {
  const btn = e.target.closest('[data-book]');
  if (!btn) return;
  history.pushState(null, '', 'book.html?book=' + btn.dataset.book);
  readBook();
};
window.onpopstate = readBook;
window.addEventListener('study-change', (e) => {
  if (e.detail !== 'time') render();
});
setInterval(() => {
  if (!document.hidden) render();
}, 60000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) render();
});
catalog()
  .then((data) => {
    list = data;
    mountRadio(list, {
      current: () => {
        const last = state.last_session;
        if (!selected || (last?.book ?? 1) === selected) return;
        return list.find((l) => l.book === selected);
      },
    });
    readBook();
  })
  .catch((e) => (root.textContent = e.message));
