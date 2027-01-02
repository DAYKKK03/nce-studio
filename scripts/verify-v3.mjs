// Chrome integration test. Only the local production build receives network traffic.
import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import { log } from 'node:console';
import { readFile, mkdir } from 'node:fs/promises';
import process from 'node:process';
import { chromium } from 'playwright-core';

const base = process.argv[2] || 'http://127.0.0.1:4174/nce-studio/';
const folder = 'output/playwright';
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
const key = 'nce.studio.v1';
const ai = 'nce.studio.ai.v1';
const marker = 'private-v3-key-example';
const state = (p) => p.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
const user = { id: '00000000-0000-4000-8000-000000000001', email: 'learner@example.invalid' };
const plan = {
  stageTitle: '街角英语 · 礼貌问询',
  goal: '用两句英语主动搭话。',
  lessonKeys: ['1:1', '1:3', '1:5'],
  nextAction: '跟读一句，再换一个物品试试。',
};
const response = {
  version: 1,
  plan,
  coachNote: '已经能开口问好了，试试不看字幕。',
  notes: {
    '1:1':
      '## 开口第一句\n\n**Excuse me!** 想请别人留步时，先说这一句。\n\n<script>window.evil=1</script>\n\n<img src=x onerror="window.evil=2"><a href="javascript:alert(1)" data-sync="1">练习</a>',
  },
  focusSentences: [
    { book: 1, lessonId: 1, sentenceIndex: 0, en: 'Excuse me!', cn: '打扰一下！' },
    ...['pen', 'hat', 'coat'].map((noun) => ({
      book: 1,
      lessonId: 1,
      sentenceIndex: 2,
      en: `Is this your ${noun}?`,
      cn: '这是你的吗？',
    })),
  ],
  apiKey: marker,
  access_token: 'fixture-auth-token',
  unknown: 'ignore-me',
};
const fenced = (data, lang = 'nce-sync') =>
  '这周已经有进步。\n\n以下是建议。\n```' +
  lang +
  '\n' +
  JSON.stringify(data, null, 2) +
  '\n```\n\n下次再聊！';
