// Direct checks against Vite source modules. No network provider or real microphone.
import { chromium } from 'playwright-core';
import { log } from 'node:console';
import process from 'node:process';
import assert from 'node:assert/strict';
const base = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(base);
  const results = await page.evaluate(async () => {
    const { captureAudio, releaseClip } = await import('./js/core/audio-capture.js');
    const { feedback, askAI } = await import('./js/utils/ai-client.js');
    const media = navigator.mediaDevices;
    const original = media.getUserMedia.bind(media);
    const tracks = [];
    media.getUserMedia = async (constraints) => {
      const stream = await original(constraints);
      tracks.push(...stream.getTracks());
      return stream;
    };
    const ended = () => tracks.every((t) => t.readyState === 'ended');
    const record = (onStart, signal = new AbortController().signal) =>
      captureAudio({
        signal,
        onStart,
        onStop() {
          if (!ended()) throw new Error('live mic');
        },
      });
    const short = await record((stop) => setTimeout(stop, 90)).catch((e) => e.message);
    const pending = new AbortController();
    const late = record(() => {}, pending.signal).catch((e) => e.name);
    pending.abort();
    const aborted = await late;
    const releasedEarly = ended();
    let start, stopTime;
    const clip = await captureAudio({
      signal: new AbortController().signal,
      onStart() {
        start = performance.now();
      },
      onStop() {
        stopTime = performance.now();
        if (!ended()) throw new Error('mic held during decoding');
      },
    });
    const encoded = atob(clip.wavBase64);
    const bytes = new Uint8Array(await clip.blob.arrayBuffer());
    const identical =
      bytes.length === encoded.length && bytes.every((byte, i) => encoded.charCodeAt(i) === byte);
    const { durationSec, sizeBytes } = clip;
    releaseClip(clip);
    const config = {
      baseUrl: 'https://coach.invalid/v1',
      model: 'fixture',
      apiKey: crypto.randomUUID(),
    };
    const signal = new AbortController().signal;
    const audio = { data: 'placeholder', format: 'wav' };
    const messages = [];
    for (const status of [400, 404, 415, 422]) {
      window.fetch = async () => new Response(null, { status });
      messages.push(await askAI('test', signal, config, audio).catch((e) => e.message));
    }
    localStorage.setItem('nce.studio.ai.v1', JSON.stringify(config));
    const response = (fields) => async () =>
      Response.json({ choices: [{ message: { content: JSON.stringify(fields) } }] });
    const sample = {
      heard: 'Beef.',
      fix: '简单明了。',
      native: 'Beef, please.',
      translation: '请给我牛肉。',
    };
    window.fetch = response({ ...sample, praise: '重音清楚。' });
    const mapped = (await feedback('test', false, signal, audio)).pronunciation;
    window.fetch = response(sample);
    const missing = (await feedback('test', false, signal, audio)).pronunciation;
    window.fetch = response({ ...sample, native: clip.wavBase64 });
    const rejected = await feedback('test', false, signal, { data: clip.wavBase64 }).then(
      () => false,
      () => true
    );
    return {
      durationSec,
      sizeBytes,
      elapsed: stopTime - start,
      short,
      aborted,
      releasedEarly,
      ended: ended(),
      identical,
      messages,
      mapped,
      missing,
      rejected,
    };
  });
  assert.match(results.short, /录音太短/);
  assert.equal(results.aborted, 'AbortError');
  assert(results.releasedEarly && results.ended && results.identical);
  assert(results.durationSec > 29 && results.durationSec <= 30);
  assert(results.sizeBytes <= 960044);
  assert(results.elapsed >= 29900 && results.elapsed < 32000);
  for (const [i, status] of [400, 404, 415, 422].entries()) {
    assert.match(results.messages[i], new RegExp('HTTP ' + status + '.*Google Gemini.*文字输入'));
  }
  assert.equal(results.mapped, '重音清楚。');
  assert.match(results.missing, /未返回发音建议/);
  assert(results.rejected);
  assert.deepEqual(errors, []);
  log(
    'PASS short, late grant, release, 30s stop, WAV playback matches payload, provider errors and fallback',
    results
  );
} finally {
  await browser.close();
}
