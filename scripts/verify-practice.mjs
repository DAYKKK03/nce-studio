import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
const base = process.argv[2] || 'http://127.0.0.1:4173/';
const b = await chromium.launch({ channel: 'chrome' });
const errors = [];
await mkdir('output/playwright', { recursive: true });
async function check(width) {
  const mobile = width === 390;
  const p = await b.newPage({
    viewport: { width, height: mobile ? 844 : 900 },
    hasTouch: mobile,
    isMobile: mobile,
  });
  p.setDefaultTimeout(12000);
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  p.on('pageerror', (e) => errors.push(e.stack));
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  p.on('dialog', async (d) => {
    errors.push(d.message());
    await d.dismiss();
  });
  async function config() {
    await p.goto(base + 'vocabulary.html?book=1&lesson=49');
    await p.waitForFunction(() => document.querySelector('#startLesson').value === '49');
    await p.selectOption('#wordCount', 'custom');
    await p.fill('#customWordCount', '1');
  }
  async function shot(name) {
    await p.waitForTimeout(330);
    const sizes = await p.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
    console.log(width, name, sizes);
    assert.equal(...sizes);
    await p.screenshot({ path: `output/playwright/${width}-${name}.png` });
  }
  await config();
  await p.click('#startLearningBtn');
  await p.click('#showAnswerBtn');
  await p.click('[data-level="2"]');
  await p.waitForSelector('#completionScreen');
  await p.goto(base + 'flashcard-result.html');
  await shot('flashcard-result');
  await config();
  await p.check('input[name="dictationMode"][value="offline"]');
  await p.selectOption('#dictationPlayCount', '1');
  await p.click('#startDictationBtn');
  await p.click('#startBtn');
  await shot('dictation-play');
  await p.click('#inputAnswersBtn');
  await p.fill('.input-item-input', 'butcher');
  await shot('dictation-input');
  await p.click('#submitBtn');
  await p.waitForURL('**/dictation-result.html');
  await shot('dictation-result');
  await config();
  await p.click('#generatePrintableBtn');
  await p.waitForSelector('#wordListContainer');
  await shot('printable');
  if (!mobile) {
    const save = p.waitForEvent('download');
    await p.click('#downloadPdfBtn');
    const pdf = await readFile(await (await save).path());
    assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
    console.log('PDF generated', pdf.length, 'bytes');
  }
  await p.close();
}
try {
  await Promise.all([check(390), check(1440)]);
  assert.deepEqual(errors, []);
  console.log('PASS practice tests');
} finally {
  if (errors.length) console.error(errors);
  await b.close();
}
