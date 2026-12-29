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
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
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
  let requests = 0;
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
      reply = { pass: true, heard: 'fixture', tip: '读得很清楚' };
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
          '.reader-bar,.modes,.mastery,#lesson-guide,.guide-words,.sentence,.word-round,.challenge,.word-options,.ai-examples,.focus-head,.summary'
        ),
      ]
        .filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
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
          await click(`[data-choice="${choices.findIndex((w) => w !== word)}"]`);
          assert.equal(await el('.answer-hint').textContent(), word);
          await click(`[data-choice="${choices.indexOf(word)}"]`);
        } else if (i === 1) {
          await p.evaluate((w) => (window.testWord = w), word);
          await click('#read-word');
        } else if (i === 2) {
          await setKey(true);
          await record('#read-word');
        } else await click(`[data-choice="${choices.indexOf(word)}"]`);
        await el('#word-status.match').waitFor();
        if (i === 2) assert(judged.at(-1).includes(JSON.stringify(word)));
      }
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
    assert.equal(judged.length, 8);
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
