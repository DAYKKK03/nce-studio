import {
  state,
  practice,
  endPractice,
  challengeProgress,
  enqueueReview,
  star,
  starred,
} from '../utils/study-state.js';
import { captureAudio, releaseClip } from '../core/audio-capture.js';
import { aiConfig, judgeSentence } from '../utils/ai-client.js';
import { $, esc, icon, tool, toast } from './studio.js';

const clean = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const tokens = (text) => text.trim().split(/\s+/).filter(clean);
export function shuffled(items) {
  const bag = [...items];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}

export async function recordAndJudge(target, options) {
  const clip = await captureAudio(options);
  try {
    if (options.signal.aborted) return;
    return await judgeSentence(
      target.word || target.en,
      target.meaning || target.cn,
      options.signal,
      { data: clip.wavBase64, format: clip.format },
      !!target.word
    );
  } finally {
    releaseClip(clip);
  }
}

export function challenge(root, lines, { key, replay, stop, exit, finish, visit, verify, focus }) {
  const saved = verify || focus ? null : state.challenges[key];
  const difficult = () => {
    if (!verify && enqueueReview(line, true)) toast('已加入今日待复习');
  };
  const setStarLabel = () => {
    const saved = starred(line.id);
    const button = $('#save-prompt', root);
    button.setAttribute('aria-pressed', saved);
    button.innerHTML = icon('Star', 15) + (saved ? '已加入难句本' : '加入难句本');
  };
  let index =
    focus?.index ?? (saved?.index < lines.length && saved.total === lines.length ? saved.index : 0);
  let typing = matchMedia('(min-width:768px)').matches;
  let line, words, bank, tray, partial, recognition;
  let aiAbort, stopRec, advanceTimer, judging;
  let started = Date.now();
  const events = new AbortController();
  const hasAI = () => !!aiConfig().apiKey;
  const setSpeakBtn = (pressed, label, disabled = false) => {
    const btn = $('#speak', root);
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(pressed));
    btn.disabled = disabled;
    btn.innerHTML = `<i>${icon(pressed ? 'Square' : 'Mic', 23)}</i>${esc(label)}`;
  };
  const correct = () =>
    tray.length === words.length && words.every((w, i) => clean(w) === clean(bank[tray[i]]));
  const stopSpeech = () => {
    clearTimeout(advanceTimer);
    advanceTimer = null;
    const rec = recognition;
    recognition = null;
    rec?.abort();
    stopRec = null;
    judging = false;
    aiAbort?.abort();
    aiAbort = null;
    setSpeakBtn(false, hasAI() ? 'AI 听音直说' : '语音直说');
  };
  const dispose = () => {
    events.abort();
    stopSpeech();
    stop();
    endPractice();
    root.replaceChildren();
  };
  function draw() {
    const ok = correct();
    $('#submit', root).classList.toggle('ready', ok);
    $('#feedback', root).textContent = ok ? '正确，继续下一句' : '';
    const trayEl = $('#tray', root);
    if (typing) {
      trayEl.innerHTML = words
        .map(
          (w, i) =>
            `<span class="word-slot ${i < tray.length ? 'right' : i === tray.length ? 'cursor' : ''}" style="min-width:${Math.max(clean(w).length, 2)}ch">${esc(i < tray.length ? w : i === tray.length ? partial : '')}</span>`
        )
        .join('');
    } else {
      trayEl.innerHTML =
        tray
          .map(
            (n, i) =>
              `<button data-return="${i}" class="chip ${clean(bank[n]) === clean(words[i] || '') ? 'right' : 'wrong'}">${esc(bank[n])}</button>`
          )
          .join('') +
        (ok ? '' : `<span class="empty-slot">${tray.length ? '' : '点选下方单词'}</span>`);
      $('#bank', root).innerHTML = bank
        .map(
          (w, i) =>
            `<button class="chip" data-chip="${i}" ${tray.includes(i) ? 'disabled' : ''}>${esc(w)}</button>`
        )
        .join('');
    }
  }
  function shake() {
    difficult();
    $('#tray', root).animate(
      [
        { transform: 'translateX(-4px)' },
        { transform: 'translateX(4px)' },
        { transform: 'translateX(0)' },
      ],
      { duration: 150 }
    );
  }
  function type(value) {
    practice();
    for (const ch of clean(value)) {
      const target = clean(words[tray.length] || '');
      if (!target.startsWith(partial + ch)) {
        shake();
        continue;
      }
      partial += ch;
      if (partial === target) {
        tray.push(tray.length);
        partial = '';
      }
    }
    draw();
  }
  function submit() {
    practice();
    if (!correct()) {
      shake();
      $('#feedback', root).textContent = '再听一次，检查单词和顺序';
      return;
    }
    stopSpeech();
    stop();
    if (verify) return verify();
    index++;
    if (focus) focus.advance(index);
    else challengeProgress(key, index, lines.length);
    if (index < lines.length) return show();
    if (focus) {
      dispose();
      finish();
      return;
    }
    finish?.();
    endPractice();
    const time = Math.max(1, Math.round((Date.now() - started) / 1000));
    root.innerHTML = `<section class="summary surface">${icon('CircleCheck', 44)}<h2>整句闯关完成</h2>
      <p>共 ${lines.length} 句 · 本次练习 ${Math.floor(time / 60)} 分 ${time % 60} 秒</p>
      <div class="inline"><button class="pill" id="again">再练一次</button><button class="primary" id="leave">返回</button></div></section>`;
    $('#again', root).onclick = () => {
      index = 0;
      started = Date.now();
      challengeProgress(key, 0, lines.length);
      show();
    };
    $('#leave', root).onclick = exit;
  }
  async function speakWithAI() {
    if (stopRec) {
      const stopNow = stopRec;
      stopRec = null;
      stopNow();
      return;
    }
    if (judging || aiAbort) return;
    clearTimeout(advanceTimer);
    advanceTimer = null;
    stop();
    practice();
    const ctrl = (aiAbort = new AbortController());
    const currentLine = line;
    try {
      $('#feedback', root).textContent = '正在准备麦克风…';
      const verdict = await recordAndJudge(currentLine, {
        signal: ctrl.signal,
        onStart(stopFn) {
          if (ctrl.signal.aborted) return;
          stopRec = stopFn;
          setSpeakBtn(true, '停止并判过');
          $('#feedback', root).textContent = '正在录音，说完点一下按钮让 AI 听音判过…';
        },
        onStop() {
          stopRec = null;
          if (!ctrl.signal.aborted) {
            judging = true;
            setSpeakBtn(false, 'AI 判过中…', true);
            $('#feedback', root).textContent = '✨ AI 正在听你的原声评判…';
          }
        },
      });
      if (ctrl.signal.aborted || line !== currentLine) return;
      judging = false;
      aiAbort = null;
      setSpeakBtn(false, 'AI 听音直说');
      if (verdict.pass) {
        tray = [];
        partial = '';
        for (const w of words) {
          const idx = bank.findIndex((b, i) => clean(b) === clean(w) && !tray.includes(i));
          if (idx >= 0) tray.push(idx);
        }
        draw();
        $('#feedback', root).innerHTML =
          `<span class="match">✓ AI 听音通过！</span>${esc(verdict.tip)}`;
        if (!focus) toast(`✓ 过关！${verdict.tip}`);
        advanceTimer = setTimeout(() => {
          if (line === currentLine && correct()) submit();
        }, 1400);
      } else {
        difficult();
        $('#feedback', root).innerHTML =
          `<span class="miss">还没过关</span> · 听到：${esc(verdict.heard)} · ${esc(verdict.tip)}`;
      }
    } catch (e) {
      if (ctrl.signal.aborted || e?.name === 'AbortError') return;
      judging = false;
      stopRec = null;
      aiAbort = null;
      setSpeakBtn(false, 'AI 听音直说');
      $('#feedback', root).textContent =
        e?.message || '语音评判失败，请再说一次或改用打字/拼词块。';
    }
  }
  function speak() {
    if (hasAI()) return speakWithAI();
    if (recognition) return stopSpeech();
    const Recognizer = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognizer) return toast('此浏览器暂不支持语音识别，可以切换打字或拼词块。');
    stop();
    practice();
    try {
      const rec = (recognition = new Recognizer());
      rec.lang = 'en-US';
      rec.interimResults = true;
      rec.onresult = (e) => {
        if (recognition !== rec) return;
        const text = Array.from(e.results, (r) => r[0].transcript).join(' ');
        const heard = tokens(text);
        const spoken = heard
          .map(
            (w, i) =>
              `<span class="${clean(w) === clean(words[i] || '') ? 'match' : 'miss'}">${esc(w)}</span>`
          )
          .join(' ');
        tray = [];
        partial = '';
        const spokenClean = clean(text);
        let prefix = '';
        for (const w of words) {
          prefix += clean(w);
          if (!spokenClean.startsWith(prefix)) break;
          tray.push(bank.findIndex((b, i) => clean(b) === clean(w) && !tray.includes(i)));
        }
        if (spokenClean !== clean(line.en) && correct()) tray.pop();
        draw();
        if (!correct()) {
          $('#feedback', root).innerHTML = spoken;
          if (e.results[0]?.isFinal) difficult();
        }
      };
      rec.onerror = () => {
        if (recognition === rec) toast('语音识别不可用，请检查麦克风权限或改用拼词。');
      };
      rec.onend = () => {
        if (recognition === rec) {
          recognition = null;
          $('#speak', root).setAttribute('aria-pressed', 'false');
        }
      };
      rec.start();
      $('#speak', root).setAttribute('aria-pressed', 'true');
    } catch {
      stopSpeech();
      toast('无法打开语音识别，请使用打字或拼词块。');
    }
  }
  function show() {
    stopSpeech();
    practice();
    line = lines[index];
    words = tokens(line.en);
    tray = [];
    partial = '';
    const distractors = shuffled(
      [...new Set(lines.flatMap((l) => tokens(l.en)))].filter(
        (w) => !words.some((t) => clean(w) === clean(t))
      )
    ).slice(0, 3);
    bank = typing ? words : shuffled([...words, ...distractors]);
    const pct = Math.round(((index + 1) / lines.length) * 100);
    root.innerHTML = `<div class="challenge" data-sentence="${line.sentenceIndex}">
      <div class="row"><span class="kicker">SENTENCE ${index + 1} / ${lines.length} · ${pct}%</span>
        <button ${verify ? 'hidden' : ''} class="pill" id="save-prompt" aria-pressed="${starred(line.id)}">${icon('Star', 15)} 加入难句本</button></div>
      <div class="strip"><i style="width:${pct}%"></i></div>
      <section class="prompt surface"><h2>${esc(line.cn || '听原音，拼出这一句')}</h2>
      <button class="pill" id="listen">${icon('Volume2', 17)} ${line.source === 'ai' ? '朗读例句' : '再听原音'} <kbd>Space</kbd></button></section>
      <div class="row method"><b>${typing ? '逐词打字' : '通勤拼句'}</b><button id="switch-method">${typing ? '拼词块' : '切换打字'} ${icon('ChevronRight', 14)}</button></div>
      <div class="answer ${typing ? 'typing' : ''}"><div id="tray"></div>
      ${typing ? '<input id="type" aria-label="逐词输入英文" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">' : '<div id="bank"></div>'}</div>
      <div id="feedback" role="status"></div>
      ${typing ? '<p class="hints"><kbd>Tab</kbd> 提示下一个字母　<kbd>Enter</kbd> 提交</p>' : ''}
      <div class="challenge-tools row">${tool('reset', '重新拼句', 'RotateCcw')}
      <button id="speak" aria-pressed="false"><i>${icon('Mic', 23)}</i>${hasAI() ? 'AI 听音直说' : '语音直说'}</button>
      ${tool('submit', '提交并继续', 'Check')}</div></div>`;
    $('#switch-method', root).onclick = () => {
      typing = !typing;
      show();
    };
    $('#reset', root).onclick = show;
    $('#submit', root).onclick = submit;
    $('#listen', root).onclick = () => {
      stopSpeech();
      replay(line);
      $('#type', root)?.focus({ preventScroll: true });
    };
    $('#speak', root).onclick = speak;
    setStarLabel();
    $('#save-prompt', root).onclick = () => {
      star(line);
      setStarLabel();
    };
    $('#tray', root).onclick = (e) => {
      const i = e.target.dataset.return;
      if (i == null) return;
      tray.splice(+i, 1);
      practice();
      draw();
    };
    if (typing) {
      const input = $('#type', root);
      input.oninput = () => {
        type(input.value);
        input.value = '';
      };
      input.focus({ preventScroll: true });
    } else {
      $('#bank', root).onclick = (e) => {
        if (e.target.dataset.chip == null || tray.length >= words.length) return;
        if (clean(bank[+e.target.dataset.chip]) !== clean(words[tray.length])) difficult();
        tray.push(+e.target.dataset.chip);
        practice();
        draw();
      };
    }
    draw();
    visit?.(index);
    if (window.scrollY > 80) window.scrollTo(0, 0);
  }
  $('#radio')?.addEventListener('click', stopSpeech, { signal: events.signal });
  window.addEventListener(
    'keydown',
    (e) => {
      if ($('dialog[open]') || !$('#tray', root) || e.isComposing) return;
      if (e.key === 'Enter' && e.target.matches('button') && !e.target.closest('.challenge'))
        return;
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if ((!partial && !tray.length) || e.ctrlKey || e.altKey) $('#listen', root).click();
        return;
      }
      if (!typing) return;
      if (e.key === 'Tab' && !e.shiftKey && !correct()) {
        e.preventDefault();
        difficult();
        type(clean(words[tray.length])[partial.length]);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        if (partial) partial = partial.slice(0, -1);
        else if (tray.length) partial = clean(words[tray.pop()]).slice(0, -1);
        draw();
      } else if (
        e.key.length === 1 &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        e.target !== $('#type', root)
      ) {
        e.preventDefault();
        type(e.key);
      }
    },
    { signal: events.signal }
  );
  show();
  return dispose;
}
