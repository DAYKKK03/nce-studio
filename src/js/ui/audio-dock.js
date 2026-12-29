import { formatTime } from '../data/catalog.js';
import { prefer, state } from '../utils/study-state.js';
import { recorder } from '../core/voice-recorder.js';
import { $, icon, tool, toast } from './studio.js';

export function audioDock(player, go, onRecording) {
  const dock = $('#dock'),
    audio = player.audio;
  dock.innerHTML = `<div id="compare" hidden></div><div class="wave-row"><time id="elapsed"></time>
    <div class="wave">${Array.from({ length: 170 }, (_, i) => `<i style="height:${Math.round(3 + 22 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.143) * Math.sin(i * 0.53)))}px"></i>`).join('')}
    <span id="range" hidden></span><input type="range" id="seek" aria-label="播放进度" min="0" step=".01"></div>
    <time id="duration"></time></div>
    <div class="transport row"><div class="inline">
    <select class="pill" aria-label="播放速度" id="speed">${[0.75, 1, 1.25, 1.5].map((n) => `<option value="${n}">${n === 1 ? '1.0' : n}x</option>`).join('')}</select>
    ${tool('prev', '上一句', 'SkipBack')}${tool('play', '播放', 'Play')}${tool('next', '下一句', 'SkipForward')}</div>
    <div class="inline"><button class="pill" id="shadow" title="每句结束后停顿 1.2 倍句长">跟读<span>1.2x</span></button>
    <button class="pill" id="ab" aria-label="A-B 复读">A-B<span>复读</span></button>
    <button class="pill" id="record" aria-label="录音对比">${icon('Mic', 16)}<span>录音对比</span></button></div></div>`;
  const voice = recorder(player, $('#record'), $('#compare'), onRecording);
  const current = () => player.lines[player.index];
  let point, playing, lastTime;
  const seek = $('#seek'),
    range = $('#range'),
    play = $('#play');
  player.refresh = () => {
    const total = audio.duration || player.lesson.duration;
    const t = audio.currentTime;
    if (lastTime !== t || seek.max !== String(total)) {
      seek.max = total;
      seek.value = t;
      $('.wave').style.setProperty('--played', (100 * t) / total + '%');
      $('#elapsed').textContent = formatTime(t);
      $('#duration').textContent = formatTime(total);
      lastTime = t;
    }
    const run = !audio.paused || !!player.gap;
    if (run !== playing) {
      playing = run;
      play.innerHTML = icon(run ? 'Pause' : 'Play', 21);
      play.title = run ? '暂停' : '播放';
      play.setAttribute('aria-label', play.title);
      document.body.classList.toggle('playing', run);
    }
  };
  function controls() {
    const loop = player.loop;
    $('#ab').setAttribute('aria-pressed', !!(loop || point));
    $('#ab').title = point
      ? '选到末句后再按一次，设置 B 点'
      : loop
        ? '清除复读区间'
        : '将本句开头设为 A 点';
    $('#ab').innerHTML = point ? 'A–…' : 'A-B<span>复读</span>';
    $('#shadow').setAttribute('aria-pressed', state.preferences.playMode === 'shadow');
    $('#speed').value = state.preferences.speed;
    audio.playbackRate = state.preferences.speed;
    range.hidden = !loop && !point;
    if (!range.hidden) {
      const { start, end } = loop || point;
      const total = audio.duration || player.lesson.duration;
      range.style.left = (start / total) * 100 + '%';
      range.style.width = loop ? ((end - start) / total) * 100 + '%' : '2px';
      range.title = `${formatTime(start)} – ${formatTime(end)}`;
      if (loop) range.dataset.label = 'A — B';
      else delete range.dataset.label;
    }
    const repeat = $('#repeat');
    if (repeat && current())
      repeat.setAttribute(
        'aria-pressed',
        loop?.start === current().start && loop.end === current().end
      );
    player.refresh();
  }
  function reset() {
    point = null;
    player.loop = null;
    controls();
  }
  function repeat() {
    if (player.loop?.start === current().start && player.loop.end === current().end) return reset();
    if (state.preferences.playMode === 'shadow') prefer({ playMode: 'normal' });
    point = null;
    player.loop = current();
    go(player.index);
    controls();
  }
  $('#ab').onclick = () => {
    if (player.loop) return reset();
    if (!point) {
      if (state.preferences.playMode === 'shadow') prefer({ playMode: 'normal' });
      point = current();
    } else {
      if (current().end <= point.start) {
        toast('请选择 A 点之后的句子');
        return;
      }
      player.loop = { ...point, end: current().end };
      point = null;
      go(player.loop.sentenceIndex);
    }
    controls();
  };
  $('#shadow').onclick = () => {
    const on = state.preferences.playMode !== 'shadow';
    if (player.gap) player.pause();
    if (on) reset();
    prefer({ playMode: on ? 'shadow' : 'normal' });
    controls();
  };
  $('#speed').onchange = (e) => {
    prefer({ speed: +e.target.value });
    controls();
  };
  $('#prev').onclick = () => go(Math.max(0, player.index - 1));
  $('#next').onclick = () => go(Math.min(player.lines.length - 1, player.index + 1));
  play.onclick = () => player.toggle();
  seek.oninput = () => {
    const t = +seek.value;
    if (player.loop && (t < player.loop.start || t >= player.loop.end)) reset();
    if (player.gap || player.slice) player.pause();
    player.seek(t);
    player.select(
      Math.max(
        0,
        player.lines.findLastIndex((l) => l.start <= t)
      )
    );
    player.refresh();
  };
  $('#record').onclick = () => voice.toggle(current());
  controls();
  return { voice, repeat, reset, controls };
}
