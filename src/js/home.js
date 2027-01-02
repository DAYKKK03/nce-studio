import { reviewCard, reviewCount } from './ui/review-deck.js';
import { mountRadio } from './ui/commute-radio.js';
import { catalog, formatTime, keyOf, lessonUrl } from './data/catalog.js';
import { currentPlan, nextLesson } from './utils/study-plan.js';
import { agentModal } from './ui/agent-modal.js';
import { state, minutes, dueItems } from './utils/study-state.js';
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
function coachSummary(coachNote, nextAction) {
  if (!coachNote && !nextAction) return '';
  const label = '🧭 教练评语';
  const message = `${esc(coachNote)}${nextAction ? `<p>${esc(nextAction)}</p>` : ''}`;
  return coachNote.length + nextAction.length > 96
    ? `<details class="coach-note"><summary>${label} · 展开查看</summary>${message}</details>`
    : `<div class="coach-note"><strong>${label}</strong> ${message}</div>`;
}
function stageCard(plan, current) {
  const { stageTitle, goal, lessonKeys, coachNote, nextAction } = plan;
  const count = lessonKeys.filter((key) => state.completed_lessons[key]).length;
  const pending = dueItems(),
    due = pending.length;
  const last = state.last_session;
  const resuming =
    last && keyOf(last) === keyOf(current) && !state.completed_lessons[keyOf(current)];
  const idx = resuming ? last.sentenceIndex : state.progress[keyOf(current)]?.sentenceIndex;
  const position =
    resuming && due < 4
      ? `<small>${relative(last.updatedAt)}在 ${esc(last.deviceLabel)} 学到第 ${idx + 1} 句</small>`
      : '';
  const target = due >= 4 ? 'saved.html?mode=review' : lessonUrl(current, idx);
  const action =
    due >= 4
      ? `先清 ${reviewCount(pending)}到期复习 · 约 5 min`
      : `${idx != null ? '继续' : '下一步'}：L${String(current.lessonId).padStart(2, '0')} ${esc(current.title)} · 约 15 min`;
  return `<section class="resume stage-card surface" aria-label="当前阶段主线">
    <div class="ring" style="--progress:${Math.min(100, minutes() * 4)}%"><div><small>今日</small><span><b>${minutes()}</b>/25</span><small>min</small></div></div>
    <div class="resume-info"><div class="kicker">🧭 当前阶段</div>
      <h1>${esc(stageTitle)}</h1><p>${esc(goal)}</p>
      <div class="stage-progress"><progress max="${lessonKeys.length}" value="${count}" aria-label="阶段进度"></progress>已通关 ${count} / ${lessonKeys.length} 课</div>
    </div>
    <div class="stage-next"><a class="primary" href="${target}">${icon(due >= 4 ? 'RotateCw' : 'Play', 16)} <span>${action}</span></a>${position}</div>
    ${coachSummary(coachNote, nextAction)}
    <div class="agent-actions">
      <button data-agent="export"><span>📤</span> 导出学情给 Agent</button>
      <button data-agent="import"><span>📥</span> 导入 Agent 反馈</button>
      <button data-agent="diagnose"><span>✨</span> 站内 AI 诊断</button>
    </div>
  </section>`;
}
function render() {
  if (!list) return;
  const plan = currentPlan(state);
  const current = nextLesson(list, state, plan);
  const book = selected || current.book;
  const lessons = list.filter((l) => l.book === book);
  const count = lessons.filter((l) => state.completed_lessons[keyOf(l)]).length;
  root.innerHTML = `${stageCard(plan, current)}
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
  const action = e.target.closest('[data-agent]')?.dataset.agent;
  if (action) return agentModal(list, nextLesson(list, state), action);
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
