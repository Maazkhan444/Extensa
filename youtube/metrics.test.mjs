// Run: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import './metrics.js';
const { parseNumber, parseViews, parseLength, parseAgeHours, parseMeta, viewsPerHour, median, filterVideos, sortVideos, channelPage, toCsv } = globalThis.ExtensaMetrics;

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

test('median', () => { assert.equal(median([9, 1, 5]), 5); assert.equal(median([4, 2]), 3); });

test('parses typed numbers and lengths', () => {
  for (const [text, n] of [['10K', 10000], ['1.5m', 1500000], ['2,000', 2000], ['3x', 3], ['2.5', 2.5], ['533 million', 533000000], ['', null], ['abc', NaN], ['-5', NaN]]) {
    assert.equal(parseNumber(text), n, text);
  }
  for (const [text, n] of [['0:45', 45], ['12:34', 754], ['1:02:03', 3723], ['LIVE', null], ['4K', null], ['48 videos', null]]) assert.equal(parseLength(text), n, text);
});

const row = (id, title, views, ageHours, ratio, subs, seconds) => ({ id, title, channel: 'Space Lab', views, ageHours, perHour: views / ageHours, ratio, subs, seconds });
const rows = [row('a', 'Mars colony', 500, 24, 1, 2000, 60), row('b', 'Black holes', 9000, 720, 6, 90000, 1200), row('c', 'Mars rover', 3000, 48, null, null, null)];
const ids = (list) => list.map((r) => r.id).join('');

test('filters videos', () => {
  const by = (ranges) => ids(filterVideos(rows, { ranges }));
  assert.equal(ids(filterVideos(rows, {})), 'abc');
  assert.equal(ids(filterVideos(rows, { words: 'MARS' })), 'ac');
  assert.equal(ids(filterVideos(rows, { words: 'lab rover' })), 'c');
  assert.equal(ids(filterVideos(rows, { maxAge: 48 })), 'ac');
  assert.equal(by({ views: [3000, null] }), 'bc');
  assert.equal(by({ views: [null, 3000] }), 'ac');
  assert.equal(by({ views: [600, 5000] }), 'c');
  assert.equal(by({ subs: [null, 10000] }), 'a'); // c has unknown subscribers, so it cannot count as small
  assert.equal(by({ ratio: [2, null], seconds: [600, null] }), 'b');
  assert.equal(by({ ratio: [null, null] }), 'abc');
});

test('sorts videos, unknown values last', () => {
  assert.equal(ids(sortVideos(rows, 'views')), 'bca');
  assert.equal(ids(sortVideos(rows, 'newest')), 'acb');
  assert.equal(ids(sortVideos(rows, 'ratio')), 'bac');
  assert.equal(ids(sortVideos(rows, 'subs')), 'abc');
});

test('reads subscribers and uploads from a channel page', () => {
  const metadata = (...parts) => ({ contentMetadataViewModel: { metadataRows: [{ metadataParts: parts }] } });
  const card = { lockupViewModel: { contentId: 'x1', metadata: { lockupMetadataViewModel: { metadata: metadata({ text: { content: '75M' } }, { text: { content: '10d ago' } }) } } } };
  const header = { pageHeaderViewModel: { metadata: metadata({ text: { content: '@name' } }, { text: { content: '1.2M340' }, accessibilityLabel: '1.2 million subscribers, 340 videos' }) } };
  const html = `<script>var ytInitialData = ${JSON.stringify({ header, contents: [card, { other: null }] })};</script>`;
  assert.deepEqual(channelPage(html), { subs: 1200000, videos: [{ id: 'x1', views: 75000000, ageHours: 240 }] });
  assert.deepEqual(channelPage('<html>changed</html>'), { subs: null, videos: [] });
});

test('CSV escapes quotes and disarms formulas', () => {
  const line = toCsv([row('a', '=HYPERLINK("evil")', 480, 24, 1.2, 2000, 60)]).split('\r\n')[1];
  assert.equal(line, `"'=HYPERLINK(""evil"")","Space Lab","https://www.youtube.com/watch?v=a","1.2","480","20","2000","60","1",""`);
});
