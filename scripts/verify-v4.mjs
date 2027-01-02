// Run against the /nce-studio/ production preview. Use the installed Chrome only.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { log } from 'node:console';
import { readFile, mkdir } from 'node:fs/promises';
import process from 'node:process';
import { chromium } from 'playwright-core';

const base = process.argv[2] || 'http://127.0.0.1:4174/nce-studio/';
const folder = 'output/playwright';
await mkdir(folder, { recursive: true });
const guides = JSON.parse(await readFile('public/guides/nce1.json', 'utf8'));
const fixture = {
  goal: '复述一次在剧场听不清的经历。',
  points: [
    {
      title: '说时间',
      explain: '先说上周，再说去哪里。',
      example: 'Last week I went to the theatre.',
    },
    { title: '表达不满', explain: '说明哪里让你不舒服。', example: 'I could not hear the actors.' },
  ],
  keyWords: ['private', 'conversation', 'theatre'],
  keySentenceIndexes: [0, 7],
  pitfall: '先说时间，再交代发生了什么。',
  speakingPrompt: '用英文说说你上次去剧场的经历。',
};
const marker = 'fixture-v4-private-key';
function isolated(value) {
  assert.doesNotMatch(
    JSON.stringify(value),
    /fixture-v4-private-key|nce\.studio\.ai\.v1|apiKey|input_audio|wavBase64|data:audio|blob:|fixture-token/
  );
}
async function download(page, selector) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click(selector)]);
  const body = JSON.parse(await readFile(await file.path(), 'utf8'));
  isolated(body);
  return body;
}
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});

// Two independent, signed-in browser profiles backed by one mock Supabase row.
async function verifySync(a, backup, word) {
  const b = await browser.newPage({ serviceWorkers: 'block' });
  const user = { id: '00000000-0000-4000-8000-000000000001', email: 'learner@example.invalid' };
  let row;
  const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('nce.studio.v1')));
  async function connect(page) {
    await page.route('https://studio.invalid/**', (route) => {
      const req = route.request(),
        url = new URL(req.url());
      const respond = (json) =>
        route.fulfill({ json, headers: { 'Access-Control-Allow-Origin': '*' } });
      if (url.pathname === '/auth/v1/token')
        return respond({
          access_token: 'fixture-token',
          refresh_token: 'fixture-token',
          token_type: 'bearer',
          expires_in: 3600,
          user,
        });
      assert.equal(url.pathname, '/rest/v1/studio_state');
      if (req.method() === 'GET') return respond(row ? [row] : []);
      const data = req.postDataJSON();
      isolated(data);
      if (req.method() === 'POST') row = { ...data, revision: 1 };
      else {
        assert.equal(url.searchParams.get('revision'), 'eq.' + row.revision);
        row = { ...row, ...data };
      }
      return respond([{ revision: row.revision }]);
    });
    await page.click('.studio-header [data-sync]');
    for (const [name, val] of Object.entries({
      url: 'https://studio.invalid',
      key: 'fixture-only',
      email: user.email,
      password: 'fixture-only',
    }))
      await page.fill(`#cloud-fields [name="${name}"]`, val);
    await page.click('#cloud-fields .primary');
    await page.waitForSelector('#sync-note:has-text("已同步")');
    await page.click('#close-sync');
  }
  async function refresh(page) {
    await page.click('.studio-header [data-sync]');
    await page.click('#sync-now');
    await page.waitForSelector('#sync-note:has-text("已同步")');
    await page.click('#close-sync');
  }
  try {
    const id = word.id;
    await b.goto(base + 'saved.html?mode=words');
    const restore = async (data) => {
      await b.click('.studio-header [data-sync]');
      await b.setInputFiles('#backup', {
        name: 'study.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(data)),
      });
      await b.waitForSelector('#sync-modal', { state: 'hidden' });
    };
    const old = { ...backup, reviewQueue: {} };
    delete old.wrong_words;
    await restore(old);
    await b.waitForSelector('h2:text-is("还没有错词")');
    // Older timestamp, higher count. Imported credentials and recordings must not survive.
    Object.assign(backup.wrong_words[id], {
      wrongCount: 7,
      apiKey: marker,
      metadata: { value: marker },
      audio: 'blob:discard',
      input_audio: { data: 'data:audio/wav;base64,discard' },
    });
    backup.reviewQueue[id].providerResponse = { value: marker };
    await restore(backup);
    isolated(await saved(b));
    await connect(a);
    await connect(b);
    await refresh(a);
    const merged = await saved(a);
    assert.deepEqual(merged.wrong_words, (await saved(b)).wrong_words);
    assert.equal(merged.wrong_words[id].wrongCount, 7);
    assert.equal(merged.wrong_words[id].lastWrongAt, word.lastWrongAt);
    assert.deepEqual(merged.wrong_words, row.payload.wrong_words);
    await a.click('#drill-words');
    await a.click(`[data-choice]:text-is("${word.word}")`);
    await a.waitForSelector('h2:text-is("错词全部攻克！")');
    const synced = a.waitForRequest(
      (req) => req.method() === 'PATCH' && req.postDataJSON().payload.removed[id]
    );
    await a.click('#master-words');
    await synced;
    await a.waitForSelector('h2:text-is("还没有错词")');
    await refresh(b);
    await b.waitForSelector('h2:text-is("还没有错词")');
    await restore(backup);
    const removed = await saved(b);
    assert(removed.removed[id]);
    assert.equal(removed.wrong_words[id].removedAt, removed.removed[id]);
    assert.equal(removed.reviewQueue[id].removedAt, removed.removed[id]);
    // A genuinely new miss revives the entry and a due card on both clients.
    await b.goto(base + 'lesson.html?book=1&lesson=1');
    await b.click('#to-focus');
    const revived = b.waitForRequest(
      (req) =>
        req.method() === 'PATCH' && req.postDataJSON().payload.wrong_words[id]?.wrongCount === 8
    );
    await b.click(`[data-choice]:not(:text-is("${word.word}"))`);
    await revived;
    await refresh(a);
    await a.waitForSelector('.wrong-count:text-is("错 8 次")');
    const active = await saved(a);
    assert(!active.wrong_words[id].removedAt && !active.reviewQueue[id].removedAt);
    assert.equal(await a.innerText('#review-count'), '1');
    isolated(active);
    isolated(row.payload);
  } finally {
    await b.context().close();
  }
}

