// Production smoke test. No provider credentials or external traffic required.
import process from 'node:process';
import { log } from 'node:console';
import { chromium } from 'playwright-core';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const base = process.argv[2] || 'http://127.0.0.1:4173/';
const prefix = new URL(base).pathname;
const folder = 'output/playwright';
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const study = 'nce.studio.v1',
  ai = 'nce.studio.ai.v1',
  marker = 'synthetic-key-isolation-marker';
const user = { id: '00000000-0000-4000-8000-000000000001', email: 'student@example.invalid' };
const errors = [];
function isolated(value) {
  const text = JSON.stringify(value);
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
  const label = `v2-${prefix === '/' ? 'root' : 'pages'}-${width}`;
  let row,
    requests = 0,
    turn = 0;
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
      window.SpeechRecognition = class {
        start() {
          window.recLang = this.lang;
          this.onresult({ results: [[{ transcript: 'I love beef.' }]] });
          this.onend();
        }
        abort() {}
      };
      window.studyWrites = [];
      const store = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'nce.studio.v1') window.studyWrites.push(value);
        return store.call(this, key, value);
      };
    });
    const respond = (route, json) =>
      route.fulfill({ status: 200, json, headers: { 'Access-Control-Allow-Origin': '*' } });
    await p.route('https://coach.invalid/**', (route) => {
      const req = route.request();
      assert.equal(req.url(), 'https://coach.invalid/v1/chat/completions');
      assert.equal(req.headers().authorization, 'Bearer ' + marker);
      const payload = req.postDataJSON();
      isolated(payload);
      assert.equal(payload.model, 'fixture');
      requests++;
      const prompt = payload.messages[0].content;
      let content = 'OK';
      if (prompt.includes('"praise"')) {
        assert(prompt.includes("At the butcher's") && prompt.includes('I love beef.'));
        content = JSON.stringify({
          praise: '偏好表达得很清楚。',
          fix: '可以用 really 强调喜欢的程度。',
          native: 'I really love beef.',
          translation: '我真的很喜欢牛肉。',
        });
      } else if (prompt.includes('"reply"')) {
        turn++;
        assert(prompt.includes(`${turn}/3`));
        if (turn > 1) assert(prompt.includes('How much would you like?'));
        content = JSON.stringify({
          reply: ['How much would you like?', 'Anything else?', 'Here you are. Have a great day!'][
            turn - 1
          ],
          hint: '中文情景提示',
          tip: '礼貌地表达需求，很好。',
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
  async function media() {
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
    assert.match(result.title, /L49/);
    assert(result.handlers);
    assert.deepEqual(result.urls, [base + 'studio-192.png', base + 'studio-512.png']);
  }
  await go('');
  await el('#today-review').waitFor();
  assert.match(await el('#today-review').innerText(), /标星/);
  assert.equal(await a.evaluate(async () => (await navigator.serviceWorker.ready).scope), base);
  await wait(() => !!navigator.serviceWorker.controller);
  await click('#radio');
  await el('#radio-play:enabled').waitFor();
  await media();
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
  assert.equal(await el('.ai-examples li').count(), 2);
  assert(await el('#ask-ai').isDisabled());
  await shot('coach');
  await click('#dictate');
  assert.equal(await el('#ai-draft').inputValue(), 'I love beef.');
  assert.equal(await a.evaluate(() => window.recLang), 'en-US');
  await click('#copy-prompt');
  assert.match(await a.evaluate(() => window.copied), /I love beef/);
  await click('#configure-ai');
  await el('#provider').selectOption('Google Gemini');
  assert.equal(await el('#ai-model').inputValue(), 'gemini-3.5-flash-lite');
  await el('#provider').selectOption('DeepSeek');
  assert.equal(await el('#ai-model').inputValue(), 'deepseek-chat');
  await el('#provider').selectOption('OpenRouter');
  assert.equal(await el('#ai-model').inputValue(), 'openai/gpt-4o-mini');
  await el('#provider').selectOption('自定义 OpenAI 兼容接口');
  await el('#base-url').fill('https://coach.invalid/v1');
  await el('#ai-model').fill('fixture');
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
  assert.equal(await a.evaluate(() => window.spoken), 'I really love beef.');
  await click('#save-native');
  assert.equal((await state(a)).saved_sentences[0].source, 'ai');
  await el('.studio-toast').waitFor({ state: 'hidden' });
  await shot('ai');
  await click('[data-coach="scene"]');
  for (const [i, text] of ['Beef, please.', 'Two pounds.', 'No, thank you.'].entries()) {
    await el('#ai-draft').fill(text);
    await click('#ask-ai');
    await el(`[data-listen="${i + 1}"]`).waitFor();
  }
  await el('#another').waitFor();
  assert.equal(await el('.ai-bubble small').count(), 3);
  await el('.ai-bubble summary').last().click();
  assert.equal(requests, 5);
  await shot('scene');
  await click('#another');
  await a.evaluate(() => {
    window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
  });
  await click('#dictate');
  assert.match(await el('.studio-toast').innerText(), /键盘/);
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
    'AI fallback, presets, connection, feedback, TTS, star, 3 turns, speech fallback, radio 3 sources, repeat, gap, sleep, lesson & radio media controls'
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
