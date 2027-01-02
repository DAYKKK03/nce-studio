import { mountRadio } from './ui/commute-radio.js';
import { bindMediaSession, mediaState } from './core/media-session.js';
import { aiCoach } from './ui/ai-coach.js';
import {
  catalog,
  readLesson,
  requestedLesson,
  formatTime,
  keyOf,
  lessonUrl,
} from './data/catalog.js';
import { state, complete, markMastery, prefer, visit, star, starred } from './utils/study-state.js';
import { StudioPlayer } from './core/studio-player.js';
import {
  mount,
  toast,
  hideToast,
  $,
  esc,
  icon,
  tool,
  books,
  brand,
  syncButton,
  themeButton,
  goal,
  tabs,
} from './ui/studio.js';
import { audioDock } from './ui/audio-dock.js';
import { focusChallenge } from './ui/focus-challenge.js';
import {
  lessonVocabulary,
  loadLessonGuide,
  prefetchBook1Guide,
  refineGuide,
} from './data/lesson-guides.js';
import { guideCard } from './ui/guide-card.js';
import { lamps, nextLesson } from './utils/study-plan.js';
import { LessonNotes } from './ui/lesson-notes.js';
import { LessonWords } from './ui/lesson-words.js';
import { Storage } from './utils/storage.js';