function isolated(value) {
  for (const s of [
    marker,
    ai,
    'apiKey',
    'fixture-auth-token',
    'fixture-refresh-token',
    'access_token',
    'refresh_token',
    'ignore-me',
    'nce.supabase',
  ])
    assert(!JSON.stringify(value).includes(s), 'leak: ' + s);
}
async function download(p, selector) {
  const [file] = await Promise.all([p.waitForEvent('download'), p.click(selector)]);
  const body = await readFile(await file.path(), 'utf8');
  isolated(body);
  return body;
}
async function preview(p, raw) {
  await p.fill('#agent-reply', raw);
  await p.click('#agent-parse');
  await p.waitForSelector('#agent-apply');
}
async function connect(p) {
  await p.click('.studio-header [data-sync]');
  for (const [name, val] of Object.entries({
    url: 'https://studio.invalid',
    key: 'fixture-anon-key',
    email: user.email,
    password: 'fixture-only',
  }))
    await p.fill(`[name="${name}"]`, val);
  await p.click('#cloud-fields .primary');
  await p.waitForSelector('#sync-note:has-text("已同步")');
  await p.click('#close-sync');
}
async function verify(width) {
  const mobile = width === 390,
    height = mobile ? 844 : 900;
  const errors = [],
    calls = [];
  let row;
  async function device() {
    const p = await browser.newPage({
      viewport: { width, height },
      hasTouch: mobile,
      isMobile: mobile,
      serviceWorkers: 'block',
    });
    p.setDefaultTimeout(7500);
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    p.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
    });
    await p.addInitScript(() =>
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text) => {
            window.copied = text;
          },
        },
      })
    );
    await p.route('**/*', (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (req.url().startsWith(base) || url.protocol === 'blob:') return route.continue();
      const send = (json) =>
        route.fulfill({ json, headers: { 'Access-Control-Allow-Origin': '*' } });
      if (url.hostname === 'provider.invalid') {
        const body = req.postDataJSON();
        assert.equal(req.headers().authorization, 'Bearer ' + marker);
        isolated(body);
        const diagnosis = body.messages[0].content.includes('nce-sync');
        calls.push(diagnosis ? 'diagnose' : 'speak');
        const content = diagnosis
          ? fenced(
              {
                version: 1,
                plan: { ...plan, stageTitle: '站内诊断计划' },
                coachNote: '发音更自然了。',
              },
              'json'
            )
          : JSON.stringify({
              praise: '很好',
              fix: '说慢一点',
              native: 'Excuse me.',
              translation: '打扰了。',
            });
        return send({ choices: [{ message: { content } }] });
      }
      if (url.hostname !== 'studio.invalid') {
        errors.push('Unexpected URL ' + url);
        return route.abort();
      }
      if (url.pathname === '/auth/v1/token')
        return send({
          access_token: 'fixture-auth-token',
          refresh_token: 'fixture-refresh-token',
          token_type: 'bearer',
          expires_in: 3600,
          user,
        });
      assert.equal(url.pathname, '/rest/v1/studio_state');
      if (req.method() === 'GET') return send(row ? [row] : []);
      const data = req.postDataJSON();
      isolated(data);
      if (req.method() === 'POST') row = { ...data, revision: 1 };
      else {
        assert.equal(url.searchParams.get('revision'), 'eq.' + row.revision);
        row = { ...row, ...data };
      }
      return send([{ revision: row.revision }]);
    });
    return p;
  }
  const a = await device();
  async function shot(name) {
    await a.evaluate(() => document.fonts.ready);
    const overflow = await a.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll('dialog[open],.stage-card,.mastery,#notesContent'),
      ]
        .filter((n) => n.scrollWidth > n.clientWidth + 1)
        .map((n) => n.id || n.tagName)
    );
    assert.deepEqual(overflow, [], name + ' overflow');
    await a.screenshot({ path: `${folder}/v3-${width}-${name}.png` });
  }
  const go = (id) => a.goto(base + (id ? 'lesson.html?book=1&lesson=' + id : ''));
  const click = (s) => a.click(s);
  const lamp = (name) => `[data-lamp="${name}"]`;
  const lit = (name) => a.waitForSelector(lamp(name) + '[aria-pressed=true]');
  async function challenge(p) {
    const lines = await p.locator('#stream .en').allTextContents();
    assert(lines.length);
    await p.click(lamp('challenged'));
    await p.click('#toggle-full');
    if (mobile) await p.click('#switch-method');
    for (const line of lines) {
      await p.fill('#type', line);
      await p.click('#submit.ready');
    }
    await p.click('#leave');
    await p.waitForSelector(lamp('challenged') + '[aria-pressed=true]');
  }
  async function record(p) {
    await p.click('#record');
    await p.waitForSelector('#record.recording');
    await p.waitForTimeout(550);
    await p.click('#record');
    await p.click('#mine');
    await p.click('#native');
    await p.click('#dismiss');
    await p.waitForSelector(lamp('spoken') + '[aria-pressed=true]');
  }
  try {
    await go();
    await a.waitForSelector('.stage-card');
    assert.equal(await a.textContent('h1'), '阶段 1 · 开口破冰期');
    assert.equal(await a.locator('.stage-card .primary').count(), 1);
    assert.equal(await a.locator('[data-agent]').count(), 3);
    assert.match(await a.getAttribute('.stage-card .primary', 'href'), /lesson=1$/);
    assert.equal(await a.getAttribute('progress', 'max'), '6');
    await shot('home');
    await click('[data-agent=diagnose]');
    await a.waitForSelector('#agent-status:has-text("还没配置")');
    await click('#agent-close');
    await a.evaluate(
      ([ai, apiKey]) =>
        localStorage.setItem(
          ai,
          JSON.stringify({
            provider: 'Google Gemini',
            model: 'test-gemini',
            apiKey,
            baseUrl: 'https://provider.invalid/v1',
          })
        ),
      [ai, marker]
    );
    await click('.stage-card .primary');
    for (const id of [1, 49]) {
      if (id === 49) await go(id);
      await a.waitForSelector('.mastery');
      assert.match(await a.title(), new RegExp('L' + id + ' '));
      assert.equal(await a.locator('.mastery button[aria-pressed=false]').count(), 3);
      assert.equal(
        await a
          .locator('.mastery button')
          .evaluateAll((btns) => new Set(btns.map((b) => b.offsetTop)).size),
        1
      );
      await shot('lesson-' + id);
      await click(lamp('listened'));
      if (id === 1) {
        await click('#complete');
        assert((await state(a)).completed_lessons['1:1']);
        await click('#complete');
        await click('#star');
        await a.locator('#stream .copy').last().click();
      } else {
        await a.waitForFunction(() => document.querySelector('#player').duration > 0);
        await a.locator('#player').evaluate(async (audio) => {
          audio.currentTime = audio.duration * 0.81;
          await audio.play();
        });
      }
      await lit('listened');
      await a.locator('#player').evaluate((audio) => audio.pause());
      await challenge(a);
      assert(!(await state(a)).completed_lessons['1:' + id]);
      if (id === 1) {
        await click(lamp('spoken'));
        await click('.text-mode summary');
        await a.fill('#ai-draft', 'Excuse me.');
        await click('#ask-ai');
        await a.waitForSelector('.ai-feedback');
        await click('[data-mode=read]');
      } else await record(a);
      await lit('spoken');
      await a.waitForSelector('#complete.done');
      assert.match(await a.innerText('.studio-toast'), /三灯全亮/);
      assert((await state(a)).completed_lessons['1:' + id]);
      await a.evaluate(() => window.scrollTo(0, 0));
      await shot('cleared-' + id);
    }
    await click('[data-mode=notes]');
    await a.waitForSelector('.note-body:has-text("核心句型")');
    await a.waitForSelector('.studio-toast', { state: 'hidden' });
    await shot('notes-default');
    await click('#note-export');
    await a.waitForFunction(() => window.copied?.includes("At the butcher's"));
    assert.equal(await a.inputValue('#agent-scope'), 'lesson');
    assert.equal(await a.inputValue('#agent-task'), 'notes');
    await click('[data-panel=import]');
    await preview(
      a,
      JSON.stringify({
        version: 1,
        notes: { '1:49': '## 买肉时怎么问\n\n**Would you like** some lamb?' },
      })
    );
    await click('#agent-apply');
    await a.waitForSelector('.note-body h2:has-text("买肉时怎么问")');
    await click('[data-mode=read]');
    await a.waitForSelector('#guide-note:has-text("买肉时怎么问")');
    await click('#guide-note');
    await a.waitForSelector('.note-body h2:has-text("买肉时怎么问")');
    await go();
    await a.waitForSelector('progress[value="1"]');
    assert.match(await a.getAttribute('.stage-card .primary', 'href'), /lesson=3/);
    await shot('progress');
    await click('[data-agent=export]');
    await click('#agent-copy:enabled');
    const packet = await a.evaluate(() => window.copied);
    isolated(packet);
    for (const text of [
      '1:1 listened + challenged + spoken',
      'Is this your handbag? | 这是你的手提包吗？',
      '近 7 天',
      '```nce-sync',
      '已学完：1:1',
    ])
      assert(packet.includes(text), text);
    await shot('export');
    assert.equal(await download(a, '#agent-md'), packet);
    const json = JSON.parse(await download(a, '#agent-json'));
    assert.equal(json.lessons.length, 6);
    assert.equal(Object.keys(json.studyMinutes7d).length, 7);
    assert(json.weakSentences[0].starred);
    await a.selectOption('#agent-scope', 'weak');
    assert.equal(await a.inputValue('#agent-task'), 'practice');
    assert.equal(JSON.parse(await download(a, '#agent-json')).weakSentences.length, 1);
    await click('#agent-close');
    await click('[data-agent=diagnose]');
    await a.waitForSelector('#agent-preview:has-text("站内诊断计划")');
    assert.deepEqual(calls, ['speak', 'diagnose']);
    assert.equal((await state(a)).plan, null);
    await click('#agent-apply');
    await a.waitForSelector('h1:has-text("站内诊断计划")');
    assert.equal((await state(a)).plan.source, 'ai');
    log(
      'PASS',
      width,
      'L1/L49 audio, all sentences, feedback and recording, completion, MD/JSON/clipboard, AI preview'
    );

    // Independent offline work. The two clients contribute different lamps to L3.
    const b = await device();
    await b.goto(base + 'lesson.html?book=1&lesson=3');
    await b.waitForSelector('.mastery');
    await challenge(b);
    await record(b);
    await b.goto(base);
    await b.click('[data-agent=import]');
    await preview(
      b,
      fenced(
        {
          version: 1,
          plan: { ...plan, stageTitle: '旧计划' },
          notes: { '1:1': '旧讲义', '1:3': '第三课笔记' },
        },
        'json'
      )
    );
    await b.click('#agent-apply');
    await b.evaluate((key) => {
      const local = JSON.parse(localStorage.getItem(key));
      local.aiGuides['2:1'] = {
        goal: '讲一件小事',
        points: [
          { title: '起因', explain: '何时出发', example: 'Last week I went to the theatre.' },
          { title: '结果', explain: '说出结果', example: 'I could not hear the actors.' },
        ],
        keyWords: ['private', 'conversation', 'theatre'],
        keySentenceIndexes: [0, 7],
        pitfall: '注意时间',
        speakingPrompt: '聊聊你上周的经历',
        updatedAt: Date.now(),
      };
      localStorage.setItem(key, JSON.stringify(local));
    }, key);
    await b.reload();
    await b.waitForSelector('.stage-card');
    await go(3);
    await a.waitForSelector('.mastery');
    await a.locator('#stream .copy').last().click();
    await lit('listened');
    await go();
    await connect(a);
    await click('[data-agent=import]');
    await a.fill('#agent-reply', '{"version":1,"notes":{"__proto__":"bad"}}');
    await click('#agent-parse');
    await a.waitForSelector('#agent-status:has-text("课号")');
    assert(await a.isHidden('#agent-apply'));
    await preview(a, fenced(response));
    const summary = await a.innerText('#agent-preview');
    for (const text of [plan.stageTitle, '3 课', response.coachNote, '1:1', '4 句'])
      assert(summary.includes(text));
    assert.equal(await a.locator('#agent-reply').evaluate((t) => t.scrollTop), 0);
    await shot('import');
    await click('#agent-apply');
    await a.waitForSelector('.coach-note:has-text("已经能开口问好了")');
    await a.waitForSelector('.studio-header [data-sync]:has-text("已同步")');
    assert.equal(row.payload.plan.stageTitle, plan.stageTitle);
    assert.equal(await a.innerText('.stage-card h1'), plan.stageTitle);
    assert.match(await a.innerText('#today-review'), /4 句/);
    assert.equal(await a.getAttribute('.stage-card .primary', 'href'), 'saved.html?mode=review');
    await connect(b);
    await click('.studio-header [data-sync]');
    await click('#sync-now');
    await a.waitForSelector('#sync-note:has-text("已同步")');
    const merged = await state(a);
    assert.equal(merged.aiGuides['2:1'].goal, '讲一件小事');
    for (const field of ['plan', 'mastery', 'customNotes', 'reviewQueue', 'aiGuides']) {
      assert.deepEqual(merged[field], row.payload[field]);
      assert.deepEqual(merged[field], (await state(b))[field]);
    }
    assert.equal(merged.plan.stageTitle, plan.stageTitle);
    assert.equal(merged.customNotes['1:1'].markdown, response.notes['1:1']);
    assert.equal(merged.customNotes['1:3'].markdown, '第三课笔记');
    assert(merged.completed_lessons['1:3']);
    assert.equal(merged.reviewQueue['1:1:0'].start, 15.11);
    assert.equal(await b.evaluate((k) => localStorage.getItem(k), ai), null);
    const backup = await download(a, '#export');
    await click('#close-sync');
    await a.waitForSelector('.studio-toast', { state: 'hidden' });
    await shot('plan');
    await click('[data-agent=export]');
    await a.waitForSelector('#agent-copy:enabled');
    isolated(await a.inputValue('#agent-packet'));
    assert.equal(JSON.parse(await download(a, '#agent-json')).stage.stageTitle, plan.stageTitle);
    await click('#agent-close');
    await click('.stage-card .primary');
    await a.waitForSelector('#review-audio');
    assert.equal(await a.innerText('#review-count'), '4');
    await shot('review');
    await go(1);
    await click('[data-mode=notes]');
    await a.waitForSelector('.note-body h2:has-text("开口第一句")');
    assert.equal(await a.innerText('.note-body strong'), 'Excuse me!');
    assert.equal(
      await a
        .locator(
          '#notesContent script,#notesContent img,.note-body [data-sync],.note-body [href^="javascript:"]'
        )
        .count(),
      0
    );
    assert(!(await a.evaluate(() => window.evil)));
    await shot('notes');
    await click('#theme');
    await a.waitForFunction(
      () => getComputedStyle(document.body).backgroundColor === 'rgb(21, 20, 19)'
    );
    await shot('notes-dark');
    isolated(await state(a));

    const c = await device();
    await c.goto(base);
    await c.click('.studio-header [data-sync]');
    await c.setInputFiles('#backup', {
      name: 'v3.json',
      mimeType: 'application/json',
      buffer: Buffer.from(backup),
    });
    await c.waitForSelector('.coach-note');
    for (const field of ['plan', 'mastery', 'customNotes', 'reviewQueue', 'aiGuides'])
      assert.deepEqual((await state(c))[field], merged[field]);
    await c.evaluate((key) => {
      const old = JSON.parse(localStorage.getItem(key));
      for (const field of ['mastery', 'plan', 'customNotes', 'reviewQueue', 'aiGuides'])
        delete old[field];
      for (const i of [1, 3, 5, 7, 9, 11])
        old.completed_lessons['1:' + i] = { completedAt: new Date().toISOString() };
      old.last_session = null;
      localStorage.setItem(key, JSON.stringify(old));
    }, key);
    await c.reload();
    await c.waitForSelector('h1:has-text("日常对话期")');
    assert.match(await c.getAttribute('.stage-card .primary', 'href'), /lesson=13/);
    assert.deepEqual(errors, []);
    log(
      'PASS',
      width,
      'import preview and XSS, review priority, live notes, two-client Supabase merge, JSON restore, V1 migration, no errors'
    );
  } finally {
    if (errors.length) console.error(errors);
  }
}
try {
  await Promise.all([verify(1440), verify(390)]);
} finally {
  await browser.close();
}
