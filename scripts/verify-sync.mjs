// Offline integration check. All Supabase requests terminate inside Playwright.
import assert from 'node:assert/strict';
import process from 'node:process';
import { log } from 'node:console';
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'chrome' });
const base = process.argv[2] || 'http://127.0.0.1:8080/';
const errors = [];
const mobile = process.argv[3] === '390';
const syncButton = mobile ? '.mini-sync [data-sync]' : '#rail [data-sync]';
let row,
  conflict = false;
const user = { id: '00000000-0000-4000-8000-000000000001', email: 'student@example.invalid' };
async function device(lesson) {
  const p = await browser.newPage({
    serviceWorkers: 'block',
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
  });
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await p.route('https://studio.invalid/**', (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      method = req.method();
    const respond = (json) =>
      route.fulfill({ status: 200, json, headers: { 'Access-Control-Allow-Origin': '*' } });
    if (url.pathname === '/auth/v1/token')
      return respond({
        access_token: 'test',
        refresh_token: 'test',
        token_type: 'bearer',
        expires_in: 3600,
        user,
      });
    if (url.pathname !== '/rest/v1/studio_state') throw new Error(url.pathname);
    if (method === 'GET') return respond(row ? [row] : []);
    const data = req.postDataJSON();
    if (method === 'POST') row = { ...data, revision: 1 };
    else if (method === 'PATCH') {
      if (conflict) {
        conflict = false;
        row.revision++;
        row.payload.completed_lessons['3:7'] = { completedAt: new Date().toISOString() };
        return respond([]);
      }
      assert.equal(url.searchParams.get('revision'), 'eq.' + row.revision);
      row = { ...row, ...data };
    }
    return respond([{ revision: row.revision }]);
  });
  await p.goto(base + 'lesson.html?book=1&lesson=' + lesson);
  await p.click('#star');
  await p.click('#complete');
  await p.click(syncButton);
  for (const [name, val] of Object.entries({
    url: 'https://studio.invalid',
    key: 'test-only',
    email: user.email,
    password: 'example-only',
  }))
    await p.fill('[name="' + name + '"]', val);
  await p.click('#cloud-fields .primary');
  await p.waitForFunction(() => document.querySelector('#sync-note').innerText.includes('已同步'));
  return p;
}
async function pull(p) {
  await p.click('#sync-now');
  await p.waitForFunction(() => document.querySelector('#sync-note').innerText.includes('已同步'));
  return p.evaluate(() => JSON.parse(localStorage.getItem('nce.studio.v1')));
}
try {
  const a = await device(49);
  assert.equal(row.payload.saved_sentences.length, 1);
  conflict = true;
  const b = await device(51);
  assert.equal(row.payload.saved_sentences.length, 2);
  assert.equal((await pull(a)).last_session.lessonId, 51);
  assert.equal(Object.keys(row.payload.completed_lessons).length, 3);
  await b.click('#close-sync');
  await b.click('#star');
  await b.click('#theme');
  await b.click(syncButton);
  await pull(b);
  const result = await pull(a);
  assert.equal(result.saved_sentences.length, 1);
  assert.equal(result.preferences.theme, 'dark');
  assert.deepEqual(errors, []);
  log(
    mobile ? '390' : '1440',
    'PASS simulated Supabase sign-in, two clients, concurrent update retry, merge, removal and theme sync'
  );
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}
