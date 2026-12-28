import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { LRCParser } from '../src/js/core/lrc-parser.js';
const base = process.argv[2] || 'http://127.0.0.1:8080/';
const data = await fetch(base + 'static/data.json').then((r) => r.json());
const lengths = JSON.parse(await readFile('src/js/data/durations.json'));
let total = 0,
  lines = 0;
for (const [b, lessons] of Object.entries(data)) {
  assert.equal(lessons.length, lengths[b].length);
  for (let i = 0; i < lessons.length; i += 8) {
    await Promise.all(
      lessons.slice(i, i + 8).map(async (l, k) => {
        const path = base + 'NCE' + b + '/' + encodeURI(l.filename);
        const [m, t] = await Promise.all([
          fetch(path + '.mp3', { method: 'HEAD' }),
          fetch(path + '.lrc'),
        ]);
        const { items } = LRCParser.parse(await t.text());
        const offset = [0, 4, 1, 3, 3][b];
        assert(
          m.ok && m.headers.get('content-type')?.includes('audio') && t.ok && items.length > offset,
          path
        );
        assert(
          items.every(
            (item, j) => item.en && item.start < (items[j + 1]?.start || lengths[b][i + k])
          ),
          path
        );
        total++;
        lines += items.length - offset;
      })
    );
  }
}
console.log(
  'PASS',
  total,
  'MP3 HEAD + LRC parses,',
  lines,
  'practice sentences, ordered timestamps'
);