async function verify(width, height) {
  const mobile = width === 390;
  const p = await browser.newPage({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
  });
  const el = (s) => p.locator(s);
  const click = (s) => (mobile ? el(s).first().tap() : el(s).first().click());
  const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('nce.studio.v1')));
  const errors = [],
    judged = [];
  let requests = 0,
    pass = true;
  p.setDefaultTimeout(9500);
  p.on('pageerror', (error) => errors.push(error.message));
  p.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
  });
  await p.addInitScript(() => {
    window.playedWords = [];
    document.addEventListener(
      'playing',
      (e) => {
        if (e.target.id === 'word-player') window.playedWords.push(decodeURI(e.target.currentSrc));
      },
      true
    );
    window.SpeechRecognition = class {
      start() {
        this.onresult({ results: [[{ transcript: window.testWord }]] });
        this.onend();
      }
      abort() {}
    };
    window.said = [];
    window.speechSynthesis.speak = (u) => window.said.push(u.text);
  });
  await p.route('https://provider.invalid/**', async (route) => {
    const req = route.request();
    const body = req.postDataJSON();
    assert.equal(req.headers().authorization, 'Bearer ' + marker);
    assert(!JSON.stringify(body).includes(marker));
    const content = body.messages[0].content;
    let reply;
    if (Array.isArray(content)) {
      const { format, data } = content[1].input_audio;
      assert.equal(format, 'wav');
      const wav = Buffer.from(data, 'base64');
      assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
      assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
      assert.equal(wav.readUInt32LE(24), 16000);
      assert(wav.length > 9644);
      judged.push(content[0].text);
      reply = { pass, heard: 'fixture', tip: '读得很清楚' };
    } else if (content.includes('keySentenceIndexes')) {
      requests++;
      reply =
        requests === 1
          ? { ...fixture, keySentenceIndexes: [0, 1234] }
          : { ...fixture, apiKey: 'discard-me', metadata: { other: 'discard-me' } };
    } else {
      assert(content.includes(guides['1:1'].speakingPrompt));
      reply = {
        praise: '说得清楚',
        fix: '注意语调',
        native: 'Is this your bag?',
        translation: '这是你的包吗？',
      };
    }
    return route.fulfill({
      json: { choices: [{ message: { content: JSON.stringify(reply) } }] },
      headers: { 'Access-Control-Allow-Origin': '*' },
    });
  });
  async function check(name, shot = false) {
    await p.evaluate(() => document.fonts.ready);
    const overflow = await p.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll(
          '.reader-bar,.modes,.mastery,#lesson-guide,.guide-words,.sentence,.word-round,.challenge,.word-options,.ai-examples,.focus-head,.summary,.review-tabs,.review-tabs a,.saved-list,.saved-list > .row,.mistake-word,.review-prompt,.review-info,.ratings'
        ),
      ]
        .filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth)
        .map((n) => n.id || n.className || n.tagName)
    );
    assert.deepEqual(overflow, [], name + ' overflow ' + JSON.stringify(overflow));
    if (shot) await p.screenshot({ path: `${folder}/v4-${width}-${name}.png` });
  }
  async function setKey(on) {
    await p.evaluate(
      (key) => {
        if (!key) return localStorage.removeItem('nce.studio.ai.v1');
        localStorage.setItem(
          'nce.studio.ai.v1',
          JSON.stringify({
            provider: 'Google Gemini',
            baseUrl: 'https://provider.invalid/v1',
            model: 'test',
            apiKey: key,
          })
        );
      },
      on ? marker : ''
    );
  }
  async function record(selector) {
    await click(selector);
    await el(selector + '[aria-pressed=true]').waitFor();
    await p.waitForTimeout(660);
    await click(selector);
  }
  async function play(selector, word) {
    const count = await p.evaluate(() => window.playedWords.length);
    await el(selector)
      .first()
      .evaluate((n) => n.scrollIntoView({ block: 'center' }));
    await click(selector);
    await p.waitForFunction((n) => window.playedWords.length > n, count);
    const url = await p.evaluate(() => window.playedWords.at(-1));
    assert(
      url.startsWith(base + 'words/nce') && url.includes('/' + word + '_') && url.endsWith('.mp3'),
      url
    );
    await p.waitForFunction(() => {
      const a = document.querySelector('#word-player');
      return !a.error && a.duration > 0 && a.currentTime > 0;
    });
  }
  async function verifyWords() {
    await click('#lesson-export');
    const packet = await download(p, '#agent-json:enabled');
    assert.equal(packet.wrongWords.length, 1);
    assert.equal(packet.wrongWords[0].book, 2);
    assert.equal(packet.weakSentences.length, 0);
    assert(!JSON.stringify(packet).includes('audioUrl'));
    const md = await p.inputValue('#agent-packet');
    assert(md.includes('## 错词本') && md.includes(packet.wrongWords[0].word));
    isolated(md);
    await p.selectOption('#agent-scope', 'weak');
    assert.equal((await download(p, '#agent-json:enabled')).wrongWords.length, 4);
    await click('#agent-close');
    await p.goto(base + 'saved.html');
    await el('#saved-count').waitFor();
    assert.equal(await el('.review-tabs a').count(), 3);
    assert.equal(await el('#saved-count').innerText(), '0');
    await check('saved');
    await click('#radio');
    await p.selectOption('#radio-source', 'saved');
    assert.equal(await el('#radio-title').innerText(), '还没有原音难句');
    await click('#close-radio');
    await click('#review-tab');
    await el('#review-audio').waitFor();
    const items = Object.values((await state()).wrong_words).sort((a, b) =>
      a.lastWrongAt.localeCompare(b.lastWrongAt)
    );
    assert.equal(items.length, 4);
    for (const [i, w] of items.entries()) {
      assert.equal(await el('#review-count').innerText(), String(4 - i));
      assert.equal(await el('.review-prompt small').innerText(), '错词');
      assert.equal(await el('.review-prompt h2').innerText(), w.meaning);
      assert(await el('#review-type').isHidden());
      assert.equal(await el('#answer-text').count(), 0);
      assert.equal((await el('#review-audio').innerText()).trim(), '听单词发音');
      if (!i) await play('#review-audio', w.word);
      if (i === 3) {
        await click('#review-remove');
        assert((await state()).reviewQueue[w.id].removedAt);
        assert(!(await state()).wrong_words[w.id].removedAt);
        break;
      }
      await click('#reveal-en');
      assert.equal(await el('#answer-text').innerText(), w.word);
      assert.equal(await el('.review-phonetic').innerText(), '/' + w.phonetic + '/');
      await check('word-review', !i);
      const rating = ['again', 'good', 'easy'][i];
      await click(`[data-rate="${rating}"]`);
      const rated = (await state()).reviewQueue[w.id];
      assert.equal(rated.intervalDays, [1, 3, 7][i]);
      assert.equal(rated.lapses, Number(!i));
      assert(Date.parse(rated.nextReviewAt) > Date.now());
    }
    await click('.review-tabs a[href$="mode=words"]');
    await el('#drill-words').waitFor();
    assert.equal(await el('#wrong-words-count').innerText(), '4');
    assert.deepEqual(
      await el('.mistake-word h2').allTextContents(),
      items.map((w) => w.word).reverse()
    );
    await check('wrong-words', true);
    await play('#word-audio-0', items[3].word);
    for (let i = 0; i < 3; i++) await click('#remove-word-0');
    const first = items[0];
    assert.equal(await el('#wrong-words-count').innerText(), '1');
    assert.equal(await el('.wrong-count').innerText(), '错 2 次');
    assert.match(await el('.mistake-word a').getAttribute('href'), /book=1&lesson=1$/);
    await click('.studio-header [data-sync]');
    const backup = await download(p, '#export');
    await click('#close-sync');
    await setKey(false);
    await click('#drill-words');
    const bank = await el('[data-choice]').allTextContents();
    assert.equal(new Set(bank).size, 4);
    await p.evaluate(() => (window.testWord = 'incorrect'));
    await click('#read-word');
    assert.equal(await el('.word-round button:enabled').count(), 0);
    assert.equal(await el('.answer-hint').innerText(), first.word);
    await el('.phase-label:text-is("错词返场")').waitFor();
    assert.notDeepEqual(await el('[data-choice]').allTextContents(), bank);
    await check('word-drill');
    await p.evaluate((w) => (window.testWord = w), first.word);
    await click('#read-word');
    await el('#master-words').waitFor();
    await click('#leave-drill');
    assert.equal(await el('#review-count').innerText(), '1');
    const updated = (await state()).wrong_words[first.id];
    assert.equal(updated.wrongCount, 3);
    assert.equal((await state()).reviewQueue[first.id].lapses, 1);
    await setKey(true);
    await verifySync(p, backup, updated);
    log(
      'PASS',
      width,
      'wrong-word retry, book, voice drill, SRS ratings, scoped Agent packet, two-client sync, tombstones, re-miss'
    );
  }
  try {
    for (const [book, id] of [
      [1, 1],
      [1, 3],
      [1, 49],
      [2, 1],
    ]) {
      const key = book + ':' + id,
        guide = guides[key],
        name = 'b' + book + '-l' + id;
      await p.goto(base + `lesson.html?book=${book}&lesson=${id}`);
      await el('#lesson-guide[open]').waitFor();
      await setKey(false);
      assert.equal(
        await el('#lesson-guide').getAttribute('data-source'),
        guide ? 'curated' : 'fallback'
      );
      assert.equal(await el('.modes [aria-pressed=true]').getAttribute('data-mode'), 'read');
      const goal = await el('.guide-goal').textContent();
      const titles = await el('.patterns h4').allTextContents();
      const words = await el('.guide-words strong').allTextContents();
      const indexes = await el('.sentence.core').evaluateAll((rows) =>
        rows.map((r) => +r.dataset.index)
      );
      const lines = await el('#stream .en').allTextContents();
      assert(titles.length >= 2 && titles.length <= 3 && titles.every(Boolean));
      assert(words.length >= 3 && words.length <= 6);
      assert(indexes.length >= 2 && indexes.length <= 3 && indexes.length < lines.length);
      assert.deepEqual(
        await el('.core-badge:visible').allTextContents(),
        indexes.map(() => '★ 核心句')
      );
      if (guide) {
        assert.equal(goal, guide.goal);
        assert.deepEqual(
          titles,
          guide.points.map((point) => point.title)
        );
        assert.deepEqual(words, guide.keyWords);
        assert.deepEqual(indexes, guide.keySentenceIndexes);
        assert((await el('.pitfall').innerText()).includes(guide.pitfall));
      } else {
        assert(goal.includes('A Private Conversation'));
        assert(words.every((w) => !/^(a|an|the|is|i|you|and|please|sir|of|this|yes|no)$/i.test(w)));
        await el('#refine-guide').waitFor();
        await p.reload();
        await el('.patterns').waitFor();
        assert.deepEqual(await el('.guide-words strong').allTextContents(), words);
        assert.deepEqual(
          await el('.sentence.core').evaluateAll((rows) => rows.map((r) => +r.dataset.index)),
          indexes
        );
      }
      await check(name + '-guide', true);
      await click('#lesson-guide summary');
      assert(await el('.patterns').isHidden());
      await click('#lesson-guide summary');
      await click('[data-example="0"]');
      assert.equal(
        await p.evaluate(() => window.said.at(-1)),
        await el('.patterns em').first().textContent()
      );
      for (const [i, word] of words.entries()) {
        const selector = `.guide-words [data-word="${i}"]`;
        const parts = await el(selector + ' span').allTextContents();
        assert(parts[0].startsWith('/') && parts[1].trim());
        await play(selector, word);
      }
      if (id === 3) await check(name + '-words', true);
      await click('#to-dialogue');
      await p.waitForFunction(
        () => Math.abs(document.querySelector('#stream').getBoundingClientRect().top - 110) < 3
      );
      const term = el('.key-term').first();
      const index = +(await term.getAttribute('data-term'));
      const active = await el('.sentence.active').getAttribute('data-index');
      await play('.key-term', words[index]);
      assert.equal(await el('.sentence.active').getAttribute('data-index'), active);
      assert((await el('.studio-toast').innerText()).includes(words[index]));
      assert(await el('#player').evaluate((a) => a.paused));
      await check(name + '-dialogue', id === 3 || id === 49);
      if (id === 1 && book === 1) {
        await p.waitForFunction(() => document.querySelector('#player').readyState >= 1);
        await el('.play-line')
          .last()
          .evaluate((n) => n.scrollIntoView({ block: 'center' }));
        await el('.play-line').last().click();
        await el('.sentence.active:last-child').waitFor();
        await el('[data-lamp=listened][aria-pressed=true]').waitFor();
        await p.waitForFunction(() => {
          const audio = document.querySelector('#player');
          return !audio.error && !audio.paused && audio.currentTime > 30.5;
        });
        await el('#player').evaluate((a) => a.pause());
      }
      await click('#to-focus');
      await el('.word-round').waitFor();
      assert.match(await el('#toggle-full').innerText(), new RegExp(lines.length + ' 句'));
      await click('#toggle-full');
      assert((await el('.challenge .kicker').innerText()).includes('1 / ' + lines.length + ' '));
      await check(name + '-full', id === 49);
      await click('#toggle-full');
      const first = words[0];
      const wordId =
        key +
        ':word-' +
        first
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
      let originalChoices;
      for (const [i, word] of words.entries()) {
        await el(`[data-word-index="${i}"]`).waitFor();
        const choices = await el('[data-choice]').allTextContents();
        assert.equal(new Set(choices).size, 4);
        assert(choices.includes(word));
        await check(name + '-recognition', i === 0 && id === 49);
        if (i === 0) {
          await play('#listen-word', word);
          await click('#phonetic');
          assert.match(await el('#phonetic').textContent(), /^\/.+\/$/);
          originalChoices = choices;
          const played = await p.evaluate(() => window.playedWords.length);
          const started = Date.now();
          await click(`[data-choice="${choices.findIndex((w) => w !== word)}"]`);
          assert.equal(await el('.word-round button:enabled').count(), 0);
          assert.equal(await el('[data-choice].wrong').count(), 1);
          assert.equal(await el('.answer-hint').textContent(), word);
          await el('.answer-hint').evaluate((button) => button.click());
          assert.equal(
            await el('#word-status.miss').innerText(),
            `✗ ${word} · 已记入错词本，稍后返场`
          );
          const snapshot = await state();
          const item = snapshot.wrong_words[wordId],
            line = snapshot.reviewQueue[wordId];
          assert.equal(item.word, word);
          assert.equal(item.wrongCount, 1);
          assert.equal(line.source, 'word');
          assert.equal(line.en, word);
          assert.equal(line.cn, item.meaning);
          for (const prop of ['phonetic', 'pos', 'audioUrl']) assert.equal(line[prop], item[prop]);
          assert(Date.parse(line.nextReviewAt) <= Date.now());
          const saved = snapshot.challenges[key + ':focus'];
          assert.deepEqual(saved.retryQueue, [0]);
          assert.equal(saved.queue[0], 1);
          assert.equal(saved.index, 0);
          await p.waitForFunction((n) => window.playedWords.length > n, played);
          await el('[data-word-index="1"]').waitFor();
          const elapsed = Date.now() - started;
          assert(elapsed >= 1150 && elapsed < 3000, 'wrong answer reveal ' + elapsed + ' ms');
          if (key === '1:3') {
            await p.reload();
            await click('[data-mode=challenge]');
            await el('[data-word-index="1"]').waitFor();
          }
          continue;
        } else if (i === 1) {
          await p.evaluate((w) => (window.testWord = w), word);
          await click('#read-word');
        } else if (i === 2) {
          await setKey(true);
          await record('#read-word');
        } else await click(`[data-choice="${choices.indexOf(word)}"]`);
        await el('#word-status.match').waitFor();
        assert.equal(await el('#word-status').innerText(), '✓ ' + word);
        assert.equal(await el('.word-round button:enabled').count(), 0);
        if (i === 2) assert(judged.at(-1).includes(JSON.stringify(word)));
      }
      await el('.phase-label:text-is("第一关 · 错词返场")').waitFor();
      assert.equal(await el('.word-round .kicker').innerText(), '还剩 1 词');
      assert.equal(await el('.core-round').count(), 0);
      const retry = (await state()).challenges[key + ':focus'];
      assert(retry.isRetryPass && retry.index === words.length - 1);
      assert.deepEqual(retry.queue, [0]);
      assert.deepEqual(retry.retryQueue, []);
      const bank = await el('[data-choice]').allTextContents();
      assert.equal(new Set(bank).size, 4);
      if (key !== '1:3') assert.notDeepEqual(bank, originalChoices);
      if (key === '1:1') {
        if (!mobile) await p.mouse.move(0, 0);
        await check('word-retry', true);
        pass = false;
        await record('#read-word');
        await el('#word-status.miss').waitFor();
        pass = true;
        assert.equal(await el('.word-round button:enabled').count(), 0);
        assert.equal((await state()).wrong_words[wordId].wrongCount, 2);
        await el('[data-choice]:enabled').first().waitFor();
        assert.notDeepEqual(await el('[data-choice]').allTextContents(), bank);
        await p.reload();
        await click('[data-mode=challenge]');
        await el('.phase-label:text-is("第一关 · 错词返场")').waitFor();
      }
      await click(`[data-choice]:text-is("${first}")`);
      await el('#word-status.match').waitFor();
      assert.equal(await el('.right[data-choice]').textContent(), first);
      assert.equal(await el('.core-round').count(), 0);
      await el('.phase-label:text-is("第二关 · 核心句型实战")').waitFor();
      for (const [i, idx] of indexes.entries()) {
        await el(`.core-round [data-sentence="${idx}"]`).waitFor();
        assert(
          (await el('.challenge .kicker').innerText()).includes(`${i + 1} / ${indexes.length} `)
        );
        assert.equal((await state()).last_session.sentenceIndex, idx);
        assert(!(await state()).mastery[key]?.challenged);
        await check(name + '-core', i === 0 && id === 49);
        if (i === 0) {
          await record('#speak');
          await el('#feedback .match').waitFor();
          assert(judged.at(-1).includes(JSON.stringify(lines[idx])));
        } else {
          if (mobile) {
            for (const token of lines[idx].split(/\s+/).filter((w) => /[a-z0-9]/i.test(w))) {
              await el('#bank button:enabled')
                .and(p.getByRole('button', { name: token, exact: true }))
                .first()
                .tap();
            }
          } else await p.fill('#type', lines[idx]);
          await click('#submit.ready');
        }
      }
      await el('.focus-done').waitFor();
      assert((await state()).mastery[key].challenged);
      assert.equal(await el('[data-lamp=challenged]').getAttribute('aria-pressed'), 'true');
      assert(
        (await el('.focus-done h2').innerText()).includes(
          `${words.length}/${words.length} + 核心句 ${indexes.length}/${indexes.length}`
        )
      );
      await check(name + '-done', id === 49);
      await click('#focus-coach');
      assert.deepEqual(await el('.pattern-chips span').allTextContents(), titles);
      if (guide)
        assert.equal(await el('.ai-examples li').first().textContent(), guide.speakingPrompt);
      await check(name + '-coach', id === 3 || id === 49);
      if (key === '1:1') {
        await click('.text-mode summary');
        await p.fill('#ai-draft', 'Is this your bag?');
        await click('#ask-ai');
        await el('#ai .stage-next').waitFor();
        assert.match(await el('#ai .stage-next').getAttribute('href'), /book=1&lesson=3$/);
        await el('.studio-toast').waitFor({ state: 'hidden' });
        const button = await el('#ai .stage-next').boundingBox();
        assert(button.y > 98 && button.y + button.height < height - (mobile ? 64 : 0));
        await check(name + '-next', true);
      }
      log(
        'PASS',
        width,
        key,
        words.length,
        'words +',
        indexes,
        'of',
        lines.length,
        'sentences, recognition, WAV, core, coach'
      );
    }
    assert.equal(judged.length, 9);
    await click('[data-mode=read]');
    await click('#refine-guide');
    await el('.studio-toast:has-text("不符")').waitFor();
    assert(!(await state()).aiGuides['2:1']);
    await click('#refine-guide');
    await el('#lesson-guide[data-source=ai]').waitFor();
    const { updatedAt, ...content } = (await state()).aiGuides['2:1'];
    assert(updatedAt > 0);
    assert.deepEqual(content, fixture);
    assert(!JSON.stringify(await state()).includes(marker));
    await p.reload();
    await el('#lesson-guide[data-source=ai]').waitFor();
    await click('[data-mode=ai]');
    assert.equal(await el('.featured-prompt').innerText(), fixture.speakingPrompt);
    await click('[data-mode=read]');
    await verifyWords();
    await p.goto(base + 'lesson.html?book=1&lesson=3');
    await el('#lesson-guide[data-source=curated]').waitFor();
    await p.waitForFunction(
      async () =>
        navigator.serviceWorker.controller &&
        (await caches.match(new URL('guides/nce1.json', location.href))) &&
        !!(await caches.match(new URL('words/nce1/umbrella_a.mp3', location.href)))
    );
    await p.context().setOffline(true);
    await p.reload();
    await el('#lesson-guide[data-source=curated]').waitFor();
    assert.equal(await el('.guide-goal').innerText(), guides['1:3'].goal);
    await play('.guide-words button', 'umbrella');
    await p.context().setOffline(false);
    await click('#theme');
    await p.evaluate(() => window.scrollTo(0, 0));
    await check('offline-dark', true);
    // No standalone MP3 exists for Customs. Also check focus resume across a page reload.
    await p.goto(base + 'lesson.html?book=1&lesson=15');
    await el('#lesson-guide[data-source=curated]').waitFor();
    await click('.guide-words button:has-text("Customs")');
    assert.equal(await p.evaluate(() => window.said.at(-1)), 'Customs');
    await click('[data-mode=challenge]');
    await click('[data-choice]:text-is("Customs")');
    await el('[data-word-index="1"]').waitFor();
    await click('#toggle-full');
    assert.match(await el('.challenge .kicker').innerText(), /1 \//);
    await p.reload();
    await click('[data-mode=challenge]');
    await el('[data-word-index="1"]').waitFor();
    assert.deepEqual(errors, []);
    log(
      'PASS',
      width,
      'invalid/valid AI guide, key isolation, persistence, offline guide + native audio; no console/page/HTTP errors or overflow'
    );
  } catch (error) {
    if (!p.isClosed())
      log(
        'Failure',
        width,
        await p
          .evaluate(() => {
            const a = document.querySelector('#player');
            return {
              selected: document.querySelector('.sentence.active')?.dataset.index,
              time: a?.currentTime,
              paused: a?.paused,
              ready: a?.readyState,
              error: a?.error?.message,
              view: document.querySelector('.reader')?.dataset.view,
            };
          })
          .catch(() => null)
      );
    throw error;
  } finally {
    if (errors.length) console.error(errors);
    await p.context().close();
  }
}
try {
  await Promise.all([verify(1440, 900), verify(390, 844)]);
} finally {
  await browser.close();
}
