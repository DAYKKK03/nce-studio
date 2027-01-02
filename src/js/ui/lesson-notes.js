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

function guideMarkdown(lesson, guide, sentences = []) {
  const core = (guide.keySentenceIndexes || []).map((i) => sentences[i]).filter(Boolean);
  const sections = [`# L${lesson.lessonId} ${lesson.title}`];
  if (guide.goal) sections.push(`> ${guide.goal}`);
  if (guide.points?.length) {
    sections.push(
      '## 核心句型\n\n' +
        guide.points
          .map(
            ({ title, explain, example }, i) =>
              `### ${i + 1}. ${title}\n\n${explain}\n\n> ${example}`
          )
          .join('\n\n')
    );
  }
  if (guide.keyWords?.length) {
    const rows = guide.keyWords
      .map((w) => `| **${w.word}** | ${w.phonetic ? `/${w.phonetic}/` : '—'} | ${w.meaning} |`)
      .join('\n');
    sections.push(`## 重点词汇\n\n| 单词 | 音标 | 释义 |\n| --- | --- | --- |\n${rows}`);
  }
  if (core.length) {
    sections.push(
      '## 核心原句\n\n' + core.map((line) => `- **${line.en}**\n  ${line.cn || ''}`).join('\n')
    );
  }
  if (guide.pitfall) sections.push(`## 避坑提醒\n\n${guide.pitfall}`);
  return sections.join('\n\n');
}

export class LessonNotes {
  constructor(lesson, all, getGuide = () => null, sentences = []) {
    this.lesson = lesson;
    this.key = keyOf(lesson);
    this.file = `NCE${lesson.book}/${lesson.filename}.md`;
    this.getGuide = getGuide;
    this.sentences = sentences;
    this.open = (action) => agentModal(all, lesson, action, true);
  }

  async loadNotes() {
    const custom = state.customNotes[this.key]?.markdown;
    const guide = this.getGuide();
    const version = `${custom || ''}|${guide?.source || ''}|${guide?.goal || ''}`;
    if (this.rendered && version === this.version) return;
    this.version = version;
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
        if (placeholder && guide) {
          text = guideMarkdown(this.lesson, guide, this.sentences);
        } else {
          const response = await fetch(
            import.meta.env.BASE_URL + (placeholder ? 'default.md' : this.file)
          );
          if (!response.ok) throw new Error();
          text = await response.text();
        }
      }
      body.replaceChildren(renderMarkdown(text));
    } catch {
      if (!body.isConnected) return;
      this.rendered = false;
      body.textContent = '讲解加载失败，请稍后再试。';
    }
  }
}
