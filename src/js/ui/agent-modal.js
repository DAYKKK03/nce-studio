import { $, esc, tool, toast } from './studio.js';
import { aiConfig, askAI } from '../utils/ai-client.js';
import { applyFeedback } from '../utils/study-state.js';
import {
  tasks,
  buildAgentPacket,
  buildAgentMarkdown,
  parseAgentReply,
} from '../utils/agent-bridge.js';
import { sync } from '../utils/cloud-sync.js';

function download(ext, body) {
  const link = document.createElement('a');
  link.download = 'nce-study.' + ext;
  const type = ext === 'json' ? 'application/json' : 'text/markdown';
  link.href = URL.createObjectURL(new Blob([body], { type }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function preview({ plan, coachNote, notes, focusSentences }) {
  const keys = Object.keys(notes);
  return [
    plan
      ? `<strong>🧭 ${esc(plan.stageTitle)} · ${plan.lessonKeys.length} 课</strong>
      <p>${esc(plan.goal)}</p><p>${esc(plan.nextAction)}</p>`
      : '',
    coachNote ? `<p>教练评语 · ${esc(coachNote)}</p>` : '',
    keys.length ? `<p>📖 专属讲义 · ${keys.join('、')}</p>` : '',
    focusSentences.length ? `<p>⭐ 重点难句 · ${focusSentences.length} 句加入今日待复习</p>` : '',
  ].join('');
}

export function agentModal(list, current, action, lessonOnly = false) {
  const modal = document.createElement('dialog');
  modal.id = 'agent-modal';
  modal.className = 'studio';
  modal.setAttribute('aria-label', 'Agent 学习助手');
  modal.innerHTML = `<div class="row"><h2>Agent 学习助手</h2>${tool('agent-close', '关闭', 'X')}</div>
    <div class="segments"><button data-panel="export">📤 导出学情</button>
      <button data-panel="import">📥 导入反馈</button></div>
    <section id="agent-export">
      <label>学情范围<select id="agent-scope">
        <option value="stage">当前阶段学情</option>
        <option value="lesson">当前这一课 · Book ${current.book} L${current.lessonId} ${esc(current.title)}</option>
        <option value="weak">全部薄弱难句</option>
      </select></label>
      <label>交给 Agent 的任务<select id="agent-task">${Object.entries(tasks)
        .map(([key, title]) => `<option value="${key}">${title}</option>`)
        .join('')}</select></label>
      <textarea id="agent-packet" aria-label="学情预览" readonly rows="6"></textarea>
      <button id="agent-copy" class="primary">📋 一键复制（发给 ChatGPT / Gemini）</button>
      <div class="row"><button class="pill" id="agent-md">⬇ 下载 .md</button>
      <button class="pill" id="agent-json">⬇ 导出 .json</button></div>
    </section>
    <section id="agent-import" hidden>
      <label>粘贴 Agent 的完整回复
        <textarea id="agent-reply" rows="7" placeholder="直接粘贴整段回复，自动识别 nce-sync 或 JSON。" spellcheck="false"></textarea>
      </label>
      <button class="pill" id="agent-parse">解析预览</button>
      <div id="agent-preview" hidden></div>
      <button class="primary" id="agent-apply" hidden>应用并同步云端</button>
    </section>
    <p id="agent-status" role="status"></p>`;
  document.body.append(modal);
  const get = (id) => $('#agent-' + id, modal);
  const scope = get('scope'),
    task = get('task'),
    packet = get('packet'),
    reply = get('reply'),
    summary = get('preview'),
    apply = get('apply'),
    status = get('status');
  let active,
    changes,
    json,
    source = 'agent';
  const buttons = modal.querySelectorAll('#agent-export button');
  function reset() {
    active?.abort();
    active = new AbortController();
    changes = null;
    summary.hidden = apply.hidden = true;
    status.textContent = '';
    return active.signal;
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(packet.value);
      status.textContent = '已复制。发给 Agent 后，把完整回复粘贴到「导入反馈」。';
    } catch {
      packet.select();
      status.textContent = '已选中学情，请手动复制。';
    }
  }
  async function prepare(autoCopy = false) {
    const signal = reset();
    packet.value = '正在整理学情和课文…';
    for (const btn of buttons) btn.disabled = true;
    try {
      const data = await buildAgentPacket(list, current, scope.value, task.value, signal);
      if (signal.aborted) return;
      json = JSON.stringify(data, null, 2);
      packet.value = buildAgentMarkdown(data);
      for (const btn of buttons) btn.disabled = false;
      if (autoCopy) await copy();
    } catch (error) {
      if (!signal.aborted) packet.value = error.message;
    }
  }
  async function parse(diagnose = false) {
    const signal = reset();
    source = diagnose ? 'ai' : 'agent';
    try {
      if (diagnose) {
        status.textContent = '正在根据当前阶段学情生成诊断…';
        const data = await buildAgentPacket(list, current, 'stage', 'plan', signal);
        if (signal.aborted) return;
        const text = await askAI(buildAgentMarkdown(data), signal);
        if (signal.aborted) return;
        reply.value = text;
      }
      status.textContent = '正在核对课号和难句…';
      const result = await parseAgentReply(reply.value, list, signal);
      if (signal.aborted) return;
      if (diagnose && (!result.plan || !result.coachNote))
        throw new Error('这次诊断缺少计划或评语，请重试。');
      changes = result;
      reply.scrollTop = 0;
      summary.innerHTML = preview(result);
      summary.hidden = apply.hidden = false;
      status.textContent = '';
      apply.scrollIntoView({ block: 'nearest' });
    } catch (error) {
      if (!signal.aborted) status.textContent = error.message;
    }
  }
  function show(panel, autoCopy = false) {
    if (panel === 'import') reset();
    for (const btn of modal.querySelectorAll('[data-panel]')) {
      const selected = btn.dataset.panel === panel;
      btn.setAttribute('aria-pressed', selected);
      get(btn.dataset.panel).hidden = !selected;
    }
    if (panel === 'export') prepare(autoCopy);
  }
  for (const btn of modal.querySelectorAll('[data-panel]'))
    btn.onclick = () => show(btn.dataset.panel);
  scope.onchange = () => {
    task.value = { stage: 'plan', lesson: 'notes', weak: 'practice' }[scope.value];
    prepare();
  };
  task.onchange = () => prepare();
  get('copy').onclick = copy;
  get('md').onclick = () => download('md', packet.value);
  get('json').onclick = () => download('json', json);
  get('parse').onclick = () => parse();
  reply.oninput = reset;
  apply.onclick = () => {
    if (!changes) return;
    const saved = applyFeedback(changes, source);
    modal.close();
    if (!saved) return;
    toast(sync.email ? '已应用反馈 · ' + sync.status : '反馈已保存到本机，登录后可同步云端');
  };
  get('close').onclick = () => modal.close();
  modal.onclose = () => {
    active?.abort();
    modal.remove();
  };
  if (lessonOnly) {
    scope.value = 'lesson';
    task.value = 'notes';
  }
  modal.showModal();
  if (action === 'diagnose') {
    if (aiConfig().apiKey) {
      show('import');
      parse(true);
    } else {
      show('export');
      status.textContent =
        '还没配置 AI 密钥。可直接复制学情发给 ChatGPT 或 Gemini，也可在课文「AI 开口」里配置。';
    }
  } else show(action === 'import' ? 'import' : 'export', action === 'copy');
}
