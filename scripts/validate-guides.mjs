import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { LRCParser } from '../src/js/core/lrc-parser.js';

const root = process.cwd();
const guidesPath = path.join(root, 'public/guides/nce1.json');
const guides = JSON.parse(fs.readFileSync(guidesPath, 'utf8'));
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'public/static/data.json'), 'utf8'))['1'];
const wordsData = JSON.parse(fs.readFileSync(path.join(root, 'public/words/nce1.json'), 'utf8'));
const wordsByNum = new Map();
for (const l of wordsData.lessons) wordsByNum.set(parseInt(l.lessonNumber, 10), l.words);

let totalPoints = 0;
let totalWords = 0;
let totalKeySentences = 0;

for (const entry of catalog) {
  const lessonId = parseInt(entry.filename, 10);
  const m = entry.filename.match(/^(\d+)&(\d+)/);
  const pairId = m ? parseInt(m[2], 10) : lessonId + 1;
  const key = `1:${lessonId}`;
  const g = guides[key];
  assert(g, `Missing guide for ${key}`);
  assert(typeof g.goal === 'string' && g.goal.trim().length >= 6, `Bad goal for ${key}`);
  assert(Array.isArray(g.points) && g.points.length >= 2 && g.points.length <= 4, `Bad points for ${key}`);
  for (const p of g.points) {
    assert(p.title?.trim() && p.explain?.trim() && p.example?.trim(), `Incomplete point in ${key}`);
  }
  assert(typeof g.pitfall === 'string' && g.pitfall.trim().length >= 6, `Bad pitfall for ${key}`);
  assert(typeof g.speakingPrompt === 'string' && g.speakingPrompt.trim().length >= 6, `Bad speakingPrompt for ${key}`);

  const raw = fs.readFileSync(path.join(root, 'public/NCE1', entry.filename + '.lrc'), 'utf8');
  const bodyCount = LRCParser.parse(raw).items.slice(4).length;
  assert(
    Array.isArray(g.keySentenceIndexes) && g.keySentenceIndexes.length >= 2 && g.keySentenceIndexes.length <= 4,
    `Bad keySentenceIndexes count for ${key}`
  );
  for (const idx of g.keySentenceIndexes) {
    assert(Number.isInteger(idx) && idx >= 0 && idx < bodyCount, `Out-of-bounds idx ${idx} (max ${bodyCount - 1}) in ${key}`);
  }

  const validWords = new Set(
    [...(wordsByNum.get(lessonId) || []), ...(wordsByNum.get(pairId) || [])].map((w) => w.word)
  );
  assert(Array.isArray(g.keyWords) && g.keyWords.length >= 1 && g.keyWords.length <= 7, `Bad keyWords for ${key}`);
  for (const w of g.keyWords) {
    assert(validWords.has(w), `Unknown keyWord "${w}" in ${key}`);
  }

  totalPoints += g.points.length;
  totalWords += g.keyWords.length;
  totalKeySentences += g.keySentenceIndexes.length;
}

console.log(
  `PASS validate-guides: ${catalog.length}/72 units valid (${totalPoints} points, ${totalWords} keyWords, ${totalKeySentences} core sentences)`
);
