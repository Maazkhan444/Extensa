// Run: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import './metrics.js';
const { parseViews, parseAgeHours, parseMeta, viewsPerHour, rank } = globalThis.ExtensaMetrics;

test('parses view counts', () => {
  for (const [text, n] of [['1.2M views', 1200000], ['1,234 views', 1234], ['1 view', 1], ['987K views', 987000],
    ['3.4 lakh views', 340000], ['12L views', 1200000], ['2 crore views', 20000000], ['16M', 16000000], ['1.2K watching', null], ['No views', null], ['Premieres soon', null]]) {
    assert.equal(parseViews(text), n, text);
  }
});

test('parses ages', () => {
  assert.equal(parseAgeHours('Streamed 2 days ago'), 48);
  assert.equal(parseAgeHours('1 hour ago'), 1);
  for (const [text, h] of [['5m ago', 5 / 60], ['3h ago', 3], ['10d ago', 240], ['4w ago', 672], ['2mo ago', 1460], ['17y ago', 148920], ['LIVE', null]]) {
    assert.equal(parseAgeHours(text), h, text);
  }
});

test('reads views and age from a card', () => {
  assert.deepEqual(parseMeta(['7M', '16M', '•', '1d ago']), { views: 16000000, ageHours: 24 });
  assert.deepEqual(parseMeta(['1.2M views', '2 days ago']), { views: 1200000, ageHours: 48 });
  assert.equal(parseMeta(['Channel', '1.2K watching']), null);
  assert.deepEqual(parseMeta(['7M', '3h ago']), { views: 7000000, ageHours: 3 }); // channel pages show no channel name
});

test('new videos do not divide by zero', () => assert.equal(viewsPerHour(500, 0), 500));

test('ranks by views per day against the page median', () => {
  const v = (id, views) => ({ id, views, ageHours: 24 });
  assert.deepEqual(rank([v('a', 100), v('b', 1000), v('c', 200)]).map((r) => [r.id, r.ratio]), [['b', 5], ['c', 1], ['a', 0.5]]);
  assert.equal(rank([v('a', 100)])[0].ratio, null);
});
