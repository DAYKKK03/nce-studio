import { mountRadio } from './ui/commute-radio.js';
import { reviewDeck } from './ui/review-deck.js';
import { readAloud } from './utils/speech.js';
import { catalog, formatTime, keyOf, lessonUrl } from './data/catalog.js';
import {
  state,
  star,
  dueItems,
  wrongWords,
  removeWrongWord,
  removeWrongWords,
} from './utils/study-state.js';
import { StudioPlayer } from './core/studio-player.js';
import { mount, $, esc, icon, tool, toast } from './ui/studio.js';
import { challenge } from './ui/sentence-challenge.js';
import { wordDrill } from './ui/focus-challenge.js';

mount('saved');
const root = $('main');
const player = new StudioPlayer($('#player'));
const wordPlayer = $('#word-player');
wordPlayer.crossOrigin = 'anonymous';
const mode = new URLSearchParams(location.search).get('mode');
let deck,
  playback = 0,
  blind = false,
  dispose,
  lessons;
const lookup = (line) => lessons.find((l) => keyOf(l) === keyOf(line));
function stop() {
  playback++;
  wordPlayer.pause();
  player.pause();
  window.speechSynthesis?.cancel();
}
function pronounce(item) {
  stop();
  const text = item.word || item.en;
  if (!item.audioUrl) return readAloud(text, toast);
  const current = playback;
  wordPlayer.src = item.audioUrl;
  wordPlayer.play().catch((error) => {
    if (current === playback && error.name !== 'AbortError') readAloud(text, toast);
  });
}
window.addEventListener('pagehide', stop);
function replay(line) {
  if (line.source === 'word') return pronounce(line);
  stop();
  if (line.source === 'ai') return readAloud(line.en, toast);
  const lesson = lookup(line);
  if (lesson) player.replay(line, lesson);
}
function updateCounts() {
  $('#review-count').textContent = dueItems().length;
  $('#wrong-words-count').textContent = wrongWords().length;
  $('#saved-count').textContent = state.saved_sentences.length;
}
function leaveDrill() {
  stop();
  dispose?.();
  dispose = null;
  render();
}
function startWords(words) {
  stop();
  root.innerHTML = `<button class="pill" id="leave-drill">${icon('ArrowLeft', 15)} 返回错词本</button><div id="drill-view"></div>`;
  $('#leave-drill').onclick = leaveDrill;
  dispose = wordDrill($('#drill-view'), words, {
    stop,
    pronounce,
    finish() {
      root.innerHTML = `<section class="summary surface focus-done">
        ${icon('CircleCheck', 44)}<h2>错词全部攻克！</h2>
        <button class="primary" id="master-words">标记已掌握并移出</button>
        <button class="pill" id="leave-drill">返回错词本</button></section>`;
      $('#leave-drill').onclick = leaveDrill;
      $('#master-words').onclick = () => {
        removeWrongWords(words.map((word) => word.id));
        leaveDrill();
      };
    },
  });
}
function renderWords() {
  document.title = '错词本 · NCE Studio';
  const words = wrongWords();
  $('#saved-body').innerHTML = `<div class="saved-list">
    <div class="row"><h1>错词本 <small>${words.length} 词</small></h1>
      <button class="primary" id="drill-words" ${words.length ? '' : 'disabled'}>刷这些错词</button></div>
    ${
      words
        .map(
          (w, i) => `<article class="saved-item surface mistake-word">
        <div class="row">
          <a class="kicker" href="${lessonUrl(w)}">BOOK ${w.book} · L${String(w.lessonId).padStart(2, '0')} ${icon('ChevronRight', 14)}</a>
          <div class="inline"><span class="wrong-count">错 ${w.wrongCount} 次</span>
          <button id="remove-word-${i}">移出</button></div>
        </div>
        <div class="inline word-heading"><h2 lang="en">${esc(w.word)}</h2>
          ${tool('word-audio-' + i, '听单词发音', 'Volume2')}
          ${w.phonetic ? `<span>/${esc(w.phonetic)}/</span>` : ''}</div>
        <p>${w.pos ? `<small>${esc(w.pos)}</small> ` : ''}${esc(w.meaning)}</p>
      </article>`
        )
        .join('') ||
      `<div class="surface summary">${icon('BookOpen', 36)}<h2>还没有错词</h2><a class="pill" href="index.html">去学习</a></div>`
    }
    </div>`;
  words.forEach((word, i) => {
    $('#word-audio-' + i).onclick = () => pronounce(word);
    $('#remove-word-' + i).onclick = () => {
      stop();
      removeWrongWord(word.id);
    };
  });
  $('#drill-words').onclick = () => startWords(words);
}
function render() {
  if (!lessons || dispose) return;
  if (deck) {
    updateCounts();
    deck.refresh();
    return;
  }
  root.innerHTML = `<nav class="segments review-tabs">
  <a id="review-tab" href="saved.html?mode=review" aria-current="${mode === 'review'}">${icon('RotateCw', 16)} 今日待复习 <b id="review-count"></b></a>
  <a href="saved.html?mode=words" aria-current="${mode === 'words'}">${icon('BookOpen', 16)} 错词本 <b id="wrong-words-count"></b></a>
  <a href="saved.html" aria-current="${mode !== 'review' && mode !== 'words'}">${icon('Star', 16)} 全部难句 <b id="saved-count"></b></a></nav>
  <div id="saved-body"></div>`;
  updateCounts();
  if (mode === 'words') return renderWords();
  if (mode === 'review') {
    document.title = '今日待复习 · NCE Studio';
    deck = reviewDeck($('#saved-body'), { stop, replay, lookup, updateCounts });
    return;
  }
  const lines = state.saved_sentences.filter(lookup);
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
      `<div class="surface summary">${icon('Star', 36)}<h2>还没有收藏难句</h2><a class="pill" href="index.html">去学习</a></div>`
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
    $('#leave-drill').onclick = leaveDrill;
    dispose = challenge($('#drill-view'), lines, {
      key: '0:0',
      replay,
      exit: leaveDrill,
      stop,
    });
  };
}
window.addEventListener('study-change', (e) => {
  if (['stars', 'words', 'import', 'remote', 'tab'].includes(e.detail)) render();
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
