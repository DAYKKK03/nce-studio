// Production smoke test. No provider credentials or external traffic required.
import process from 'node:process';
import { Buffer } from 'node:buffer';
import { log } from 'node:console';
import { chromium } from 'playwright-core';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const base = process.argv[2] || 'http://127.0.0.1:4173/';
const prefix = new URL(base).pathname;
const folder = 'output/playwright';
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
const study = 'nce.studio.v1',
  ai = 'nce.studio.ai.v1',
  marker = 'synthetic-key-isolation-marker';
const user = { id: '00000000-0000-4000-8000-000000000001', email: 'student@example.invalid' };
const errors = [];
function noAudio(text) {
  assert(
    !/UklGR[A-Za-z0-9+/]{28}|data:audio\/|blob:https?:|wavBase64|input_audio|\[object Blob\]|"(?:clip|blob|audio)"\s*:/i.test(
      text
    ),
    'recording leaked'
  );
}
function isolated(value) {
  const text = JSON.stringify(value);
  noAudio(text);
  assert(
    !text.includes(marker) && !text.includes(ai) && !text.includes('apiKey'),
    'AI credential leaked'
  );
}
const state = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), study);

async function checkRoutes() {
  const routes = (await readdir('src')).filter((name) => name.endsWith('.html'));
  const assets = new Set(['sw.js', 'manifest.webmanifest', 'static/data.json']);
  for (const route of routes) {
    const res = await fetch(base + route);
    assert.equal(res.status, 200, route);
    const html = await res.text();
    for (const [, ref] of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
      const u = new URL(ref, base);
      if (u.origin !== new URL(base).origin) continue;
      assert(u.href.startsWith(base), route + ' resolved outside base ' + u);
      assets.add(u.href.slice(base.length).split(/[?#]/)[0]);
    }
  }
  const manifest = await (await fetch(base + 'manifest.webmanifest')).json();
  for (const key of ['scope', 'start_url']) assert.equal(new URL(manifest[key], base).href, base);
  for (const item of manifest.icons) assets.add(item.src);
  await Promise.all(
    [...assets].map(async (path) => {
      const res = await fetch(base + path, { method: 'HEAD' });
      assert.equal(res.status, 200, path);
      if (/\.(js|css|png|svg|json|webmanifest)$/.test(path))
        assert(!res.headers.get('content-type').includes('text/html'), path);
    })
  );
  log(
    'PASS',
    prefix,
    routes.length,
    'HTML routes,',
    assets.size,
    'references, manifest, icons and SW'
  );
}

async function verify(mobile) {
  const width = mobile ? 390 : 1440,
    height = mobile ? 844 : 900;
  const label = `v2-1-audio-${prefix === '/' ? 'root' : 'pages'}-${width}`;
  let row,
    requests = 0,
    turn = 0;
  const wavs = [];
  const spoken = ['Beef, please.', 'Two pounds.', 'No, thank you.'];
  const replies = ['How much would you like?', 'Anything else?', 'Here you are. Have a great day!'];
  const clients = [];
  const writes = [];
  async function device() {
    const p = await browser.newPage({
      viewport: { width, height },
      hasTouch: mobile,
      isMobile: mobile,
      acceptDownloads: true,
    });
    clients.push(p);
    p.setDefaultTimeout(9000);
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    p.on('pageerror', (e) => errors.push(e.stack));
    p.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
    });
    p.on('request', (r) => {
      if (
        new URL(r.url()).origin === new URL(base).origin &&
        !r.url().startsWith(base) &&
        !r.url().startsWith('blob:')
      )
        errors.push('Outside base ' + r.url());
    });
    await p.addInitScript(() => {
      window.actions = {};
      const set = window.MediaSession.prototype.setActionHandler;
      window.MediaSession.prototype.setActionHandler = function (action, fn) {
        window.actions[action] = fn;
        return set.call(this, action, fn);
      };
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text) => {
            window.copied = text;
          },
        },
      });
      window.speechSynthesis.speak = (u) => {
        window.spoken = u.text;
      };
      window.SpeechRecognition = window.webkitSpeechRecognition = class {
        constructor() {
          throw new Error('Unexpected browser transcription');
        }
      };
      window.voiceURLs = new Set();
      const create = URL.createObjectURL.bind(URL),
        revoke = URL.revokeObjectURL.bind(URL);
      URL.createObjectURL = (blob) => {
        const url = create(blob);
        if (blob.type === 'audio/wav') window.voiceURLs.add(url);
        return url;
      };
      URL.revokeObjectURL = (url) => {
        window.voiceURLs.delete(url);
        revoke(url);
      };
      window.localPlays = 0;
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        const result = play.call(this);
        if (window.voiceURLs.has(this.src))
          result.then(
            () => window.localPlays++,
            () => {}
          );
        return result;
      };
      window.mics = [];
      const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (opts) => {
        const stream = await get(opts);
        window.mics.push(...stream.getTracks());
        return stream;
      };
      window.storageAudio = false;
      window.studyWrites = [];
      const store = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'nce.studio.v1') window.studyWrites.push(value);
        if (
          /UklGR[A-Za-z0-9+/]{28}|data:audio\/|blob:https?:|wavBase64|input_audio|\[object Blob\]/i.test(
            value
          )
        )
          window.storageAudio = true;
        return store.call(this, key, value);
      };
    });
    const respond = (route, json) =>
      route.fulfill({ status: 200, json, headers: { 'Access-Control-Allow-Origin': '*' } });
    await p.route('https://generativelanguage.googleapis.com/**', (route) => {
      const req = route.request();
      // A text-only Gemini response must still reach the browser speech fallback.
      if (req.url().endsWith('/v1beta/models/gemini-3.8-flash-lite-tts:generateContent')) {
        assert.equal(req.headers()['x-goog-api-key'], marker);
        isolated(req.postData());
        return respond(route, { choices: [{ message: { content: 'No audio' } }] });
      }
      assert.equal(
        req.url(),
        'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
      );
      assert.equal(req.headers().authorization, 'Bearer ' + marker);
      const payload = req.postDataJSON();
      assert.equal(payload.model, 'gemini-3.5-flash-lite');
      assert(!req.postData().includes(marker));
      requests++;
      const message = payload.messages[0].content;
      const audio = Array.isArray(message);
      const prompt = audio ? message[0].text : message;
      isolated(prompt);
      if (audio) {
        assert.deepEqual(
          message.map((m) => m.type),
          ['text', 'input_audio']
        );
        const input = message[1].input_audio;
        assert.equal(input.format, 'wav');
        const bytes = Buffer.from(input.data, 'base64');
        assert(bytes.toString('base64') === input.data, 'invalid base64');
        assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
        assert.equal(bytes.toString('ascii', 8, 16), 'WAVEfmt ');
        assert.equal(bytes.toString('ascii', 36, 40), 'data');
        assert.equal(bytes.readUInt32LE(4), bytes.length - 8);
        assert.equal(bytes.readUInt32LE(40), bytes.length - 44);
        assert.equal(bytes.readUInt16LE(20), 1);
        assert.equal(bytes.readUInt16LE(22), 1);
        assert.equal(bytes.readUInt32LE(24), 16000);
        assert.equal(bytes.readUInt32LE(28), 32000);
        assert.equal(bytes.readUInt16LE(32), 2);
        assert.equal(bytes.readUInt16LE(34), 16);
        assert(bytes.length >= 9644 && bytes.length <= 960044 && bytes.length % 2 === 0);
        assert(
          bytes.subarray(44).some((b) => b !== 0),
          'silent microphone'
        );
        wavs.push(bytes.length);
        assert(prompt.includes("At the butcher's") && prompt.includes('"heard"'));
      } else assert.equal(typeof prompt, 'string');
      let content = 'OK';
      if (prompt.includes('"reply"')) {
        assert(audio);
        turn++;
        assert(prompt.includes(`${turn}/3`));
        if (turn > 1) assert(prompt.includes(replies[0]) && prompt.includes(spoken[0]));
        content = JSON.stringify({
          heard: spoken[turn - 1],
          reply: replies[turn - 1],
          hint: ['您想要多少？', '还需要别的吗？', '给您，祝您今天愉快！'][turn - 1],
          tip: [
            '把 beef 的长元音再拉长一点。',
            '重读 two，数量就更清楚了。',
            '句尾语调自然，很有礼貌。',
          ][turn - 1],
        });
      } else if (audio) {
        assert(prompt.includes('"pronunciation"'));
        content = JSON.stringify({
          heard: 'I like beef, but my wife likes lamb.',
          pronunciation: 'beef 的长元音很清楚。把重音放在 beef 和 lamb 上，强调口味的不同。',
          fix: '前后用 but 对比很自然，也可以用 prefer 说出偏好。',
          native: 'I prefer beef, but my wife likes lamb.',
          translation: '我更爱牛肉，但我太太喜欢羊肉。',
        });
      } else if (prompt.includes('"praise"')) {
        assert(prompt.includes("At the butcher's") && prompt.includes('I love beef.'));
        content = JSON.stringify({
          praise: '偏好表达得很清楚。',
          fix: '可以用 really 强调喜欢的程度。',
          native: 'I really love beef.',
          translation: '我真的很喜欢牛肉。',
        });
      } else assert.equal(prompt, 'Reply with OK.');
      return respond(route, { choices: [{ message: { content } }] });
    });
    await p.route('https://studio.invalid/**', (route) => {
      const req = route.request(),
        url = new URL(req.url());
      const send = (json) => respond(route, json);
      isolated([req.url(), req.headers(), req.postData()]);
      if (url.pathname === '/auth/v1/token')
        return send({
          access_token: 'test',
          refresh_token: 'test',
          token_type: 'bearer',
          expires_in: 3600,
          user,
        });
      assert.equal(url.pathname, '/rest/v1/studio_state');
      if (req.method() === 'GET') return send(row ? [row] : []);
      const data = req.postDataJSON();
      if (req.method() === 'POST') row = { ...data, revision: 1 };
      else {
        if (url.searchParams.get('revision') !== 'eq.' + row.revision) return send([]);
        row = { ...row, ...data };
      }
      writes.push(row.payload);
      isolated(row.payload);
      return send([{ revision: row.revision }]);
    });
    return p;
  }
  const a = await device();
  const el = (s) => a.locator(s);
  const click = (s) => (mobile ? el(s).tap() : el(s).click());
  const wait = (fn) => a.waitForFunction(fn);
  const lesson = 'lesson.html?book=1&lesson=49';
  const go = async (path) => {
    isolated(await a.evaluate(() => window.studyWrites || []));
    assert(!(await a.evaluate(() => window.storageAudio)));
    await a.goto(base + path);
  };
  const shot = async (name) => {
    await a.evaluate(() => document.fonts.ready);
    await a.waitForTimeout(220);
    assert(
      await a.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll('dialog[open]')].every(
            (d) => d.scrollWidth <= d.clientWidth + 1
          )
      ),
      label + ' overflow ' + name
    );
    await a.screenshot({ path: `${folder}/${label}-${name}.png` });
  };
  async function connect(p) {
    await p.click('.studio-header [data-sync]');
    for (const [field, val] of Object.entries({
      url: 'https://studio.invalid',
      key: 'test-only',
      email: user.email,
      password: 'example-only',
    }))
      await p.fill(`[name="${field}"]`, val);
    await p.click('#cloud-fields .primary');
    await p.waitForFunction(() =>
      document.querySelector('#sync-note').innerText.includes('已同步')
    );
  }
  async function media(lessonId = 49) {
    const result = await a.evaluate(() => {
      const m = navigator.mediaSession.metadata;
      return {
        artist: m.artist,
        album: m.album,
        title: m.title,
        urls: m.artwork.map((art) => art.src),
        handlers: ['play', 'pause', 'nexttrack', 'previoustrack'].every(
          (k) => typeof window.actions[k] === 'function'
        ),
      };
    });
    assert.equal(result.artist, 'NCE Studio');
    assert.equal(result.album, 'Book 1');
    assert(result.title.startsWith(`L${lessonId} ·`), result.title);
    assert(result.handlers);
    assert.deepEqual(result.urls, [base + 'studio-192.png', base + 'studio-512.png']);
  }
  await go('');
  await el('#today-review').waitFor();
  assert.equal(await el('#today-review:not(.due):not(.cleared)').innerText(), '今日待复习');
  assert.equal(await a.evaluate(async () => (await navigator.serviceWorker.ready).scope), base);
  await wait(() => !!navigator.serviceWorker.controller);
  await click('#radio');
  await el('#radio-play:enabled').waitFor();
  await media(1);
  await click('#close-radio');
  await go(lesson);
  await el('#star').waitFor();
  await media();
  await wait(() => document.querySelector('#player').duration > 82);
  assert((await el('#player').evaluate((a) => a.currentSrc)).startsWith(base + 'NCE1/049'));
  await a.evaluate(() => window.actions.nexttrack());
  await el('[data-index="1"].active').waitFor();
  await a.evaluate(() => {
    window.actions.previoustrack();
    window.actions.pause();
  });
  await el('[data-index="0"].active').waitFor();
  await click('#complete');
  await click('#star');
  const initial = await state(a);
  const first = initial.reviewQueue['1:49:0'];
  assert.equal(first.intervalDays, 1);
  assert.equal(first.stage, 0);
  assert.equal(first.nextReviewAt, first.updatedAt);
  await click('[data-mode="challenge"]');
  await click('#toggle-full');
  if (mobile) await click('#switch-method');
  await el('#type').focus();
  await a.keyboard.type('doyouwantanymeattodaymrsbird');
  await click('#submit');
  await wait(() => document.querySelector('.challenge .kicker').innerText.includes('2 / 17'));
  await a.keyboard.press('Tab');
  await a.keyboard.type('x');
  assert.equal(Object.keys((await state(a)).reviewQueue).length, 2);
  await go('');
  await el('#today-review.due').waitFor();
  assert.match(await el('#today-review').innerText(), /2 句/);
  await shot('home');
  await click('#today-review');
  await el('#review-audio').waitFor();
  assert.equal(a.url(), base + 'saved.html?mode=review');
  await click('#radio');
  await el('#radio-play:enabled').waitFor();
  await el('#radio-source').selectOption('saved');
  await wait(() => document.querySelector('#station').innerText.includes('1 / 2'));
  await click('#close-radio');
  await click('#review-audio');
  await wait(
    () =>
      document.querySelector('#player').currentTime > 15.71 &&
      !document.querySelector('#player').paused
  );
  await wait(() => document.querySelector('#player').paused);
  const end = await el('#player').evaluate((a) => a.currentTime);
  assert(Math.abs(end - first.end) < 0.12, 'slice stopped at ' + end);
  await click('#reveal-en');
  assert.equal(await el('#answer-text').innerText(), first.en);
  await shot('review');
  await click('[data-rate="again"]');
  await click('#review-type');
  if (mobile) {
    for (const word of ['Yes,', 'please.'])
      await a.getByRole('button', { name: word, exact: true }).tap();
  } else {
    await el('#type').focus();
    await a.keyboard.type('yesplease');
  }
  await click('#submit');
  await click('[data-rate="easy"]');
  await el('#retry-fuzzy').waitFor();
  const q = (await state(a)).reviewQueue;
  for (const [key, stage, days, reps, lapses] of [
    ['1:49:0', 0, 1, 0, 1],
    ['1:49:1', 2, 7, 1, 0],
  ]) {
    const x = q[key];
    assert.deepEqual([x.stage, x.intervalDays, x.reps, x.lapses], [stage, days, reps, lapses]);
    assert.equal(Date.parse(x.nextReviewAt) - Date.parse(x.lastReviewedAt), days * 86400000);
  }
  await click('#retry-fuzzy');
  await el('#review-audio').waitFor();
  await go('');
  await el('#today-review.cleared').waitFor();
  log(
    'PASS',
    label,
    'star + hint, 2 due, native slice to',
    end,
    'typing/tiles, 1d + 7d, retry, cleared'
  );
  await go(lesson);
  await click('[data-mode="ai"]');
  assert.equal(await el('.ai-examples p').count(), 3);
  assert.equal(await el('.ai-examples li').count(), 3);
  assert.equal(await el('.ai-examples .featured-prompt').count(), 1);
  async function record(start = '#record-voice', capture = false) {
    await click(start);
    await el('#stop-voice').waitFor();
    if (capture) {
      await wait(() => document.querySelector('#stop-voice time').innerText === '00:01');
      await shot('recording');
    } else await a.waitForTimeout(810);
    await click('#stop-voice');
    await wait(() => window.mics.length > 0 && window.mics.every((t) => t.readyState === 'ended'));
  }
  async function replay(id) {
    const before = await a.evaluate(() => window.localPlays);
    await click(id);
    await a.waitForFunction((n) => window.localPlays === n + 1, before);
  }
  assert(await el('#ask-ai').isDisabled());
  assert(!(await el('#auto-send').isChecked()));
  assert(!(await el('#ai-draft').isVisible()));
  await shot('coach');
  await record();
  await el('#preview-voice').waitFor();
  assert(await el('#send-voice').isDisabled());
  await replay('#preview-voice');
  assert.equal(requests, 0);
  assert.equal(await a.evaluate(() => window.voiceURLs.size), 1);
  await click('.text-mode summary');
  await el('#ai-draft').fill('I love beef.');
  await click('#copy-prompt');
  assert.match(await a.evaluate(() => window.copied), /I love beef/);
  await click('#configure-ai');
  assert.equal(await el('#provider').inputValue(), 'Google Gemini');
  assert.equal(await el('#ai-model').inputValue(), 'gemini-3.5-flash-lite');
  await el('#provider').selectOption('DeepSeek');
  assert.equal(await el('#ai-model').inputValue(), 'deepseek-chat');
  await el('#provider').selectOption('OpenRouter');
  assert.equal(await el('#ai-model').inputValue(), 'openai/gpt-4o-mini');
  await el('#provider').selectOption('自定义 OpenAI 兼容接口');
  assert.equal(await el('#base-url').inputValue(), '');
  await el('#provider').selectOption('Google Gemini');
  await el('#ai-key').fill(marker);
  assert.equal(await el('#ai-key').getAttribute('type'), 'password');
  await click('#test-key');
  await wait(() => document.querySelector('#test-status').innerText === '连接成功');
  await shot('settings');
  await click('#save-key');
  await el('#ask-ai:enabled').waitFor();
  assert.equal(await a.evaluate((k) => JSON.parse(localStorage.getItem(k)).apiKey, ai), marker);
  await click('#ask-ai');
  await el('.ai-feedback').waitFor();
  assert.equal(await el('.ai-feedback h3').count(), 3);
  await click('[data-listen="0"]');
  await wait(() => window.spoken === 'I really love beef.');
  assert.equal(await a.evaluate(() => window.spoken), 'I really love beef.');
  await el('.studio-toast').waitFor({ state: 'hidden' });
  await shot('text');
  await click('.text-mode summary');
  await record('#redo-voice', true);
  await el('#send-voice:enabled').waitFor();
  assert.equal(await a.evaluate(() => window.voiceURLs.size), 1);
  assert.equal(requests, 2, 'manual mode must wait before uploading');
  await shot('ready');
  await click('#send-voice');
  await el('#compare-voice').waitFor();
  assert.deepEqual(
    (await el('.ai-feedback h3').allInnerTexts()).map((t) => t.trim()),
    ['听音理解', '发音与重音诊断', '表达与语法微调', '地道示范']
  );
  assert.equal(await el('.heard').innerText(), 'I like beef, but my wife likes lamb.');
  await click('[data-listen="0"]');
  await wait(() => window.spoken === 'I prefer beef, but my wife likes lamb.');
  assert.equal(await a.evaluate(() => window.spoken), 'I prefer beef, but my wife likes lamb.');
  await replay('#compare-voice');
  await click('#save-native');
  const saved = (await state(a)).saved_sentences[0];
  assert.equal(saved.source, 'ai');
  assert.equal(saved.en, 'I prefer beef, but my wife likes lamb.');
  assert(!('heard' in saved));
  isolated(await state(a));
  await el('.ai-feedback').evaluate((node) => node.scrollIntoView({ block: 'center' }));
  await shot('feedback');
  await click('#theme');
  await shot('feedback-dark');
  await click('#theme');
  await click('[data-coach="scene"]');
  assert.equal(await el('#auto-read').getAttribute('aria-pressed'), 'true');
  await click('#auto-send');
  for (let i = 0; i < 3; i++) {
    if (i > 0) await click('#auto-read');
    await a.evaluate(() => {
      window.spoken = '';
    });
    assert(await el('#auto-send').isChecked());
    await record();
    await el(`[data-listen="${i + 1}"]`).waitFor();
    assert.equal(await el('.mine p').last().innerText(), spoken[i]);
    if (i !== 1) await wait(() => !!window.spoken);
    assert.equal(await a.evaluate(() => window.spoken), i === 1 ? '' : replies[i]);
    await replay('#my-voice-' + i);
    if (i === 0) await shot('dialogue');
  }
  await el('#another').waitFor();
  assert.equal(await el('.ai-bubble small').count(), 3);
  assert.equal(await el('.mine .voice-clip').count(), 3);
  assert.equal(await a.evaluate(() => window.voiceURLs.size), 4);
  await el('.ai-bubble summary').last().click();
  assert.equal(requests, 6);
  assert.equal(wavs.length, 4);
  await shot('scene');
  await click('#another');
  assert.equal(
    await a.evaluate(() => window.voiceURLs.size),
    1,
    'reset should release all scene clips'
  );
  await click('#record-voice');
  await el('#stop-voice').waitFor();
  await click('[data-mode="read"]');
  assert(
    await a.evaluate(
      () => window.voiceURLs.size === 0 && window.mics.every((t) => t.readyState === 'ended')
    )
  );
  await click('[data-mode="ai"]');
  assert(await el('#auto-send').isChecked());
  await a.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('denied', 'NotAllowedError');
    };
  });
  await click('#record-voice');
  await wait(() => document.querySelector('#ai-status').innerText.includes('麦克风权限'));
  assert.match(await el('#ai-status').innerText(), /文字输入/);
  assert.equal(requests, 6);
  assert(!(await a.evaluate(() => window.storageAudio)));
  noAudio(await a.evaluate(() => JSON.stringify(localStorage)));
  log(
    'PASS',
    label,
    'PCM WAV bytes (16 kHz mono, 16 bit)',
    wavs,
    'preview, replay, URL release, mic denial, auto-send, TTS on/off'
  );
  await click('[data-mode="read"]');
  await click('#theme');
  await click('#radio');
  await el('#radio-play:enabled').waitFor();
  await media();
  await el('#radio-source').selectOption('completed');
  await el('#radio-play:enabled').waitFor();
  await el('#radio-source').selectOption('book');
  await el('#radio-play:enabled').waitFor();
  await click('#radio-play');
  await wait(() => !document.querySelector('#radio-player').paused);
  await a.evaluate(() => {
    for (let i = 0; i < 16; i++) window.actions.nexttrack();
  });
  await wait(() => document.querySelector('#station').innerText.includes('17 / 17'));
  await el('#radio-player').evaluate((a) => {
    a.currentTime = a.duration - 0.08;
  });
  await wait(
    () =>
      document.querySelector('#station').innerText.includes('L51') &&
      !document.querySelector('#radio-player').paused
  );
  assert.match(await a.evaluate(() => navigator.mediaSession.metadata.title), /L51/);
  await el('#radio-source').selectOption('completed');
  await el('#radio-play:enabled').waitFor();
  await el('#radio-repeat').selectOption('2');
  await el('#radio-speed').selectOption('1.25');
  await el('#radio-sleep').selectOption('15');
  assert.match(await el('#countdown').innerText(), /^1[45]:/);
  await click('#radio-play');
  await wait(() => !document.querySelector('#radio-player').paused);
  await el('#radio-player').evaluate((a) => {
    a.currentTime = 20.55;
  });
  await wait(() => document.querySelector('#radio-status').innerText.includes('第 2 遍'));
  await click('#radio-gap');
  await el('#radio-player').evaluate((a) => {
    a.currentTime = 20.55;
  });
  await wait(() => document.querySelector('#radio-status').innerText.includes('跟读留白'));
  await click('#radio-gap');
  await wait(() => document.querySelector('#radio-line').innerText === 'Yes, please.');
  await a.evaluate(() => window.actions.previoustrack());
  await wait(() => document.querySelector('#radio-line').innerText.includes('Mrs. Bird'));
  await a.evaluate(() => window.actions.nexttrack());
  await wait(() => document.querySelector('#radio-line').innerText === 'Yes, please.');
  await a.evaluate(() => window.actions.pause());
  assert(await el('#radio-player').evaluate((a) => a.paused));
  await el('#radio-source').selectOption('saved');
  await wait(() => document.querySelector('#station').innerText.includes('1 / 1'));
  await el('#radio-sleep').selectOption('30');
  await a.evaluate(() => window.actions.play());
  await wait(
    () =>
      document.querySelector('#radio-player').currentTime > 15.71 &&
      !document.querySelector('#radio-player').paused
  );
  await click('#radio-gap');
  await shot('radio');
  await a.evaluate(() => {
    const now = Date.now();
    Date.now = () => now + 31 * 60000;
  });
  await wait(() => document.querySelector('#radio-status').innerText.includes('定时已结束'));
  assert(await el('#radio-player').evaluate((a) => a.paused));
  await click('#close-radio');
  await wait(
    () =>
      !!navigator.mediaSession.metadata &&
      document.querySelector('#radio-player').getAttribute('src') === null
  );
  await media();
  await a.evaluate(() => window.actions.play());
  await wait(() => !document.querySelector('#player').paused);
  await a.evaluate(() => window.actions.pause());
  log(
    'PASS',
    label,
    'AI text fallback, presets, connection, 4-part feedback, TTS, star, 3 voice turns, radio 3 sources, repeat, gap, sleep, lesson & radio media controls'
  );
  await go('saved.html');
  await el('.saved-item').first().waitFor();
  await connect(a);
  assert.deepEqual(row.payload.reviewQueue['1:49:0'], q['1:49:0']);
  assert.deepEqual(row.payload.reviewQueue['1:49:1'], q['1:49:1']);
  const downloaded = a.waitForEvent('download');
  await click('#export');
  const buffer = await readFile(await (await downloaded).path());
  const backup = JSON.parse(buffer);
  isolated(backup);
  assert.deepEqual(backup.reviewQueue, row.payload.reviewQueue);
  const b = await device();
  await b.goto(base);
  const legacy = { ...initial };
  delete legacy.reviewQueue;
  await b.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [study, legacy]);
  await b.reload();
  await b.waitForSelector('#today-review.due');
  assert.equal((await state(b)).reviewQueue[first.id].stage, 0);
  await connect(b);
  assert.deepEqual((await state(b)).reviewQueue, backup.reviewQueue);
  assert.equal(await b.evaluate((k) => localStorage.getItem(k), ai), null);
  await b.click('#close-sync');
  await b.click('#today-review');
  await b.click('#review-remove');
  await b.click('.studio-header [data-sync]');
  await b.click('#sync-now');
  await b.waitForFunction(() => document.querySelector('#sync-note').innerText.includes('已同步'));
  const id = backup.saved_sentences[0].id;
  assert(row.payload.reviewQueue[id].removedAt);
  await a.click('#sync-now');
  await wait(() => document.querySelector('#sync-note').innerText.includes('已同步'));
  assert((await state(a)).reviewQueue[id].removedAt);
  await el('#backup').setInputFiles({ name: 'restore.json', mimeType: 'application/json', buffer });
  await el('#sync-modal').waitFor({ state: 'hidden' });
  assert((await state(a)).reviewQueue[id].removedAt);
  const c = await device();
  await c.goto(base);
  await c.click('.studio-header [data-sync]');
  await c.setInputFiles('#backup', { name: 'backup.json', mimeType: 'application/json', buffer });
  await c.waitForSelector('#today-review.due');
  assert.deepEqual((await state(c)).reviewQueue, backup.reviewQueue);
  await c.click('#today-review');
  await c.click('#reveal-en');
  await c.click('[data-rate="good"]');
  assert.equal((await state(c)).reviewQueue[id].intervalDays, 3);
  for (const [stage, days] of [
    [2, 7],
    [3, 15],
    [4, 30],
    [4, 30],
  ]) {
    const item = (await state(c)).reviewQueue[id];
    await c.evaluate(
      ([key, dueAt]) => {
        const payload = JSON.parse(localStorage.getItem('nce.studio.v1'));
        payload.reviewQueue[key].nextReviewAt = dueAt;
        localStorage.setItem('nce.studio.v1', JSON.stringify(payload));
      },
      [id, item.lastReviewedAt]
    );
    await c.reload();
    await c.click('#reveal-en');
    await c.click('[data-rate="good"]');
    const rated = (await state(c)).reviewQueue[id];
    assert.equal(rated.stage, stage);
    assert.equal(rated.intervalDays, days);
    assert.equal(
      Date.parse(rated.nextReviewAt) - Date.parse(rated.lastReviewedAt),
      days * 86400000
    );
  }
  for (const p of clients) {
    assert(!(await p.evaluate(() => window.storageAudio)));
    isolated(await state(p));
    isolated(await p.evaluate(() => window.studyWrites));
  }
  isolated(writes);
  assert(writes.length >= 2);
  assert.deepEqual(errors, []);
  log(
    'PASS',
    label,
    'V1 migration, two-client Supabase fixture, removal vs stale import, JSON restore, 3d good, key isolation across storage /',
    writes.length,
    'cloud writes / export, all ladder stages, no errors'
  );
  await Promise.all(clients.map((p) => p.close()));
}
try {
  await checkRoutes();
  await Promise.all([verify(false), verify(true)]);
  assert.deepEqual(errors, []);
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}
