// Pure calculations, shared with the tests through globalThis.
globalThis.ExtensaMetrics = (() => {
  const SCALE = { k: 1e3, m: 1e6, b: 1e9, l: 1e5, lakh: 1e5, cr: 1e7, crore: 1e7 };
  // YouTube writes both "2 days ago" and "2d ago", depending on the page. "m" is minutes, "mo" is months.
  const AGE_UNITS = [
    [/^s(ec|econd)?s?$/, 1 / 3600], [/^m(in|inute)?s?$/, 1 / 60], [/^h(r|our)?s?$/, 1], [/^d(ay)?s?$/, 24],
    [/^w(k|eek)?s?$/, 168], [/^mo(nth)?s?$/, 730], [/^y(r|ear)?s?$/, 8760],
  ];

  // shortcut: English YouTube only, add other languages when users need them
  function parseViews(text) {
    const m = text.trim().match(/^(\d[\d.,]*)\s*(k|m|b|lakh|l|crore|cr)?(\s+views?)?$/i);
    return m ? Math.round(parseFloat(m[1].replaceAll(',', '')) * (SCALE[m[2]?.toLowerCase()] ?? 1)) : null;
  }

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

  // Adds views per day and how it compares with the page's median video, fastest first.
  function rank(videos) {
    const rows = videos.map((v) => ({ ...v, perDay: viewsPerHour(v.views, v.ageHours) * 24 }));
    const typical = rows.length >= 3 ? median(rows.map((r) => r.perDay)) : 0;
    return rows.map((r) => ({ ...r, ratio: typical ? r.perDay / typical : null })).sort((a, b) => b.perDay - a.perDay);
  }

  return { parseViews, parseAgeHours, parseMeta, viewsPerHour, rank };
})();
