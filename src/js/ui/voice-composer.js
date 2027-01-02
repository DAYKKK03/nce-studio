import { captureAudio, releaseClip } from '../core/audio-capture.js';
import { Storage } from '../utils/storage.js';
import { practice } from '../utils/study-state.js';
import { formatTime } from '../data/catalog.js';
import { $, icon } from './studio.js';

const AUTO_SEND = 'nce.studio.coach.autoSend';

export function clipButton(id, clip, label = '') {
  const duration = formatTime(Math.ceil(clip.durationSec));
  return `<button type="button" class="pill voice-clip" id="${id}" aria-pressed="false" ${label ? '' : `aria-label="回听我的语音 ${duration}"`}>${icon('Play', 15)}${label} ${label === '对比我刚才的录音' ? '' : `<time>${duration}</time>`}</button>`;
}

// Only draft text and unsent clips survive a change between the two coach panels.
// The parent owns the URLs of any submitted clips shown with feedback or chat turns.
export function voiceComposer(
  root,
  { draft, scene, configured, submit, copy, play, interrupt, discardAnswer }
) {
  const get = (selector) => $(selector, root);
  let capture, timer, request;
  root.innerHTML = `<fieldset class="surface composer">
    <div class="voice-panel">
      <div id="voice-controls"></div>
    </div>
    <p id="ai-status" role="status"></p>
    <div class="composer-options">
      <label class="voice-switch"><input type="checkbox" id="auto-send">录完自动发送</label>
      <details class="text-mode" ${draft.expanded ? 'open' : ''}>
        <summary>${icon('Keyboard', 16)} 文字输入 ${icon('ChevronRight', 14)}</summary>
        <textarea id="ai-draft" aria-label="英语练习" maxlength="900" placeholder="${scene ? '用英语回复对方…' : '写一句自己的英语真话…'}" rows="3"></textarea>
        <div class="row"><button id="copy-prompt">${icon('Copy', 14)} 复制给 ChatGPT 点评</button>
        <button class="primary" id="ask-ai" ${configured ? '' : 'disabled'}>${scene ? icon('Send', 16) + ' 发送回复' : icon('Sparkles', 16) + ' AI 外教点评'}</button></div>
      </details>
    </div>
  </fieldset>`;
  const panel = get('fieldset'),
    controls = get('#voice-controls'),
    input = get('#ai-draft'),
    details = get('details'),
    auto = get('#auto-send'),
    status = get('#ai-status');
  auto.checked = Storage.get(AUTO_SEND, false) === true;
  auto.disabled = !configured;
  if (!configured) auto.checked = false;
  auto.onchange = () => Storage.set(AUTO_SEND, auto.checked);
  details.ontoggle = () => {
    if (details.open && !draft.expanded) root.scrollIntoView({ block: 'nearest' });
    draft.expanded = details.open;
  };
  input.value = draft.text;
  input.oninput = () => {
    draft.text = input.value;
    practice();
  };
  get('#copy-prompt').onclick = () => copy(input.value.trim());
  get('#ask-ai').onclick = () => send(null);

  async function send(clip) {
    if (capture || request || !configured) return;
    const text = clip ? '' : input.value.trim();
    if (!clip && !text) {
      status.textContent = '先写一句英语。';
      input.focus();
      return;
    }
    interrupt();
    practice();
    const controller = (request = new AbortController());
    status.textContent = clip ? '外教正在听你的录音…' : '外教正在回复…';
    panel.disabled = true;
    try {
      await submit(text, clip, controller.signal);
    } catch (e) {
      if (controller.signal.aborted) return;
      request = null;
      panel.disabled = false;
      status.textContent = e.message;
      if (clip && e.message.includes('文字输入')) details.open = true;
    }
  }
  function idle() {
    if (draft.clip) {
      controls.innerHTML = `<div class="inline clip-actions">${clipButton('preview-voice', draft.clip, '回听录音')}
        <button class="pill" id="redo-voice">${icon('RotateCcw', 15)} 重录</button>
        <button class="primary" id="send-voice" ${configured ? '' : 'disabled'}>${icon('Sparkles', 16)} ${scene ? '发送语音回复' : '发给外教听音点评'}</button></div>`;
      get('#preview-voice').onclick = (e) => play(draft.clip, e.currentTarget);
      get('#redo-voice').onclick = record;
      get('#send-voice').onclick = () => send(draft.clip);
    } else {
      controls.innerHTML = `<button class="primary" id="record-voice">${icon('Mic', 22)} 点击开口说</button>`;
      get('#record-voice').onclick = record;
    }
  }
  function stopped() {
    clearInterval(timer);
    controls.innerHTML = '<span class="voice-pending">正在处理录音…</span>';
  }
  async function record() {
    if (request || capture) return;
    interrupt();
    discardAnswer();
    releaseClip(draft.clip);
    draft.clip = null;
    status.textContent = '';
    const { signal } = (capture = new AbortController());
    controls.innerHTML = '<span class="voice-pending">请允许使用麦克风…</span>';
    try {
      const clip = await captureAudio({
        signal,
        onStart(stop) {
          practice();
          const started = performance.now();
          controls.innerHTML = `<button class="primary voice-recording" id="stop-voice">${icon('Square', 15)}
            停止录音 · <time>00:00</time><span class="sound-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span></button>`;
          const clock = get('#stop-voice time');
          get('#stop-voice').onclick = stop;
          timer = setInterval(() => {
            clock.textContent = formatTime(Math.min(30, (performance.now() - started) / 1000));
          }, 150);
        },
        onStop: stopped,
      });
      if (signal.aborted) {
        releaseClip(clip);
        return;
      }
      draft.clip = clip;
      capture = null;
      idle();
      if (auto.checked && configured) send(clip);
      else if (!configured) status.textContent = '可在本机回听，配置 AI Key 后即可发送。';
    } catch (e) {
      if (signal.aborted) return;
      capture = null;
      clearInterval(timer);
      idle();
      status.textContent = e.message + ' 也可切换文字输入。';
    }
  }
  function cancel() {
    clearInterval(timer);
    capture?.abort();
    request?.abort();
    capture = request = null;
    panel.disabled = false;
    status.textContent = '';
    idle();
  }
  idle();
  return {
    cancel,
    get recording() {
      return !!capture;
    },
    dispose() {
      clearInterval(timer);
      capture?.abort();
      request?.abort();
    },
  };
}
