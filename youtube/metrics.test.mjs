// Run: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import './metrics.js';
const { parseViews, parseAgeHours, parseMeta, viewsPerHour, rank, filterVideos, sortVideos, channelVideos, toCsv } = globalThis.ExtensaMetrics;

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
  assert.deepEqual(rank([v('a', 100), v('b', 1000), v('c', 200)]).map((r) => [r.id, r.ratio]), [['a', 0.5], ['b', 5], ['c', 1]]);
  assert.equal(rank([v('a', 100)])[0].ratio, null);
});

const row = (id, title, views, ageHours, ratio) => ({ id, title, channel: 'Space Lab', views, ageHours, perDay: views, ratio, basis: 'page' });
const rows = [row('a', 'Mars colony', 500, 24, 1), row('b', 'Black holes', 9000, 720, 6), row('c', 'Mars rover', 3000, 48, null)];
const ids = (list) => list.map((r) => r.id).join('');

test('filters videos', () => {
  assert.equal(ids(filterVideos(rows, {})), 'abc');
  assert.equal(ids(filterVideos(rows, { words: 'MARS' })), 'ac');
  assert.equal(ids(filterVideos(rows, { words: 'lab rover' })), 'c');
  assert.equal(ids(filterVideos(rows, { minViews: 3000 })), 'bc');
  assert.equal(ids(filterVideos(rows, { maxAge: 48 })), 'ac');
  assert.equal(ids(filterVideos(rows, { minRatio: 1 })), 'ab');
});

test('sorts videos', () => {
  assert.equal(ids(sortVideos(rows, 'views')), 'bca');
  assert.equal(ids(sortVideos(rows, 'newest')), 'acb');
  assert.equal(ids(sortVideos(rows, 'ratio')), 'bac');
});

test('reads uploads from a channel page', () => {
  const card = { lockupViewModel: { contentId: 'x1', metadata: { lockupMetadataViewModel: { metadata: { contentMetadataViewModel: {
    metadataRows: [{ metadataParts: [{ text: { content: '75M' } }, { text: { content: '10d ago' } }] }] } } } } } };
  const html = `<script>var ytInitialData = ${JSON.stringify({ contents: [card, { other: null }] })};</script>`;
  assert.deepEqual(channelVideos(html), [{ id: 'x1', views: 75000000, ageHours: 240 }]);
  assert.deepEqual(channelVideos('<html>changed</html>'), []);
});

test('CSV escapes quotes and disarms formulas', () => {
  const line = toCsv([row('a', '=HYPERLINK("evil")', 500, 24, 1.234)]).split('\r\n')[1];
  assert.equal(line, `"'=HYPERLINK(""evil"")","Space Lab","https://www.youtube.com/watch?v=a","500","500","1","1.23","page",""`);
});
