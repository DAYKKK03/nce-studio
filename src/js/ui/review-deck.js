import {
  dueItems,
  reviewItems,
  state,
  practice,
  rateReview,
  removeReview,
} from '../utils/study-state.js';
import { nextStage, LADDER } from '../utils/review.js';
import { challenge } from './sentence-challenge.js';
import { $, icon, esc } from './studio.js';

export function reviewCard() {
  const due = dueItems().length,
    total = reviewItems().length;
  return `<a id="today-review" href="saved.html?mode=review" class="surface row ${due ? 'due' : total ? 'cleared' : ''}">
    <div class="inline"><span class="review-mark">${icon(total && !due ? 'CircleCheck' : 'RotateCw', 19)}</span>
    <div><strong>${total && !due ? '今日复习已清零' : '今日待复习'}</strong>
    ${due ? `<b class="count">${due} 句</b>` : `<small>${total ? '共 ' + total + ' 句在库' : '课文中标星或闯关卡壳的句子会自动加入复习。'}</small>`}</div></div>
    <span class="inline">${due ? '立即开刷' : ''}${icon('ArrowRight', 16)}</span></a>`;
}

const ratings = [
  ['again', '模糊', 'RotateCcw'],
  ['good', '记得', 'ThumbsUp'],
  ['easy', '脱口而出', 'Zap'],
];

export function reviewDeck(root, { replay, stop, lookup, updateCounts }) {
  const attempts = new Set();
  let retry = [],
    revealed = false,
    dispose,
    currentId;
  function render() {
    const due = dueItems();
    retry = retry.filter((id) => state.reviewQueue[id] && !state.reviewQueue[id].removedAt);
    const line = due[0] || state.reviewQueue[retry[0]];
    if (!line) {
      const total = reviewItems().length;
      root.innerHTML = `<section class="surface summary review-finished">${icon(total ? 'CircleCheck' : 'Star', 44)}
        <h2>${total ? '今日复习已清零' : '还没有待复习的句子'}</h2>
        <p>${total ? `共 ${total} 句在库，下次到期会自动出现。` : '在课文里点星标，或在闯关中使用提示，就能在这里复习。'}</p>
        ${attempts.size ? `<button id="retry-fuzzy" class="pill">${icon('RotateCcw', 16)} 再练模糊句 · ${attempts.size}</button>` : ''}
        <a href="index.html" class="primary">返回学习</a></section>`;
      const again = $('#retry-fuzzy', root);
      if (again)
        again.onclick = () => {
          retry = [...attempts];
          attempts.clear();
          render();
        };
      return;
    }
    if (currentId !== line.id) revealed = false;
    currentId = line.id;
    const title = lookup(line)?.title || line.lessonTitle;
    root.innerHTML = `<div class="review-info row"><span class="kicker">BOOK ${line.book} · L${line.lessonId} · ${esc(title)}</span>
      <span>${due.length ? '剩余 ' + due.length + ' 句' : '再练 · ' + retry.length + ' 句'}</span></div>
      <section class="surface review-prompt">
        <small>${line.source === 'ai' ? 'AI 例句 · ' : ''}先试着用英语说出来</small>
        <h2>${esc(line.cn || '听一遍，再复述这句话')}</h2>
        <button id="review-audio" class="pill">${icon('Volume2', 16)} ${line.source === 'ai' ? '朗读例句' : '听原音切片'}</button>
        ${revealed ? `<p lang="en" id="answer-text">${esc(line.en)}</p>` : ''}
      </section>
      ${
        revealed
          ? `<p class="review-label">这次记得怎么样？</p><div class="ratings">
        ${ratings
          .map(
            ([
              name,
              label,
              glyph,
            ]) => `<button class="surface" data-rate="${name}">${icon(glyph, 20)}
          <span>${label}</span><small>${name === 'again' ? '明日再刷' : LADDER[nextStage(line, name)] + ' 天后'}</small></button>`
          )
          .join('')}
        </div>`
          : `<button class="primary" id="reveal-en">核对英文 ${icon('ArrowRight', 16)}</button>`
      }
      <div class="row review-more"><button id="review-type">${icon('Keyboard', 16)} 切换拼句检验</button>
      <button id="review-remove">移出复习</button></div>`;
    $('#review-audio', root).onclick = () => replay(line);
    const reveal = () => {
      revealed = true;
      practice();
      render();
    };
    if (!revealed) $('#reveal-en', root).onclick = reveal;
    $('#review-type', root).onclick = () => {
      stop();
      root.innerHTML = `<button id="return-card" class="pill">${icon('ArrowLeft', 16)} 返回复习卡</button><div id="verify-line"></div>`;
      const back = () => {
        dispose?.();
        dispose = null;
        render();
      };
      $('#return-card', root).onclick = back;
      dispose = challenge($('#verify-line', root), [line], {
        replay,
        stop,
        verify: () => {
          revealed = true;
          back();
        },
      });
    };
    function advance(rating) {
      stop();
      practice();
      retry = retry.filter((id) => id !== line.id);
      if (rating === 'again') attempts.add(line.id);
      else attempts.delete(line.id);
      if (rating) rateReview(line.id, rating);
      else removeReview(line.id);
      revealed = false;
      updateCounts();
      render();
    }
    $('#review-remove', root).onclick = () => advance();
    root
      .querySelectorAll('[data-rate]')
      .forEach((btn) => (btn.onclick = () => advance(btn.dataset.rate)));
  }
  render();
  return {
    refresh() {
      if (!dispose) render();
    },
    close() {
      dispose?.();
      stop();
    },
  };
}
