import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const b = await chromium.launch({ channel: 'chrome' });
try {
  const p = await b.newPage();
  const errors = [];
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  const base = 'http://127.0.0.1:8081/nce/';
  await p.goto(base + 'lesson.html?book=1&lesson=1');
  await p.waitForFunction(() => document.querySelector('#player')?.duration > 0, null, {
    timeout: 5000,
  });
  await p.click('[data-mode=notes]');
  await p.waitForSelector('#notesContent h1', { timeout: 5000 });
  const info = await p.evaluate(() => [
    player.currentSrc,
    document.querySelector('link[rel=manifest]').href,
    document.querySelector('#notesContent').innerText.slice(0, 45),
  ]);
  console.log(info);
  assert(info[0].startsWith('http://127.0.0.1:8080/NCE1'));
  assert.equal(info[1], base + 'manifest.webmanifest');
  assert.deepEqual(errors, []);
  console.log('PASS subpath and separate media origin');
} finally {
  await b.close();
}
