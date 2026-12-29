// Run against a live Vite server, using local Chrome with synthetic microphone input.
/* global player */ // Named <audio id="player"> in the page.waitForFunction callbacks.
import { log } from 'node:console';
import process from 'node:process';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
const base = process.argv[2] || 'http://127.0.0.1:8080/';
const folder = 'output/playwright';
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
const errors = [];
async function verify(mobile) {
  const width = mobile ? 390 : 1440,
    height = mobile ? 844 : 900;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.stack));
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(res.status() + ' ' + res.url());
  });
  page.on('dialog', async (dialog) => {
    errors.push(dialog.message());
    await dialog.dismiss();
  });
  const el = (s) => page.locator(s);
  const click = (s) => (mobile ? el(s).tap() : el(s).click());
  const goto = (path) => page.goto(base + path);
  const wait = (fn) => page.waitForFunction(fn);
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert(!overflow, 'horizontal overflow ' + name);
    await page.screenshot({ path: `${folder}/${width}-${name}.png` });
  };
  const audio = () =>
    el('#player').evaluate((a) => ({
      t: a.currentTime,
      d: a.duration,
      paused: a.paused,
      src: a.currentSrc,
    }));
  const lesson = 'lesson.html?book=1&lesson=49';
  const first = 'Do you want any meat today, Mrs. Bird?';
  const words = first.split(' ');
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('nce.studio.v1')));
  await goto('');
  await el('.resume').waitFor();
  assert.equal(await el('.studio-brand').innerText(), 'NCE Studio');
  assert.equal(await el('.books button').count(), 4);
  assert.equal(await el('.studio-tabs a').count(), 3);
  assert.equal(await el('.lesson-link').count(), 72);
  await shot('index');
  await click('[data-book="4"]');
  assert.equal(await el('.lesson-link').count(), 48);
  await click('[data-book="1"]');
  await click('[data-sync]');
  await el('#sync-modal[open]').waitFor();
  assert.equal(await el('#cloud-fields input').count(), 4);
  assert.match(await el('#sync-note').innerText(), /本地已存/);
  await shot('sync');
  await click('#close-sync');
  await click('#theme');
  await page.reload();
  await el('.resume').waitFor();
  assert.equal(await el('html').getAttribute('data-theme'), 'dark');
  await click('#theme');
  // V3 starts at L01 and resumes an unfinished lesson across visits.
  assert.match(await el('.resume .primary').innerText(), /L01/);
  await click('.lesson-link[href$="lesson=49"]');
  await el('.active .copy').waitFor();
  await goto('');
  await el('.resume').waitFor();
  assert.match(await el('.resume .primary').innerText(), /继续.*L49/);
  await click('.resume .primary');
  await el('.active .copy').waitFor();
  await wait(() => document.querySelector('#player').readyState >= 1);
  assert.equal(await el('h1').innerText(), "At the butcher's");
  assert.equal(await el('.sentence').count(), 17);
  assert.equal(await el('.active .en').innerText(), first);
  assert.equal(await el('#rail').isVisible(), !mobile);
  if (!mobile) {
    await click('#collapse');
    assert(!(await el('#rail').isVisible()));
    await click('#collapse');
    await click('[data-book="2"]');
    assert.equal(await el('#rail-list a').count(), 96);
    await click('[data-book="1"]');
  }
  log(width, 'L49', await audio());
  assert(Math.abs((await audio()).d - 82.312) < 0.3);
  await shot('lesson');
  await click('[data-language="en"]');
  assert(!(await el('.active .cn').isVisible()));
  await click('[data-language="cn"]');
  assert(!(await el('.active .en').isVisible()));
  await click('[data-language="both"]');
  assert(await el('.active .cn').isVisible());
  await click('#mask');
  await page.waitForTimeout(190);
  assert.match(await el('.active .en').evaluate((e) => getComputedStyle(e).filter), /blur/);
  await click('.active .copy');
  await page.waitForTimeout(190);
  await wait(() => getComputedStyle(document.querySelector('.active .en')).filter === 'none');
  await wait(() => !player.paused && player.currentTime > 15.9);
  await click('#play');
  await click('#mask');
  await page.waitForTimeout(190);
  const wave = await el('.wave').boundingBox();
  await page.mouse.click(wave.x + wave.width * 0.6, wave.y + wave.height / 2);
  await wait(() => player.currentTime > 45 && player.currentTime < 53);
  await click('[data-index="0"] .copy');
  await wait(() => !player.paused && player.currentTime < 16.5);
  await click('#play');
  await click('#star');
  await click('#complete');
  await el('#speed').selectOption('1.25');
  assert.equal(await el('#player').evaluate((a) => a.playbackRate), 1.25);
  await el('#speed').selectOption('1');
  await click('#ab');
  await click('#next');
  await click('#ab');
  await el('#range').waitFor();
  await wait(() => !player.paused && player.currentTime < 16.5);
  await shot('ab');
  await el('#player').evaluate((a) => (a.currentTime = 23.12));
  await wait(() => !player.seeking && player.currentTime >= 15.7 && player.currentTime < 16.7);
  await click('#ab');
  assert(!(await el('#range').isVisible()));
  await click('#repeat');
  await el('#player').evaluate((a) => (a.currentTime = 20.49));
  await wait(() => !player.seeking && player.currentTime >= 15.7 && player.currentTime < 16.7);
  await click('#repeat');
  await click('#shadow');
  await el('#player').evaluate((a) => (a.currentTime = 20.5));
  await wait(() => player.paused);
  const gap = Date.now();
  await wait(() => !player.paused && player.currentTime >= 20.64);
  const elapsed = Date.now() - gap;
  assert(Math.abs(elapsed - 5916) < 450, 'shadow gap ' + elapsed);
  log(width, 'AB repeat + single repeat + gap', elapsed);
  await click('#shadow');
  await click('#play');
  await click('#record');
  await el('#record.recording').waitFor();
  await page.waitForTimeout(650);
  await click('#record');
  await el('#compare').waitFor();
  await click('#mine');
  await click('#native');
  await wait(() => !player.paused && player.currentTime >= 20.64);
  await click('#dismiss');
  await click('[data-mode="notes"]');
  await el('#notesContent h1').first().waitFor();
  await click('[data-mode="words"]');
  await el('.word-item').first().waitFor();
  await shot('words');
  await click('[data-mode="challenge"]');
  await click('#toggle-full');
  assert.equal(await el('.modes [aria-pressed=true]').count(), 1);
  await shot('challenge');
  await click('#listen');
  await wait(() => !player.paused && player.currentTime > 15.71);
  await wait(() => player.paused);
  assert(Math.abs((await audio()).t - 20.64) < 0.13);
  if (mobile) {
    await click('#switch-method');
    await el('#type').waitFor();
    await click('#switch-method');
    const tile = (w) =>
      page
        .getByRole('button', { name: w, exact: true })
        .and(el('#bank button:enabled'))
        .first()
        .tap();
    await tile('Do');
    await click('#tray button');
    assert.equal(await el('#tray .chip').count(), 0);
    for (const w of words) await tile(w);
    assert.equal(await el('#tray .right').count(), words.length);
    await shot('filled');
    const speak = await el('#speak').boundingBox(),
      tabs = await el('.studio-tabs').boundingBox();
    assert(speak.y + speak.height <= tabs.y, 'mic overlapped by mobile tabs');
    await click('#submit');
  } else {
    await el('#type').waitFor();
    await page.keyboard.press('Tab');
    await page.keyboard.type('zo you want any meat today mrs bird');
    assert.equal(await el('.word-slot.right').count(), words.length);
    await shot('filled');
    await page.keyboard.press('Enter');
  }
  await wait(() => document.querySelector('.challenge .kicker')?.innerText.includes('2 / 17'));
  await click('#save-prompt');
  await click('[data-mode="read"]');
  await click('#theme');
  await page.waitForTimeout(280);
  await shot('dark');
  await click('#theme');
  await goto('saved.html');
  await el('#replay-0').waitFor();
  assert.equal(await el('.saved-item').count(), 2);
  await shot('saved');
  await click('#blind');
  await click('#replay-0');
  await wait(() => !player.paused && player.currentTime >= 20.64);
  await wait(() => player.paused);
  assert(Math.abs((await audio()).t - 23.3) < 0.13);
  await click('#drill');
  await el('#listen').waitFor();
  if (mobile) await click('#switch-method');
  await page.keyboard.type('yes please');
  await page.keyboard.press('Enter');
  await page.keyboard.type(first);
  await page.keyboard.press('Enter');
  await el('.summary').waitFor();
  await click('#leave');
  await click('#remove-0');
  assert.equal((await state()).saved_sentences.length, 1);
  await click('[data-sync]');
  const promise = page.waitForEvent('download');
  await click('#export');
  const download = await promise;
  const buffer = await readFile(await download.path());
  const backup = JSON.parse(buffer);
  assert.equal(backup.saved_sentences.length, 1);
  assert(backup.completed_lessons['1:49']);
  assert(Object.values(backup.daily_study_logs).some((n) => n > 0));
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await click('[data-sync]');
  await el('#backup').setInputFiles({ name: 'nce.json', mimeType: 'application/json', buffer });
  await el('#replay-0').waitFor();
  await goto('');
  await el('.resume').waitFor();
  assert.match(await el('.resume .primary').innerText(), /L01/);
  assert.equal(await el('.lesson-link[href*="lesson=49"] .done').count(), 1);
  await shot('resume');
  await goto(lesson + '&sentence=5');
  await el('[data-index="5"].active').waitFor();
  await click('[data-mode="challenge"]');
  await click('#toggle-full');
  await wait(() => document.querySelector('.challenge .kicker')?.innerText.includes('2 / 17'));
  await page.evaluate(() => {
    window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
  });
  await click('#speak');
  await el('.studio-toast').waitFor();
  await page.evaluate(() => {
    window.SpeechRecognition = class {
      start() {
        if (this.lang !== 'en-US') throw new Error('Unexpected recognition language');
        this.onresult({ results: [[{ transcript: 'Yes please' }]] });
        this.onend();
      }
      abort() {}
    };
  });
  await click('#speak');
  await el('#submit.ready').waitFor();
  await click('#submit');
  await click('[data-mode="read"]');
  await page.evaluate(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined }));
  await click('#record');
  assert.match(await el('.studio-toast').innerText(), /HTTPS/);
  for (const book of [2, 3, 4]) {
    await goto('lesson.html?book=' + book + '&lesson=1');
    await el('.active .en').waitFor();
    await wait(() => player.duration > 0);
    await shot('book' + book);
  }
  await goto('lesson.html#NCE1/049&050－At%20the%20Butcher%27s');
  await el('.active .en').waitFor();
  assert.equal(await el('h1').innerText(), "At the butcher's");
  for (const [btn, target] of [
    ['startLearningBtn', '#flashcard'],
    ['startBrowseBtn', '#wordGrid'],
    ['startDictationBtn', '#startBtn'],
  ]) {
    await goto('vocabulary.html?book=1&lesson=49');
    await wait(() => document.querySelector('#startLesson')?.value === '49');
    if (btn === 'startLearningBtn') await shot('vocabulary');
    await click('#' + btn);
    await el(target).waitFor();
    if (target === '#flashcard') await click('#showAnswerBtn');
    if (target === '#startBtn') await click('#startBtn');
    await page.waitForTimeout(460);
    await shot(target.slice(1));
  }
  if (process.env.CHECK_OFFLINE) {
    await goto(lesson);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await wait(() => navigator.serviceWorker.controller && player.duration > 0);
    await context.setOffline(true);
    await page.reload();
    await el('.active .copy').waitFor();
    await click('#play');
    await wait(() => !player.paused && player.currentTime > 15.8);
    await context.setOffline(false);
    log(width, 'cached offline reload and playback OK');
  }
  log(width, 'passed');
  await context.close();
}
try {
  await Promise.all([verify(false), verify(true)]);
  assert.deepEqual(errors, []);
  log('PASS, no console errors, page exceptions or HTTP errors');
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}
