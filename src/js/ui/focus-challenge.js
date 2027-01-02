import { challenge, recordAndJudge, shuffled } from './sentence-challenge.js';
import {
  state,
  practice,
  endPractice,
  challengeProgress,
  recordWrongWord,
} from '../utils/study-state.js';
import { aiConfig } from '../utils/ai-client.js';
import { $, esc, icon } from './studio.js';

const clean = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function focusChallenge(root, sentences, guide, actions) {
  const words = guide.keyWords;
  const lines = guide.keySentenceIndexes.map((i) => sentences[i]);
  const key = actions.key + ':focus';
  const outline = JSON.stringify([words.map((w) => w.word), guide.keySentenceIndexes]);
  const total = words.length + lines.length;
  let saved = state.challenges[key];
  if (saved?.outline !== outline || saved.index >= total) saved = null;
  let progress = saved?.index || 0;
  let full = false,
    disposeStage;
  const save = (n, queues) => {
    progress = n;
    challengeProgress(key, n, total, outline, queues);
    saved = state.challenges[key];
  };
  root.innerHTML = `<div class="focus-head row"><h2></h2><button id="toggle-full"></button></div>
    <div id="challenge-stage"></div>`;
  const stage = $('#challenge-stage', root);
  function summary() {
    disposeStage = null;
    actions.finish();
    stage.innerHTML = `<section class="summary surface focus-done">
      ${icon('CircleCheck', 44)}<h2>重点词 ${words.length}/${words.length} + 核心句 ${lines.length}/${lines.length} 全部攻克！</h2>
      <button class="primary" id="focus-coach">去 AI 开口实战 →</button>
      <div class="inline"><button class="pill" id="again">再练一次</button>
      <button class="pill" id="leave">返回精听</button></div></section>`;
    $('#focus-coach', root).onclick = actions.coach;
    $('#again', root).onclick = () => {
      save(0);
      show();
    };
    $('#leave', root).onclick = actions.exit;
    window.scrollTo(0, 0);
  }
  function show() {
    disposeStage?.();
    disposeStage = null;
    window.scrollTo(0, 0);
    $('.focus-head h2', root).textContent = full ? '全篇逐句' : '🎯 重点闯关';
    $('#toggle-full', root).textContent = full
      ? '回到重点闯关'
      : `切回全篇逐句 (${sentences.length} 句)`;
    if (full) {
      disposeStage = challenge(stage, sentences, actions);
      return;
    }
    if (progress === total) return summary();
    if (progress < words.length) {
      disposeStage = wordDrill(stage, words, {
        ...actions,
        distractors: guide.distractors,
        saved,
        save,
        finish: show,
      });
      return;
    }
    stage.innerHTML = `<p class="phase-label">第二关 · 核心句型实战</p><div class="core-round"></div>`;
    disposeStage = challenge($('.core-round', stage), lines, {
      ...actions,
      visit: (i) => actions.visit(lines[i].sentenceIndex),
      focus: { index: progress - words.length, advance: (i) => save(words.length + i) },
      finish: summary,
    });
  }
  $('#toggle-full', root).onclick = () => {
    actions.stop();
    full = !full;
    show();
  };
  show();
  return () => {
    disposeStage?.();
    root.replaceChildren();
  };
}

const commonWords = [
  'apple',
  'window',
  'book',
  'water',
  'street',
  'house',
  'come',
  'listen',
  'green',
  'small',
];

function optionsFor(word, pool, previous) {
  const seen = new Set([clean(word)]);
  const bank = [word];
  for (const candidate of [...shuffled(pool), ...shuffled(commonWords)]) {
    const key = clean(candidate);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    bank.push(candidate);
    if (bank.length === 4) break;
  }
  const choices = shuffled(bank);
  if (previous && choices.every((w, i) => w === previous[i])) choices.push(choices.shift());
  return choices;
}

// Persist only unanswered indexes. A reload during the reveal must keep the missed word pending.
export function wordDrill(root, words, actions) {
  const { saved, distractors = words.map((w) => w.word) } = actions;
  const previous = new Map();
  let queue = words.map((_, i) => i).slice(saved?.index || 0);
  let retryQueue = [],
    isRetryPass = false,
    dispose;
  if (Array.isArray(saved?.queue) && Array.isArray(saved.retryQueue)) {
    const pending = [...saved.queue, ...saved.retryQueue];
    if (
      saved.queue.length &&
      pending.length === queue.length &&
      new Set(pending).size === pending.length &&
      pending.every((i) => Number.isSafeInteger(i) && i >= 0 && i < words.length)
    ) {
      queue = [...saved.queue];
      retryQueue = [...saved.retryQueue];
      isRetryPass = saved.isRetryPass === true;
    }
  }
  function answer(pass) {
    const index = queue.shift();
    if (!pass && !retryQueue.includes(index)) retryQueue.push(index);
    if (!queue.length && retryQueue.length) {
      queue = retryQueue;
      retryQueue = [];
      isRetryPass = true;
    }
    if (!pass) recordWrongWord(words[index], actions.lesson || words[index]);
    actions.save?.(words.length - queue.length - retryQueue.length, {
      queue: [...queue],
      retryQueue: [...retryQueue],
      isRetryPass,
    });
  }
  function next() {
    dispose?.();
    dispose = null;
    if (!queue.length) return actions.finish();
    window.scrollTo(0, 0);
    const index = queue[0],
      target = words[index];
    const bank = optionsFor(target.word, distractors, previous.get(index));
    previous.set(index, bank);
    const remaining = queue.length + retryQueue.length;
    const round = {
      index,
      bank,
      target,
      phase: isRetryPass ? '错词返场' : actions.lesson ? '重点词认读' : '错词认读',
      count: isRetryPass ? `还剩 ${remaining} 词` : `WORD ${index + 1} / ${words.length}`,
      percent: (100 * (isRetryPass ? words.length - remaining : index + 1)) / words.length,
    };
    dispose = recognition(root, round, actions, answer, next);
  }
  next();
  return () => dispose?.();
}

