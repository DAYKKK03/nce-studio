/* global __NOTES__ */
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { keyOf } from '../data/catalog.js';
import { state } from '../utils/study-state.js';
import { agentModal } from './agent-modal.js';
import { $ } from './studio.js';

export function renderMarkdown(markdown) {
  // Keep prose and tables, never controls, remote embeds or app event attributes.
  return DOMPurify.sanitize(marked.parse(markdown), {
    ALLOWED_TAGS: [
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'p',
      'hr',
      'br',
      'ul',
      'ol',
      'li',
      'strong',
      'em',
      'b',
      'i',
      's',
      'del',
      'code',
      'pre',
      'blockquote',
      'a',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
    ],
    ALLOWED_ATTR: ['href', 'title'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  });
}

export class LessonNotes {
  constructor(lesson, all) {
    this.key = keyOf(lesson);
    this.file = `NCE${lesson.book}/${lesson.filename}.md`;
    this.open = (action) => agentModal(all, lesson, action, true);
  }

  async loadNotes() {
    const custom = state.customNotes[this.key]?.markdown;
    if (this.rendered && custom === this.custom) return;
    this.custom = custom;
    this.rendered = true;
    const content = $('#notesContent');
    const placeholder = !__NOTES__.includes(this.file);
    content.innerHTML = `<div class="note-tools">
      <strong>${custom ? '✨ Agent 专属讲义' : '📖 本课讲解'}</strong>
      <div class="inline">
        <button class="pill" id="note-export">${custom ? '📤 更新讲义' : '📤 复制给 Agent'}</button>
        <button class="pill" id="note-import">📥 导入讲义</button>
      </div></div><div class="note-body"></div>`;
    $('#note-export').onclick = () => this.open(custom ? 'export' : 'copy');
    $('#note-import').onclick = () => this.open('import');
    const body = $('.note-body', content);
    try {
      let text = custom;
      if (!text) {
        const response = await fetch(
          import.meta.env.BASE_URL + (placeholder ? 'default.md' : this.file)
        );
        if (!response.ok) throw new Error();
        text = await response.text();
      }
      body.replaceChildren(renderMarkdown(text));
    } catch {
      if (!body.isConnected) return;
      this.rendered = false;
      body.textContent = '讲解加载失败，请稍后再试。';
    }
  }
}
