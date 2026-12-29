import { challenge, recordAndJudge, shuffled } from './sentence-challenge.js';
import { state, practice, endPractice, challengeProgress } from '../utils/study-state.js';
import { aiConfig } from '../utils/ai-client.js';
import { $, esc, icon } from './studio.js';

const clean = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function focusChallenge(root, sentences, guide, actions) {
  const words = guide.keyWords;
  const lines = guide.keySentenceIndexes.map((i) => sentences[i]);
  const key = actions.key + ':focus';
  const outline = JSON.stringify([words.map((w) => w.word), guide.keySentenceIndexes]);
  const total = words.length + lines.length;
  const saved = state.challenges[key];
  let progress = saved?.outline === outline && saved.index < total ? saved.index : 0;
  let full = false,
    disposeStage;
  const save = (n) => {
    progress = n;
    challengeProgress(key, n, total, outline);
  };
  root.innerHTML = `<div class="focus-head row"><h2></h2><button id="toggle-full"></button></div>
    <div id="challenge-stage"></div>`;
  const stage = $('#challenge-stage', root);
  function summary() {
    disposeStage = null;
    actions.finish();
    stage.innerHTML = `<section class="summary surface focus-done">
      ${icon('CircleCheck', 44)}<h2>重点词 ${words.length}/${words.length} + 核心句 ${lines.length}/${lines.length} 全部攻克！</h2>
      <p>下一步，用本课句型说一句真话。</p>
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
    $('.focus-head h2', root).textContent = full ? '全篇逐句' : '🎯 本课重点闯关';
    $('#toggle-full', root).textContent = full
      ? '回到重点闯关'
      : `切回全篇逐句 (${sentences.length} 句)`;
    if (full) {
      disposeStage = challenge(stage, sentences, actions);
      return;
    }
    if (progress === total) return summary();
    if (progress < words.length) {
      disposeStage = recognition(stage, guide, progress, actions, () => {
        save(progress + 1);
        show();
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

function recognition(root, guide, index, actions, advance) {
  const target = guide.keyWords[index];
  const choices = shuffled(guide.distractors.filter((w) => clean(w) !== clean(target.word))).slice(
    0,
    3
  );
  const bank = shuffled([target.word, ...choices]);
  const correct = bank.indexOf(target.word);
  const events = new AbortController();
  const opts = { signal: events.signal };
  let request,
    rec,
    stopRecording,
    timer,
    misses = 0;
  practice();
  root.innerHTML = `<section class="word-round" data-word-index="${index}">
    <div class="row"><p class="phase-label">第一关 · 重点词认读</p>
      <span class="kicker">WORD ${index + 1} / ${guide.keyWords.length}</span></div>
    <div class="strip"><i style="width:${(100 * (index + 1)) / guide.keyWords.length}%"></i></div>
    <div class="surface prompt">
      <h2>${esc(target.meaning)}${target.pos ? ' · ' + esc(target.pos) : ''}</h2>
      <div class="inline"><button class="pill" id="listen-word">${icon('Volume2', 17)} 听单词发音</button>
      ${target.phonetic ? '<button class="pill" id="phonetic" aria-pressed="false">音标提示</button>' : ''}</div>
    </div>
    <div class="word-options">${bank.map((word, i) => `<button lang="en" data-choice="${i}">${esc(word)}</button>`).join('')}</div>
    <div role="status" id="word-status">选出对应的英文，或直接读出来</div>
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
  function result(pass, tip = '') {
    if (timer || events.signal.aborted) return;
    cancel();
    practice();
    options[correct].classList.add(pass ? 'right' : 'answer-hint');
    status.className = pass ? 'match' : 'miss';
    status.textContent = pass
      ? `✓ ${target.word} · ${tip || '认读通过'}`
      : `${target.word} · ${tip || '听一遍，再试一次'}`;
    actions.pronounce(target);
    if (!pass) {
      if (++misses >= 2) {
        options.forEach((button, i) => {
          button.disabled = i !== correct;
        });
        status.textContent = `点一下 ${target.word}，跟着原音再读一遍。`;
      }
      return;
    }
    root.querySelectorAll('button').forEach((b) => (b.disabled = true));
    timer = setTimeout(() => {
      timer = null;
      advance();
    }, 850);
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
    status.textContent = '听清发音，再选一选。';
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
      if (!ctrl.signal.aborted) result(verdict.pass, verdict.tip);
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