function recognition(
  root,
  { index, target, bank, phase, count, percent },
  actions,
  answer,
  advance
) {
  const correct = bank.indexOf(target.word);
  const events = new AbortController();
  const opts = { signal: events.signal };
  let request, rec, stopRecording, timer;
  practice();
  root.innerHTML = `<section class="word-round" data-word-index="${index}">
    <div class="row"><p class="phase-label">${actions.lesson ? '第一关 · ' : ''}${phase}</p>
      <span class="kicker">${count}</span></div>
    <div class="strip"><i style="width:${percent}%"></i></div>
    <div class="surface prompt">
      <h2>${esc(target.meaning)}${target.pos ? ' · ' + esc(target.pos) : ''}</h2>
      <div class="inline"><button class="pill" id="listen-word">${icon('Volume2', 17)} 听单词发音</button>
      ${target.phonetic ? '<button class="pill" id="phonetic" aria-pressed="false">音标提示</button>' : ''}</div>
    </div>
    <div class="word-options">${bank.map((word, i) => `<button lang="en" data-choice="${i}">${esc(word)}</button>`).join('')}</div>
    <div role="status" id="word-status"></div>
    <button id="read-word" class="primary" aria-pressed="false">${icon('Mic')} 读出来判过</button>
  </section>`;
  const status = $('#word-status', root);
  const voice = $('#read-word', root);
  const options = [...root.querySelectorAll('[data-choice]')];
  const hint = $('#phonetic', root);
  if (hint)
    hint.onclick = () => {
      const show = hint.getAttribute('aria-pressed') === 'false';
      hint.setAttribute('aria-pressed', show);
      hint.textContent = show ? '/' + target.phonetic + '/' : '音标提示';
    };
  const label = (text, pressed = false, busy = false) => {
    voice.disabled = busy;
    voice.setAttribute('aria-pressed', pressed);
    voice.innerHTML = icon(pressed ? 'Square' : 'Mic') + ' ' + text;
  };
  function cancel() {
    request?.abort();
    request = null;
    stopRecording = null;
    const active = rec;
    rec = null;
    active?.abort();
    if (!timer) label('读出来判过');
  }
  function result(pass) {
    if (timer || events.signal.aborted) return;
    cancel();
    root.querySelectorAll('button').forEach((b) => (b.disabled = true));
    practice();
    options[correct].classList.add(pass ? 'right' : 'answer-hint');
    status.className = pass ? 'match' : 'miss';
    status.textContent = pass ? `✓ ${target.word}` : `✗ ${target.word} · 已记入错词本，稍后返场`;
    actions.pronounce(target);
    answer(pass);
    timer = setTimeout(
      () => {
        timer = null;
        advance();
      },
      pass ? 850 : 1200
    );
  }
  options.forEach(
    (button, i) =>
      (button.onclick = () => {
        if (i !== correct) {
          button.classList.add('wrong');
          button.animate(
            [
              { transform: 'translateX(-4px)' },
              { transform: 'translateX(4px)' },
              { transform: 'none' },
            ],
            { duration: 160 }
          );
        }
        result(i === correct);
      })
  );
  $('#listen-word', root).onclick = () => {
    cancel();
    actions.pronounce(target);
  };
  async function speakAI() {
    const ctrl = (request = new AbortController());
    label('准备录音…', false, true);
    try {
      const verdict = await recordAndJudge(target, {
        signal: ctrl.signal,
        onStart(stop) {
          stopRecording = stop;
          label('停止并判过', true);
          status.textContent = '请读出这个词';
        },
        onStop() {
          stopRecording = null;
          label('AI 判过中…', false, true);
          status.textContent = '正在听你的录音…';
        },
      });
      if (!ctrl.signal.aborted) result(verdict.pass);
    } catch (error) {
      if (ctrl.signal.aborted) return;
      cancel();
      status.textContent = error.message;
    }
  }
  voice.onclick = () => {
    if (stopRecording) return stopRecording();
    if (rec) return rec.stop();
    actions.stop();
    practice();
    status.className = '';
    if (aiConfig().apiKey) return speakAI();
    const Recognizer = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognizer) {
      status.textContent = '此浏览器不支持语音识别，请点选答案或配置 AI。';
      return;
    }
    try {
      const current = (rec = new Recognizer());
      current.lang = 'en-US';
      current.onresult = (e) => {
        if (rec === current) result(clean(e.results[0][0].transcript) === clean(target.word));
      };
      current.onerror = () => {
        if (rec === current) status.textContent = '没有听清，请再读一次或点选答案。';
      };
      current.onend = () => {
        if (rec === current) {
          rec = null;
          label('读出来判过');
        }
      };
      label('停止识别', true);
      status.textContent = '请读出这个词';
      current.start();
    } catch {
      cancel();
      status.textContent = '无法打开语音识别，请点选答案。';
    }
  };
  const interrupt = () => {
    if (request || rec) status.textContent = '录音已取消，可重新读词。';
    cancel();
    actions.stop();
  };
  $('#radio')?.addEventListener('click', interrupt, opts);
  window.addEventListener('pagehide', interrupt, opts);
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) interrupt();
    },
    opts
  );
  return () => {
    clearTimeout(timer);
    events.abort();
    if (timer || request || rec) interrupt();
    endPractice();
  };
}
