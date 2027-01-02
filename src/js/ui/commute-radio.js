import { formatTime, keyOf, readLesson, mediaUrl } from '../data/catalog.js';
import { bindMediaSession, mediaState } from '../core/media-session.js';
import { WakeLockManager } from '../utils/wake-lock-manager.js';
import { state, dueItems, trackStudy } from '../utils/study-state.js';
import { nextLesson } from '../utils/study-plan.js';
import { $, icon, tool } from './studio.js';

export function mountRadio(all, { current, stop, restore } = {}) {
  const host = $('.studio-header > .inline') || $('.reader-bar .left-tools');
  host.insertAdjacentHTML(
    'afterbegin',
    `<button class="pill" id="radio" aria-label="磨耳朵" title="磨耳朵">${icon('Radio', 18)}<span>磨耳朵</span></button>`
  );
  const sheet = document.createElement('dialog');
  sheet.className = 'studio radio-sheet';
  sheet.setAttribute('aria-label', '通勤连播');
  sheet.innerHTML = `<div class="row"><h2>${icon('Radio', 22)} 通勤连播</h2>${tool('close-radio', '关闭电台', 'X')}</div>
    <label class="radio-source">播放列表<select id="radio-source">
      <option value="book">当前分册连播</option><option value="completed">已学课程复听</option>
      <option value="saved">难句 &amp; 待复习精听</option></select></label>
    <section class="now-playing">
      <div class="kicker" id="station"></div><h3 id="radio-title"></h3>
      <p id="radio-line" lang="en"></p>
      <div class="transport inline">${tool('radio-prev', '上一句', 'SkipBack')}${tool('radio-play', '播放', 'Play')}${tool('radio-next', '下一句', 'SkipForward')}</div>
      <small id="radio-status" role="status"></small>
    </section>
    <div class="radio-options">
      <label>每句播放<select id="radio-repeat"><option value="1">1 遍</option><option value="2">2 遍</option></select></label>
      <label>播放速度<select id="radio-speed">${[0.75, 1, 1.25, 1.5].map((n) => `<option value="${n}" ${n === 1 ? 'selected' : ''}>${n === 1 ? '1.0' : n}x</option>`).join('')}</select></label>
      <button id="radio-gap" class="pill" aria-pressed="false">${icon('Repeat', 14)} 跟读留白 1.2x</button>
      <label>睡眠定时 <time id="countdown"></time><select id="radio-sleep"><option value="0">关闭</option><option value="15">15 分钟</option><option value="30">30 分钟</option></select></label>
    </div>
    <audio id="radio-player" playsinline preload="metadata"></audio>`;
  document.body.append(sheet);
  const audio = $('#radio-player'),
    source = $('#radio-source'),
    gapButton = $('#radio-gap'),
    speed = $('#radio-speed'),
    sleep = $('#radio-sleep'),
    toggle = $('#radio-play'),
    status = $('#radio-status');
  const wake = new WakeLockManager();
  const byKey = new Map(all.map((l) => [keyOf(l), l]));
  let list = [],
    lines = [],
    track = 0,
    index = 0,
    pass = 1,
    run = 0,
    loading = 0,
    frame,
    gap,
    alarm,
    deadline,
    active = false,
    shadow = false,
    ready = false,
    loaded;
  const handlers = { play, pause, previoustrack: () => move(-1), nexttrack: () => move(1) };
  trackStudy(() => active);
  function transport() {
    for (const btn of sheet.querySelectorAll('.transport button')) btn.disabled = !ready;
    const label = active ? '暂停' : '播放';
    toggle.title = label;
    toggle.setAttribute('aria-label', label);
    toggle.innerHTML = icon(active ? 'Pause' : 'Play', 24);
    if (sheet.open) mediaState(active);
  }
  function pause() {
    run++;
    active = false;
    clearTimeout(gap);
    gap = null;
    cancelAnimationFrame(frame);
    audio.pause();
    wake.disable();
    transport();
    if (ready) status.textContent = '已暂停';
  }
  function show(seek = true) {
    const line = lines[index],
      lesson = byKey.get(keyOf(line));
    if (lesson !== loaded) {
      loaded = lesson;
      audio.src = mediaUrl(lesson);
      bindMediaSession(lesson, handlers);
    }
    $('#station').textContent =
      `BOOK ${line.book} · L${line.lessonId} · ${index + 1} / ${lines.length}`;
    $('#radio-title').textContent = lesson.title;
    $('#radio-line').textContent = line.en;
    if (seek) audio.currentTime = line.start;
    status.textContent = '准备就绪';
    transport();
  }
  async function load(trackIndex, fromEnd = false) {
    const token = ++loading;
    ready = false;
    track = trackIndex;
    audio.pause();
    transport();
    status.textContent = '载入课文…';
    try {
      const items = source.value === 'saved' ? list : (await readLesson(list[track])).sentences;
      if (loading !== token || !sheet.open) return;
      if (!items.length) throw new Error();
      lines = items;
      index = fromEnd ? lines.length - 1 : 0;
      ready = true;
      show();
      if (active) play();
    } catch {
      if (loading !== token) return;
      pause();
      status.textContent = '无法载入，请检查连接或切换播放列表。';
    }
  }
  function choose() {
    loading++;
    pause();
    loaded = null;
    pass = 1;
    ready = false;
    bindMediaSession(null);
    $('#station').textContent = $('#radio-title').textContent = $('#radio-line').textContent = '';
    if (source.value === 'saved') {
      const set = new Map([...dueItems(), ...state.saved_sentences].map((l) => [l.id, l]));
      list = [...set.values()].filter(
        (l) => l.source !== 'ai' && l.source !== 'word' && byKey.has(keyOf(l))
      );
    } else if (source.value === 'completed')
      list = all.filter((l) => state.completed_lessons[keyOf(l)]);
    else {
      const start =
        current?.() ||
        byKey.get(state.last_session && keyOf(state.last_session)) ||
        nextLesson(all, state) ||
        all[0];
      list = all.filter((l) => l.book === start.book && l.lessonId >= start.lessonId);
    }
    if (!list.length) {
      transport();
      $('#radio-title').textContent =
        source.value === 'saved' ? '还没有原音难句' : '还没有已学课程';
      status.textContent =
        source.value === 'saved' ? '仅播放带课文原音的收藏和到期句。' : '先在课文里标记学完。';
      return;
    }
    load(0);
  }
  function move(delta, repeat = false) {
    if (!ready) return;
    clearTimeout(gap);
    gap = null;
    cancelAnimationFrame(frame);
    if (!repeat) pass = 1;
    const next = index + delta;
    if (next >= 0 && next < lines.length) index = next;
    else if (source.value === 'saved') index = next < 0 ? lines.length - 1 : 0;
    else {
      const dest = track + delta;
      if (source.value === 'book' && (dest < 0 || dest >= list.length)) {
        if (dest >= list.length) {
          pause();
          status.textContent = '本册已播完';
          return;
        }
        index = 0;
      } else return load((dest + list.length) % list.length, delta < 0);
    }
    show();
    if (active) play();
  }
  function advance() {
    gap = null;
    if (!active) return;
    if (pass < +$('#radio-repeat').value) {
      pass++;
      move(0, true);
    } else move(1);
  }
  function tick() {
    cancelAnimationFrame(frame);
    if (!active || !ready || gap) return;
    const line = lines[index];
    if (!audio.seeking && (audio.ended || audio.currentTime >= line.end - 0.012)) {
      // Keep a continuous MP3 running across adjoining timestamps.
      const next = lines[index + 1];
      if (
        !shadow &&
        pass >= +$('#radio-repeat').value &&
        next &&
        keyOf(line) === keyOf(next) &&
        Math.abs(next.start - line.end) < 0.01 &&
        !audio.ended
      ) {
        pass = 1;
        index++;
        show(false);
        status.textContent = `第 1 遍 · ${speed.value}x`;
        frame = requestAnimationFrame(tick);
        return;
      }
      audio.pause();
      if (shadow) {
        status.textContent = '跟读留白 · 1.2x';
        gap = setTimeout(advance, (line.end - line.start) * 1200);
      } else advance();
      return;
    }
    frame = requestAnimationFrame(tick);
  }
  function play() {
    if (!ready || gap) return;
    const token = ++run;
    active = true;
    const line = lines[index];
    if (audio.currentTime >= line.end - 0.012 || audio.currentTime < line.start)
      audio.currentTime = line.start;
    audio.defaultPlaybackRate = audio.playbackRate = +speed.value;
    if (!wake.isEnabled)
      wake.enable().then(() => {
        if (!active) wake.disable();
      });
    status.textContent = `第 ${pass} 遍 · ${speed.value}x`;
    transport();
    audio
      .play()
      .then(tick)
      .catch((e) => {
        if (run !== token || e.name === 'AbortError') return;
        pause();
        status.textContent = '播放失败，请检查网络后重试。';
      });
  }
  function timer() {
    clearInterval(alarm);
    deadline = Date.now() + Number(sleep.value) * 60000;
    const counter = $('#countdown');
    counter.textContent = '';
    if (sleep.value === '0') return;
    const check = () => {
      const seconds = Math.ceil((deadline - Date.now()) / 1000);
      if (seconds <= 0) {
        pause();
        status.textContent = '睡眠定时已结束';
        clearInterval(alarm);
        counter.textContent = '';
        sleep.value = '0';
      } else counter.textContent = formatTime(seconds);
    };
    check();
    alarm = setInterval(check, 1000);
  }
  $('#radio').onclick = () => {
    stop?.();
    window.speechSynthesis?.cancel();
    sheet.showModal();
    choose();
  };
  source.onchange = choose;
  sleep.onchange = timer;
  toggle.onclick = () => (active ? pause() : play());
  gapButton.onclick = () => {
    shadow = !shadow;
    gapButton.setAttribute('aria-pressed', shadow);
    if (!shadow && gap) {
      clearTimeout(gap);
      advance();
    }
  };
  speed.onchange = () => {
    audio.playbackRate = +speed.value;
    if (active && !gap) status.textContent = `第 ${pass} 遍 · ${speed.value}x`;
  };
  $('#radio-next').onclick = handlers.nexttrack;
  $('#radio-prev').onclick = handlers.previoustrack;
  audio.onloadedmetadata = () => {
    if (ready) audio.currentTime = lines[index].start;
  };
  audio.ontimeupdate = audio.onended = tick;
  $('#close-radio').onclick = () => sheet.close();
  window.addEventListener('pagehide', () => {
    if (sheet.open) sheet.close();
  });
  sheet.onclose = () => {
    loading++;
    pause();
    sleep.value = '0';
    timer();
    audio.removeAttribute('src');
    audio.load();
    if (restore) restore();
    else bindMediaSession(null);
  };
}
