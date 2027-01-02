// Exercise the production bundle with an isolated profile, a fake mic and no provider traffic.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { log } from 'node:console';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import process from 'node:process';
import { chromium } from 'playwright-core';
import { monoWave } from '../src/js/utils/wav.js';

const base = process.argv[2] || 'http://127.0.0.1:4174/nce-studio/';
const output = 'output/playwright';
const google = 'https://generativelanguage.googleapis.com/v1beta/';
const tts = google + 'models/gemini-3.8-flash-lite-tts:generateContent';
const ai = 'nce.studio.ai.v1';
const marker = randomUUID();
const wav = Buffer.from(monoWave(12000, 24000));
for (let i = 0; i < 12000; i++) wav.writeInt16LE(500 * Math.sin((i * Math.PI) / 30), 44 + 2 * i);
const response = {
  heard: 'Beef, please. I’m making a pie.',
  reply: 'Lovely, a beef pie! How much would you like?',
  hint: '听起来不错，牛肉派！你想买多少？',
  tip: '把 beef 的长元音拉长一点，句尾的 f 轻轻送气。',
};

await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});

async function verify(width, height) {
  const mobile = width === 390;
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    serviceWorkers: 'block',
  });
  page.setDefaultTimeout(8000);
  const errors = [],
    calls = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const click = (locator) => (mobile ? page.tap(locator) : page.click(locator));
  await page.addInitScript(() => {
    window.plays = [];
    window.spoken = [];
    window.urls = new Set();
    const create = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      if (blob.type === 'audio/wav') window.urls.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      window.urls.delete(url);
      revoke(url);
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = async function () {
      await play.call(this);
      if (window.urls.has(this.src)) window.plays.push({ src: this.src, duration: this.duration });
    };
    speechSynthesis.speak = (u) => {
      window.spoken.push([u.text, u.lang, u.rate]);
      u.onend();
    };
  });
  let status = 200;
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const req = route.request();
    const body = req.postDataJSON();
    assert.equal(req.method(), 'POST');
    assert(!req.postData().includes(marker));
    if (req.url() === google + 'openai/chat/completions') {
      assert.equal(req.headers().authorization, 'Bearer ' + marker);
      assert.equal(body.messages[0].content[1].type, 'input_audio');
      return route.fulfill({
        json: { choices: [{ message: { content: JSON.stringify(response) } }] },
      });
    }
    assert.equal(req.url(), tts);
    assert.equal(req.headers()['x-goog-api-key'], marker);
    assert.equal(req.headers()['content-type'], 'application/json');
    assert.deepEqual(body.generationConfig.responseModalities, ['AUDIO']);
    const voice = body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName;
    const prompt = body.contents[0].parts[0].text;
    assert.match(prompt, /British English \(London RP\)/);
    calls.push({ voice, text: prompt.split('without adding any words: ')[1] });
    if (status !== 200) return route.fulfill({ status, json: {} });
    const inlineData =
      voice === 'Puck'
        ? { mimeType: 'audio/L16;codec=pcm;rate=24000', data: wav.subarray(44).toString('base64') }
        : { mimeType: 'audio/wav', data: wav.toString('base64') };
    return route.fulfill({ json: { candidates: [{ content: { parts: [{ inlineData }] } }] } });
  });

  async function shots(mode) {
    await page.evaluate(() => document.fonts.ready);
    for (const theme of ['light', 'dark']) {
      if ((await page.getAttribute('html', 'data-theme')) !== theme) await click('#theme');
      await page.waitForTimeout(300);
      const bounds = await page.evaluate(() => {
        const rect = (s) => document.querySelector(s).getBoundingClientRect();
        const nav = rect('.reader .studio-tabs');
        const controls = ['#record-voice', '.voice-switch', '.text-mode summary'];
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          headingGap: rect('.ai-heading').top - rect('.reader-bar').bottom,
          gap: (nav.height ? nav.top : innerHeight) - rect('.composer').bottom,
          height: rect('#record-voice').height,
          covered: controls.filter((s) => {
            const { x, y, width, height } = rect(s);
            return !document.elementFromPoint(x + width / 2, y + height / 2)?.closest(s);
          }),
        };
      });
      const name = `ai-coach-${mode}-${width}-${theme}`;
      await page.screenshot({ path: `${output}/${name}.png` });
      assert.equal(bounds.overflow, 0, name);
      assert(bounds.headingGap >= 0, JSON.stringify(bounds));
      assert(bounds.gap >= 0 && bounds.height >= 46, JSON.stringify(bounds));
      assert.deepEqual(bounds.covered, []);
      log('PASS', name, bounds);
    }
    await click('#theme');
  }
  const save = async () => {
    await click('#save-key');
    await page.waitForSelector('.ai-config', { state: 'detached' });
  };
  await page.goto(base + 'lesson.html?book=1&lesson=49');
  await click('[data-mode="ai"]');
  await click('#ai-settings');
  assert(await page.isChecked('#tts-enabled'));
  assert.equal(await page.inputValue('#tts-voice'), 'female');
  await page.selectOption('#provider', 'OpenAI');
  assert(await page.isHidden('#tts-options'));
  await page.selectOption('#provider', 'Google Gemini');
  await page.fill('#ai-key', marker);
  await save();
  await shots('truth');
  await click('[data-coach="scene"]');
  const listen = '[data-listen="0"]';
  const opening = await page.locator('.ai-bubble .spoken').innerText();
  async function played(count, index = 0) {
    await page.waitForFunction((n) => window.plays.length === n, count);
    await page.waitForSelector(`[data-listen="${index}"][data-state="idle"]`);
    const playback = await page.evaluate(() => window.plays.at(-1));
    assert.equal(playback.duration, 0.5);
    return playback.src;
  }
  await click(listen);
  const first = await played(1);
  await click(listen);
  assert.equal(await played(2), first);
  assert.deepEqual(calls, [{ voice: 'Kore', text: opening }]);
  await click('#ai-settings');
  await page.selectOption('#tts-voice', 'male');
  await save();
  await click(listen);
  assert.notEqual(await played(3), first);
  assert.deepEqual(calls[1], { voice: 'Puck', text: opening });
  await click('#ai-settings');
  await page.uncheck('#tts-enabled');
  await save();
  await click(listen);
  assert.equal(calls.length, 2);
  assert.deepEqual(await page.evaluate(() => window.spoken), [
    [opening, 'en-GB', Math.fround(0.96)],
  ]);
  await click('#ai-settings');
  await page.check('#tts-enabled');
  await save();
  await click('#auto-send');
  await click('#record-voice');
  await page.waitForSelector('#stop-voice');
  await page.waitForTimeout(830);
  await click('#stop-voice');
  await played(4, 1);
  assert.deepEqual(calls[2], { voice: 'Puck', text: response.reply });
  assert.equal(await page.innerText('.ai-tip'), response.tip);
  assert.equal(await page.innerText('.mine p'), response.heard);
  assert(await page.isVisible('.mine .voice-clip'));
  await shots('scene');
  await click('#ai-settings');
  await page.selectOption('#tts-voice', 'female');
  await save();
  for (status of [429, 500]) {
    const n = calls.length;
    const before = await page.evaluate(() => window.spoken.length);
    await click('[data-listen="1"]');
    await page.waitForFunction((count) => window.spoken.length === count, before + 1);
    assert.equal(calls.length, n + 1);
    assert.deepEqual(await page.evaluate(() => window.spoken.at(-1)), [
      response.reply,
      'en-GB',
      Math.fround(0.96),
    ]);
  }
  const persisted = await page.evaluate(
    (key) => JSON.stringify(Object.entries(localStorage).filter(([k]) => k !== key)),
    ai
  );
  assert(!persisted.includes(marker));
  assert.doesNotMatch(persisted, /ttsVoice|ttsEnabled|blob:|data:audio|UklGR|input_audio/);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  assert.equal(await page.evaluate(() => window.urls.size), 0);
  assert.deepEqual(errors, []);
  log(
    'PASS',
    width,
    'Kore WAV + cached replay, Puck PCM, auto-read, off/429/500 fallback, URL release, storage isolation'
  );
  await page.close();
}
try {
  await Promise.all([verify(1440, 900), verify(390, 844)]);
} finally {
  await browser.close();
}
