import { mediaUrl } from '../data/catalog.js';
import { state, trackStudy } from '../utils/study-state.js';
import { toast } from '../ui/studio.js';

export class StudioPlayer {
  constructor(audio) {
    this.audio = audio;
    this.refresh = () => {};
    this.select = () => {};
    this.beforePlay = () => {};
    this.tick = this.tick.bind(this);
    audio.addEventListener('play', () => {
      this.lock();
      this.tick();
    });
    audio.addEventListener('pause', () => {
      this.release();
      this.refresh();
    });
    audio.addEventListener('ended', () => {
      if (this.slice) {
        this.slice = null;
        return;
      }
      if (this.loop) this.play(this.loop.start);
    });
    audio.addEventListener('timeupdate', this.tick);
    audio.addEventListener('loadedmetadata', () => {
      if (this.startAt != null) audio.currentTime = this.startAt;
      this.startAt = null;
      this.refresh();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !audio.paused) this.lock();
    });
    trackStudy(() => !audio.paused || !!this.gap);
  }
  async lock() {
    try {
      if ((!this.wake || this.wake.released) && navigator.wakeLock) {
        this.wake = await navigator.wakeLock.request('screen');
        if (this.audio.paused) this.release();
      }
    } catch {
      /* Screen wake lock is optional. */
    }
  }
  release() {
    this.wake?.release().catch(() => {});
    this.wake = null;
  }
  load(lesson, start = 0) {
    this.pause();
    this.lesson = lesson;
    this.startAt = start;
    const url = mediaUrl(lesson);
    // Keep the same response mode when a new service worker claims a partially
    // loaded track. External media hosts may not expose CORS headers.
    if (new URL(url, location.href).origin === location.origin)
      this.audio.crossOrigin = 'anonymous';
    else this.audio.removeAttribute('crossorigin');
    this.audio.src = url;
    // A first direct visit can load before the service worker has claimed this page.
    if (
      import.meta.env.PROD &&
      'serviceWorker' in navigator &&
      !navigator.serviceWorker.controller
    ) {
      navigator.serviceWorker.ready.then((reg) => {
        reg.active?.postMessage({
          type: 'cache-lesson',
          urls: ['mp3', 'lrc'].map((ext) => new URL(mediaUrl(lesson, ext), location.href).href),
        });
      });
    }
    this.audio.playbackRate = state.preferences.speed;
    this.audio.currentTime = start;
  }
  seek(time) {
    if (this.audio.readyState === 0) this.startAt = time;
    this.audio.currentTime = time;
  }
  play(time) {
    clearTimeout(this.gap);
    this.gap = null;
    this.beforePlay();
    if (time != null) this.seek(time);
    this.audio.playbackRate = state.preferences.speed;
    this.audio.play().catch((err) => {
      if (err.name !== 'AbortError') toast('音频暂时无法播放，请检查网络或媒体路径。');
    });
  }
  pause() {
    clearTimeout(this.gap);
    this.gap = null;
    this.slice = null;
    this.audio.pause();
    this.refresh();
  }
  toggle() {
    if (!this.audio.paused || this.gap) return this.pause();
    this.play(this.audio.ended ? this.lines?.[0].start : undefined);
  }
  replay(line, lesson = this.lesson) {
    this.pause();
    if (this.lesson !== lesson) this.load(lesson, line.start);
    this.slice = line;
    this.play(line.start);
  }
  tick() {
    cancelAnimationFrame(this.frame);
    const t = this.audio.currentTime;
    if (!this.audio.paused && !this.audio.seeking) {
      if (this.slice) {
        if (t >= this.slice.end - 0.015) {
          this.pause();
          return;
        }
      } else if (this.loop && t >= this.loop.end - 0.015) {
        this.seek(this.loop.start);
        this.select(this.loop.sentenceIndex);
      } else if (this.lines) {
        const last = this.lines[this.index];
        if (
          !this.loop &&
          state.preferences.playMode === 'shadow' &&
          last &&
          t >= last.end - 0.015 &&
          this.index + 1 < this.lines.length
        ) {
          const next = this.index + 1;
          this.audio.pause();
          this.gap = setTimeout(
            () => {
              this.select(next);
              this.play(this.lines[next].start);
            },
            1200 * (last.end - last.start)
          );
        } else {
          const index = this.lines.findLastIndex((l) => l.start <= t + 0.01);
          if (index >= 0 && index !== this.index) this.select(index);
        }
      }
    }
    this.refresh();
    if (!this.audio.paused) this.frame = requestAnimationFrame(this.tick);
  }
}
