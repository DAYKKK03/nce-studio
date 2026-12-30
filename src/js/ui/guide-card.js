import { $, esc, icon, toast } from './studio.js';
import { readAloud } from '../utils/speech.js';
import { aiConfig } from '../utils/ai-client.js';
import { configure } from './ai-coach.js';
import { renderMarkdown } from './lesson-notes.js';

function phonetic(item) {
  return item.phonetic ? `/${item.phonetic}/` : '';
}

// Keep punctuation and line text untouched, even when a key phrase contains another key word.
function highlight(en, words) {
  if (!words.length) return esc(en);
  const terms = words
    .map((w) => w.word)
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]"));
  const pattern = new RegExp(`(^|[^a-zA-Z0-9])(${terms.join('|')})(?![a-zA-Z0-9])`, 'gi');
  let from = 0,
    html = '';
  for (const match of en.matchAll(pattern)) {
    const word = match[2];
    const i = words.findIndex(
      (w) => w.word.toLowerCase().replaceAll('’', "'") === word.toLowerCase().replaceAll('’', "'")
    );
    html += esc(en.slice(from, match.index) + match[1]);
    html += `<button class="key-term" data-term="${i}" aria-label="听单词 ${esc(word)}">${esc(word)}</button>`;
    from = match.index + match[0].length;
  }
  return html + esc(en.slice(from));
}

export function guideCard(root, rows, sentences, { pause, switchMode, refine }) {
  const audio = $('#word-player');
  let guide,
    pending,
    generation = 0;
  function stop() {
    generation++;
    audio.pause();
    window.speechSynthesis?.cancel();
  }
  function pronounce(item, explain = false) {
    pause();
    stop();
    if (explain)
      toast([item.word, phonetic(item), item.pos, item.meaning].filter(Boolean).join('  '));
    if (!item.audioUrl) return readAloud(item.word, toast);
    const current = generation;
    audio.src = item.audioUrl;
    audio.play().catch((error) => {
      if (current === generation && error.name !== 'AbortError') readAloud(item.word, toast);
    });
  }
  async function generate() {
    if (pending) return;
    if (!aiConfig().apiKey)
      return configure(() => {
        if (aiConfig().apiKey) generate();
      });
    const button = $('#refine-guide', root);
    if (!button) return;
    const text = button.textContent;
    const ctrl = (pending = new AbortController());
    button.disabled = true;
    button.textContent = '正在提炼…';
    try {
      await refine(ctrl.signal);
    } catch (error) {
      if (!ctrl.signal.aborted) toast(error.message);
    } finally {
      button.disabled = false;
      button.textContent = text;
      pending = null;
    }
  }
  window.addEventListener('pagehide', () => {
    pending?.abort();
    stop();
  });
  function render(next) {
    guide = next;
    const { goal, points, keyWords, keySentenceIndexes, pitfall, note, source } = guide;
    const summary =
      note && renderMarkdown(note).textContent.replace(/\s+/g, ' ').trim().slice(0, 100);
    root.dataset.source = source;
    root.innerHTML = `<summary><span class="row"><strong>📌 本课拿走这 3 样就够了</strong>
      <span class="fold">${icon('ChevronRight', 14)}</span></span>
      <span class="guide-goal">${esc(goal)}</span></summary>
      ${summary ? `<button id="guide-note"><strong>专属讲义 →</strong> ${esc(summary)}</button>` : ''}
      <div class="guide-body">
        <section class="guide-section">
          <h3><span class="guide-step">01</span>核心句型</h3>
          <div class="patterns">${points
            .map(
              ({ title, explain, example }, i) => `<article>
            <div class="pattern-head"><span class="pattern-num">${i + 1}</span><h4>${esc(title)}</h4></div>
            <p class="pattern-desc">${esc(explain)}</p>
            <button class="pattern-example" data-example="${i}" aria-label="朗读例句 ${i + 1}">${icon('Volume2', 14)}<em lang="en">${esc(example)}</em></button>
          </article>`
            )
            .join('')}</div>
        </section>
        <section class="guide-section">
          <h3><span class="guide-step">02</span>必认必读重点词<span class="guide-hint">点击听原音</span></h3>
          <div class="guide-words">${keyWords
            .map(
              (w, i) => `<button data-word="${i}">
            <strong lang="en">${esc(w.word)}</strong>${icon('Volume2', 14)}
            <span class="word-phonetic">${esc(phonetic(w))}</span><span class="word-cn">${esc(w.meaning)}</span>
          </button>`
            )
            .join('')}</div>
        </section>
        <div class="pitfall"><div class="pitfall-head"><span class="guide-step">03</span><strong>避坑提醒</strong></div><p>${esc(pitfall)}</p></div>
        ${source === 'fallback' ? '<button id="refine-guide">✨ 用 AI 提炼本课重点</button>' : ''}
        <div class="row guide-actions"><button id="to-dialogue">看懂了，去听正文 ↓</button>
          <button id="to-focus" class="pill">直接去重点闯关 →</button></div>
      </div>`;
    rows.forEach((row, i) => {
      const core = keySentenceIndexes.includes(i);
      row.classList.toggle('core', core);
      $('.core-badge', row)?.remove();
      if (core)
        $('.en', row).insertAdjacentHTML('beforebegin', '<span class="core-badge">★ 核心句</span>');
      $('.en', row).innerHTML = highlight(sentences[i].en, keyWords);
    });
    $('#to-dialogue', root).onclick = () =>
      $('#stream').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#to-focus', root).onclick = () => switchMode('challenge');
    if (summary) $('#guide-note', root).onclick = () => switchMode('notes');
    if (source === 'fallback') $('#refine-guide', root).onclick = generate;
  }
  root.onclick = (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    const { word, example } = button.dataset;
    if (word != null) pronounce(guide.keyWords[+word]);
    if (example != null) {
      pause();
      stop();
      readAloud(guide.points[+example].example, toast);
    }
  };
  return { render, pronounce, stop };
}
