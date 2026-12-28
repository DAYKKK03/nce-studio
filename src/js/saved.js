import { mountRadio } from './ui/commute-radio.js';
import { reviewDeck } from './ui/review-deck.js';
import { readAloud } from './utils/speech.js';
import { catalog, formatTime, keyOf, lessonUrl } from './data/catalog.js';
import { state, star, dueItems } from './utils/study-state.js';
import { StudioPlayer } from './core/studio-player.js';
import { mount, $, esc, icon, tool, toast } from './ui/studio.js';
import { challenge } from './ui/sentence-challenge.js';

mount('saved');
const root = $('main');
const player = new StudioPlayer($('#player'));
const reviewing = new URLSearchParams(location.search).get('mode') === 'review';
let deck,
  blind = false,
  dispose,
  lessons;
const lookup = (line) => lessons.find((l) => keyOf(l) === keyOf(line));
function stop() {
  player.pause();
  window.speechSynthesis?.cancel();
}
function replay(line) {
  stop();
  if (line.source === 'ai') return readAloud(line.en, toast);
  const lesson = lookup(line);
  if (lesson) player.replay(line, lesson);
}
function updateCounts() {
  $('#review-count').textContent = dueItems().length;
  $('#saved-count').textContent = state.saved_sentences.length;
}
function render() {
  if (!lessons || dispose) return;
  if (deck) {
    updateCounts();
    deck.refresh();
    return;
  }
  const lines = state.saved_sentences.filter(lookup);
  root.innerHTML = `<nav class="segments review-tabs">
  <a id="review-tab" href="saved.html?mode=review" aria-current="${reviewing}">${icon('RotateCw', 16)} 今日待复习 <b id="review-count"></b></a>
  <a href="saved.html" aria-current="${!reviewing}">${icon('Star', 16)} 全部难句 <b id="saved-count"></b></a></nav>
  <div id="saved-body"></div>`;
  updateCounts();
  if (reviewing) {
    document.title = '今日待复习 · NCE Studio';
    deck = reviewDeck($('#saved-body'), { stop, replay, lookup, updateCounts });
    return;
  }
  $('#saved-body').innerHTML = `<div class="saved-list ${blind ? 'blind' : ''}">
    <div class="row"><h1>难句本 <small>${lines.length} 句</small></h1>
      <div class="inline"><button class="pill" id="blind" aria-pressed="${blind}">${icon(blind ? 'EyeOff' : 'Eye', 16)}${blind ? '双语' : '盲听'}</button>
      <button class="primary" id="drill" ${lines.length ? '' : 'disabled'}>练习这些难句</button></div></div>
    ${
      lines
        .map(
          (l, i) => `<article class="saved-item surface"><div class="row">
      <a class="kicker" href="${lessonUrl(l, l.sentenceIndex)}">BOOK ${l.book} · L${l.lessonId} · ${l.source === 'ai' ? 'AI 例句' : formatTime(l.start)} ${icon('ChevronRight', 14)}</a>
      <div class="inline">${tool('replay-' + i, l.source === 'ai' ? '朗读例句' : '回放原音', 'Volume2')}${tool('remove-' + i, '取消收藏', 'Star', 'aria-pressed="true"')}</div></div>
      <button class="copy"><span class="en">${esc(l.en)}</span><span class="cn">${esc(l.cn)}</span></button></article>`
        )
        .join('') ||
      `<div class="surface summary">${icon('Star', 36)}<h2>还没有收藏难句</h2><p>点读时轻点星标，把想多练几遍的句子留在这里。</p><a class="pill" href="index.html">去学习</a></div>`
    }
    </div>`;
  $('#blind').onclick = () => {
    blind = !blind;
    render();
  };
  lines.forEach((line, i) => {
    $('#replay-' + i).onclick = () => replay(line);
    $('#remove-' + i).onclick = () => {
      stop();
      star(line);
    };
  });
  document
    .querySelectorAll('.copy')
    .forEach((el) => (el.onclick = () => el.classList.toggle('reveal')));
  $('#drill').onclick = () => {
    stop();
    root.innerHTML = `<button class="pill" id="leave-drill">${icon('ArrowLeft', 15)} 返回难句本</button><div id="drill-view"></div>`;
    const exit = () => {
      dispose();
      dispose = null;
      render();
    };
    $('#leave-drill').onclick = exit;
    dispose = challenge($('#drill-view'), lines, {
      key: '0:0',
      replay,
      exit,
      stop,
    });
  };
}
window.addEventListener('study-change', (e) => {
  if (['stars', 'import', 'remote', 'tab'].includes(e.detail)) render();
});
function checkDue() {
  if (
    !document.hidden &&
    $('#review-count') &&
    +$('#review-count').textContent !== dueItems().length
  )
    render();
}
setInterval(checkDue, 60000);
document.addEventListener('visibilitychange', checkDue);
catalog()
  .then((all) => {
    lessons = all;
    mountRadio(all, { stop });
    render();
  })
  .catch((e) => (root.textContent = e.message));