const modes = [
  ['read', 'Headphones', '① 精听'],
  ['challenge', 'Zap', '② 重点闯关'],
  ['ai', 'Sparkles', '③ AI 开口'],
  ['notes', 'BookText', '讲解'],
  ['words', 'Layers', '单词'],
];
const main = $('main');
async function init() {
  const all = await catalog();
  const lesson = requestedLesson(all);
  if (!lesson) throw new Error('没有找到对应课程');
  const { book, lessonId, title, filename } = lesson;
  const [{ subtitle, sentences, intro }, vocabulary] = await Promise.all([
    readLesson(lesson),
    lessonVocabulary(lesson).catch(() => []),
    book === 1 ? prefetchBook1Guide() : Promise.resolve(),
  ]);
  let guide = await loadLessonGuide(lesson, sentences, vocabulary);
  document.title = `L${lessonId} ${title} · NCE Studio`;
  const key = keyOf(lesson);
  const old = Storage.get('lessonProgress', {})[`NCE${book}/${filename}`];
  const index = Number(
    new URLSearchParams(location.search).get('sentence') ??
      state.progress[key]?.sentenceIndex ??
      Math.max(0, (old?.idx || 0) - intro.length)
  );
  const start = sentences[index] ? index : 0;
  const player = new StudioPlayer($('#player'));
  player.lines = sentences;
  player.load(lesson, sentences[start].start);
  const notes = new LessonNotes(lesson, all, () => guide, sentences);
  const words = new LessonWords(
    'NCE' + book,
    filename
      .split('－')[0]
      .split('&')
      .map((n) => n.padStart(3, '0'))
  );
  let railBook = book,
    mode = 'read',
    dispose,
    blind = false;
  main.innerHTML = `<aside id="rail"><div class="rail-head">${brand}${syncButton}</div>
      <div id="rail-books"></div><nav id="rail-list" aria-label="课程目录"></nav>
      <footer><div id="daily">${goal()}</div><a href="saved.html">${icon('Star', 17)} 难句本</a>
      <button data-settings>${icon('Cloud', 17)} 同步设置</button><a href="vocabulary.html">${icon('Layers', 17)} 词卡</a></footer>
    </aside>
    <div class="reader">
      <header class="reader-bar"><div class="inline left-tools">${tool('collapse', '折叠课程目录', 'PanelLeft')}
        <a class="back" href="book.html?book=${book}">${icon('ChevronLeft', 20)} L${lessonId}</a>
        <div class="mini-sync">${syncButton}</div></div>
        <div class="segments modes">${modes.map(([id, name, label]) => `<button data-mode="${id}" aria-pressed="${id === 'read'}">${icon(name, 16)}${label}</button>`).join('')}</div>
        <div class="inline right-tools"><div class="segments languages">${[
          ['en', '纯英'],
          ['both', '双语'],
          ['cn', '纯中'],
        ]
          .map(([id, label]) => `<button data-language="${id}">${label}</button>`)
          .join('')}</div>
        ${tool('mask', '盲听遮罩', 'Eye', 'aria-pressed="false"')}${themeButton}</div></header>
      <section id="read" class="column">
        <div class="row headline"><div><div class="kicker">BOOK ${book} · LESSON ${lessonId}</div>
          <h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div><button class="pill" id="complete"></button></div>
        <div class="lesson-extra"><details id="intro"><summary>开场与问题</summary>${intro.map((l, i) => `<button data-intro="${i}"><span class="en">${esc(l.en)}</span><span class="cn">${esc(l.cn)}</span></button>`).join('')}</details><button id="lesson-export">📤 导出本课</button></div>
        <details class="surface" id="lesson-guide" aria-label="本课重点导览卡" open></details>
        <div id="stream">${sentences
          .map(
            (line, i) => `<article class="sentence" data-index="${i}">
          <span class="marker">${icon('AudioLines', 20)}</span>
          <div class="copy"><button class="play-line" aria-label="点读第 ${i + 1} 句"></button>
            <span class="en"></span><span class="cn">${esc(line.cn)}</span></div>
        </article>`
          )
          .join('')}</div>
        <div id="actions" class="inline">${tool('repeat', '单句循环', 'Repeat')}${tool('star', '收藏难句', 'Star')}${tool('mic', '跟读录音', 'Mic')}</div>
        <div class="row lesson-skip">${[-1, 1]
          .map((n) => {
            const target = all[all.indexOf(lesson) + n];
            return target
              ? `<a class="pill" href="${lessonUrl(target)}">${n === 1 ? '下一课 →' : '← 上一课'}</a>`
              : '<span></span>';
          })
          .join('')}</div>
      </section>
      <section class="column" id="challenge" hidden></section>
      <section class="column" id="notes" hidden><article class="surface" id="notesContent"></article></section>
      <section class="column" id="words" hidden><div class="row"><h2>本课单词</h2><a class="pill" href="vocabulary.html?book=${book}&lesson=${lessonId}">词卡与听写 ${icon('ArrowRight', 15)}</a></div><div id="wordsContent"></div></section>
      <section class="column" id="ai" hidden></section>
      <div id="dock"></div>
      ${tabs('index')}
    </div>`;
  const rows = [...document.querySelectorAll('.sentence')];
  const meta = document.createElement('div');
  meta.className = 'lesson-meta';
  $('.headline').after(meta);
  meta.append($('#mastery-template').content.cloneNode(true), $('.lesson-extra'));
  const lampButtons = document.querySelectorAll('[data-lamp]');
  const nextStep = document.createElement('a');
  nextStep.className = 'stage-next pill';
  meta.after(nextStep);
  function renderNext() {
    nextStep.hidden = !lamps.every((lamp) => state.mastery[key]?.[lamp]);
    if (nextStep.hidden) return;
    const target = nextLesson(all, state);
    nextStep.href = target === lesson ? 'index.html' : lessonUrl(target);
    nextStep.textContent =
      target === lesson
        ? '🎉 通关下一步 · 查看计划 →'
        : `🎉 通关下一步 · Book ${target.book} L${target.lessonId} →`;
  }
  function light(lamp) {
    if (markMastery(key, lamp).allCleared) toast('🎉 三灯全亮！本课已达标通关，可以进入下一课了');
  }
  for (const btn of lampButtons)
    btn.onclick = () => {
      if (btn.dataset.target === 'read') focusRow(player.index);
      else switchMode(btn.dataset.target);
    };
  const spoken = () => light('spoken');
  const dock = audioDock(player, go, spoken);
  const card = guideCard($('#lesson-guide'), rows, sentences, {
    pause: () => player.pause(),
    switchMode,
    refine: (signal) => refineGuide(lesson, sentences, guide.vocabulary, signal),
  });
  card.render(guide);
  let guideRevision = state.aiGuides[key]?.updatedAt;
  async function refreshGuide() {
    if (
      guide.note === state.customNotes[key]?.markdown &&
      guideRevision === state.aiGuides[key]?.updatedAt
    )
      return;
    guide = await loadLessonGuide(lesson, sentences, vocabulary);
    guideRevision = state.aiGuides[key]?.updatedAt;
    card.render(guide);
  }
  player.beforePlay = card.stop;
  player.audio.addEventListener('playing', () => {
    if (mode === 'read' && !player.slice) focusRow(player.index);
  });
  const checkListening = () => {
    const audio = player.audio;
    if (mode !== 'read' || audio.paused || audio.seeking || player.slice) return;
    if (
      audio.currentTime >= 0.8 * (audio.duration || lesson.duration) ||
      audio.currentTime >= sentences.at(-1).start
    )
      light('listened');
  };
  for (const event of ['playing', 'timeupdate'])
    player.audio.addEventListener(event, checkListening);
  function renderRail(scroll = false) {
    $('#rail-books').innerHTML = books(railBook);
    $('#rail-list').innerHTML = all
      .filter((l) => l.book === railBook)
      .map(
        (l) => `<a href="${lessonUrl(l)}" ${keyOf(l) === key ? 'aria-current="page"' : ''}>
      <span>${String(l.lessonId).padStart(2, '0')}</span><strong>${esc(l.title)}</strong>
      ${state.completed_lessons[keyOf(l)] ? icon('CircleCheck', 15) : `<time>${formatTime(l.duration)}</time>`}</a>`
      )
      .join('');
    if (scroll) {
      const selected = $('#rail-list [aria-current]');
      $('#rail-list').scrollTop = selected ? selected.offsetTop - 100 : 0;
    }
  }
  function labels() {
    renderNext();
    for (const btn of lampButtons)
      btn.setAttribute('aria-pressed', !!state.mastery[key]?.[btn.dataset.lamp]);
    const done = !!state.completed_lessons[key];
    $('#complete').innerHTML = icon('Check', 16) + (done ? '已学完' : '标记学完');
    $('#complete').classList.toggle('done', done);
    $('#complete').setAttribute('aria-pressed', done);
    $('#star').setAttribute('aria-pressed', starred(sentences[player.index].id));
    $('#star').classList.toggle('starred', starred(sentences[player.index].id));
    const lang = state.preferences.languageMode;
    $('#read').dataset.language = lang;
    document
      .querySelectorAll('[data-language]')
      .forEach((btn) => btn.setAttribute('aria-pressed', btn.dataset.language === lang));
    dock.controls();
  }
  function focusRow(i, smooth = true) {
    const box = rows[i].getBoundingClientRect();
    if (
      box.top < $('.reader-bar').offsetHeight + 12 ||
      box.bottom > $('#dock').getBoundingClientRect().top - 12
    )
      rows[i].scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'instant' });
  }
  player.select = (i) => {
    if (i === player.index || !rows[i]) return;
    rows[player.index]?.classList.remove('active');
    player.index = i;
    rows[i].classList.add('active');
    rows[i].append($('#actions'));
    labels();
    visit(lesson, i);
    if (mode === 'read' && !initializing) focusRow(i);
  };
  function go(i) {
    if (
      player.loop &&
      (sentences[i].start < player.loop.start || sentences[i].start >= player.loop.end)
    )
      dock.reset();
    player.pause();
    player.select(i);
    player.play(sentences[i].start);
  }
  function switchMode(next) {
    if (mode === next) return;
    dispose?.();
    dispose = null;
    hideToast();
    player.pause();
    card.stop();
    dock.voice.close();
    dock.reset();
    mode = next;
    for (const [id] of modes) {
      $('#' + id).hidden = id !== next;
      $(`[data-mode="${id}"]`).setAttribute('aria-pressed', id === next);
    }
    $('#dock').hidden = next !== 'read';
    $('.reader').dataset.view = next;
    window.scrollTo(0, 0);
    if (next === 'ai') dispose = aiCoach($('#ai'), lesson, sentences, spoken, guide, nextStep);
    if (next === 'challenge')
      dispose = focusChallenge($('#challenge'), sentences, guide, {
        key,
        lesson,
        replay: (l) => player.replay(l),
        stop: () => {
          player.pause();
          card.stop();
        },
        pronounce: card.pronounce,
        coach: () => switchMode('ai'),
        exit: () => switchMode('read'),
        finish: () => light('challenged'),
        visit: (i) => visit(lesson, i),
      });
    if (next === 'challenge') $('#challenge').prepend(nextStep);
    if (next === 'read') {
      meta.after(nextStep);
      player.seek(sentences[player.index].start);
    }
    if (next === 'notes') notes.loadNotes();
    if (next === 'words' && !words.isLoaded()) words.loadWords();
  }
  $('#lesson-export').onclick = () => notes.open('export');
  $('#collapse').onclick = (e) => {
    const collapsed = main.classList.toggle('collapsed');
    e.currentTarget.setAttribute('aria-expanded', !collapsed);
    if (!collapsed) renderRail(true);
  };
  $('#rail-books').onclick = (e) => {
    if (e.target.dataset.book) {
      railBook = +e.target.dataset.book;
      renderRail(true);
    }
  };
  $('.modes').onclick = (e) => {
    const btn = e.target.closest('button');
    if (btn) switchMode(btn.dataset.mode);
  };
  $('.languages').onclick = (e) => {
    if (e.target.dataset.language) prefer({ languageMode: e.target.dataset.language });
  };
  $('#mask').onclick = (e) => {
    blind = !blind;
    $('#read').classList.toggle('blind', blind);
    document.querySelectorAll('.reveal').forEach((el) => el.classList.remove('reveal'));
    e.currentTarget.setAttribute('aria-pressed', blind);
    e.currentTarget.innerHTML = icon(blind ? 'EyeOff' : 'Eye');
  };
  $('#complete').onclick = () => complete(key, !state.completed_lessons[key]);
  $('#star').onclick = () => star(sentences[player.index]);
  $('#repeat').onclick = dock.repeat;
  $('#mic').onclick = () => dock.voice.toggle(sentences[player.index]);
  $('#stream').onclick = (e) => {
    const copy = e.target.closest('.copy');
    if (!copy) return;
    const term = e.target.closest('[data-term]');
    if (term && (!blind || copy.classList.contains('reveal')))
      return card.pronounce(guide.keyWords[+term.dataset.term], true);
    if (blind) copy.classList.toggle('reveal');
    go(+copy.parentNode.dataset.index);
  };
  $('#intro').onclick = (e) => {
    const btn = e.target.closest('[data-intro]');
    if (btn) {
      if (blind) btn.classList.toggle('reveal');
      player.replay(intro[+btn.dataset.intro]);
    }
  };
  window.addEventListener('study-change', (e) => {
    if (e.detail === 'time') {
      $('#daily').innerHTML = goal();
      return;
    }
    if (['visit', 'challenge'].includes(e.detail)) return;
    if (['guide', 'agent', 'remote', 'tab', 'import'].includes(e.detail)) refreshGuide();
    labels();
    if (!['stars', 'preferences'].includes(e.detail)) renderRail();
    if (mode === 'notes') notes.loadNotes();
  });
  window.addEventListener('keydown', (e) => {
    if (
      mode !== 'read' ||
      $('dialog[open]') ||
      e.target.matches('input,select,textarea') ||
      e.metaKey ||
      e.altKey ||
      e.ctrlKey
    )
      return;
    if (e.code === 'Space' && !e.target.closest('#lesson-guide, .key-term, summary')) {
      e.preventDefault();
      player.toggle();
    }
    if (e.key === 'ArrowLeft') $('#prev').click();
    if (e.key === 'ArrowRight') $('#next').click();
  });
  renderRail(true);
  let initializing = true;
  player.select(start);
  initializing = false;
  mount();
  function bindLesson() {
    bindMediaSession(lesson, {
      play: () => player.play(player.audio.ended ? sentences[0].start : undefined),
      pause: () => player.pause(),
      previoustrack: () => go(Math.max(0, player.index - 1)),
      nexttrack: () => go(Math.min(sentences.length - 1, player.index + 1)),
    });
  }
  bindLesson();
  for (const event of ['play', 'pause'])
    player.audio.addEventListener(event, () => {
      if (!$('.radio-sheet[open]')) mediaState(!player.audio.paused);
    });
  mountRadio(all, {
    current: () => lesson,
    stop: () => {
      player.pause();
      card.stop();
      dock.voice.close();
    },
    restore: bindLesson,
  });
  // Always open at the top so the Focus Guide Card and 3 mastery lamps are immediately visible;
  // player.select(start) already prepares playback at the exact saved sentence.
  window.scrollTo(0, 0);
}
init().catch((e) => {
  main.innerHTML = `<p class="studio-page">${esc(e.message)} · <a href="index.html">返回学习</a></p>`;
});
