// Pure calculations, shared with the tests through globalThis.
globalThis.ExtensaMetrics = (() => {
  const SCALE = { k: 1e3, m: 1e6, b: 1e9, l: 1e5, lakh: 1e5, cr: 1e7, crore: 1e7, thousand: 1e3, million: 1e6, billion: 1e9 };
  // YouTube writes both "2 days ago" and "2d ago", depending on the page. "m" is minutes, "mo" is months.
  const AGE_UNITS = [
    [/^s(ec|econd)?s?$/, 1 / 3600], [/^m(in|inute)?s?$/, 1 / 60], [/^h(r|our)?s?$/, 1], [/^d(ay)?s?$/, 24],
    [/^w(k|eek)?s?$/, 168], [/^mo(nth)?s?$/, 730], [/^y(r|ear)?s?$/, 8760],
  ];

  // "10K", "1.5M", "2,000", "3x" -> number. Empty -> null. Anything else -> NaN.
  function parseNumber(text) {
    if (!text.trim()) return null;
    const m = text.trim().match(/^(\d[\d.,]*)\s*(k|m|b|lakh|l|crore|cr|thousand|million|billion)?\s*x?$/i);
    const n = m ? parseFloat(m[1].replaceAll(',', '')) * (SCALE[m[2]?.toLowerCase()] ?? 1) : NaN;
    return n >= 1000 ? Math.round(n) : n;
  }

  // shortcut: English YouTube only, add other languages when users need them
  const parseViews = (text) => parseNumber(text.trim().replace(/\s+views?$/i, '')) || null;

  // "12:34" or "1:02:03" -> seconds. Other badges ("LIVE", "4K") -> null.
  const parseLength = (text) => (/^(\d+:)?\d?\d:\d\d$/.test(text.trim()) ? text.trim().split(':').reduce((sum, part) => sum * 60 + +part, 0) : null);

  function parseAgeHours(text) {
    const m = text.trim().match(/^(?:streamed\s+)?(\d+)\s*([a-z]+)\s+ago$/i);
    const unit = m && AGE_UNITS.find(([name]) => name.test(m[2].toLowerCase()));
    return unit ? m[1] * unit[1] : null;
  }

  // Takes a card's text pieces, e.g. ["Channel", "16M", "1d ago"]. Views sit right before the age,
  // which keeps a channel called "7M" from being read as a view count.
  function parseMeta(pieces) {
    const parts = pieces.filter((p) => /[\p{L}\p{N}]/u.test(p));
    const at = parts.findLastIndex((p) => parseAgeHours(p) != null);
    const views = at > 0 ? parseViews(parts[at - 1]) : null;
    return views == null ? null : { views, ageHours: parseAgeHours(parts[at]) };
  }

  // Under one hour counts as one, so brand new videos do not get absurd rates.
  const viewsPerHour = (views, ageHours) => views / Math.max(ageHours, 1);

  function median(numbers) {
    const s = [...numbers].sort((a, b) => a - b);
    const mid = s.length >> 1;
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  // ranges: { views: [min, max], ... }, null meaning no limit. A video whose value is unknown fails an active range.
  function filterVideos(rows, { words = '', maxAge = 0, ranges = {} }) {
    const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter((r) => (!maxAge || r.ageHours <= maxAge)
      && wanted.every((w) => `${r.title} ${r.channel ?? ''}`.toLowerCase().includes(w))
      && Object.entries(ranges).every(([key, [min, max]]) => (min == null && max == null)
        || (r[key] != null && r[key] >= (min ?? -Infinity) && r[key] <= (max ?? Infinity))));
  }

  const ORDER = { ratio: (r) => -(r.ratio ?? -1), perHour: (r) => -r.perHour, views: (r) => -r.views, subs: (r) => r.subs ?? Infinity, newest: (r) => r.ageHours };
  const sortVideos = (rows, by) => [...rows].sort((a, b) => { const [x, y] = [ORDER[by](a), ORDER[by](b)]; return x === y ? 0 : x - y; });

  // Reads the subscriber count and latest uploads out of a channel's Videos page.
  function channelPage(html) {
    const json = html.match(/var ytInitialData = (\{.*?\});<\/script>/s)?.[1];
    const videos = [];
    let subs = null;
    const parts = (model) => (model?.contentMetadataViewModel?.metadataRows ?? []).flatMap((r) => r.metadataParts ?? []);
    (function walk(node) {
      if (!node || typeof node !== 'object') return;
      const card = node.lockupViewModel;
      if (card) {
        const meta = parseMeta(parts(card.metadata?.lockupMetadataViewModel?.metadata).map((p) => p.text?.content ?? ''));
        if (meta) videos.push({ id: card.contentId, ...meta });
      }
      for (const p of parts(node.pageHeaderViewModel?.metadata)) {
        // Either "1.2M subscribers" or, in one label, "1.2 million subscribers, 340 videos".
        const count = `${p.accessibilityLabel ?? ''}\n${p.text?.content ?? ''}`.match(/^(\d.*?)\s+subscribers?\b/im)?.[1];
        if (count) subs = parseNumber(count) || null;
      }
      Object.values(node).forEach(walk);
    })(json ? JSON.parse(json) : null);
    return { subs, videos };
  }

  const CSV_COLUMNS = ['title', 'channel', 'url', 'outlierScore', 'views', 'viewsPerHour', 'subscribers', 'lengthSeconds', 'ageDays', 'savedOn'];
  function toCsv(rows) {
    const cell = (value) => {
      let text = String(value ?? '');
      if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`; // a title must not run as a spreadsheet formula
      return `"${text.replaceAll('"', '""')}"`;
    };
    const line = (r) => [r.title, r.channel, `https://www.youtube.com/watch?v=${r.id}`, r.ratio, r.views, +r.perHour.toFixed(1),
      r.subs, r.seconds, +(r.ageHours / 24).toFixed(1), r.savedOn].map(cell).join(',');
    return [CSV_COLUMNS.join(','), ...rows.map(line)].join('\r\n');
  }

  return { parseNumber, parseViews, parseLength, parseAgeHours, parseMeta, viewsPerHour, median, filterVideos, sortVideos, channelPage, toCsv };
})();
