(async () => {
  const { parseNumber, parseLength, parseMeta, viewsPerHour, median, filterVideos, sortVideos, channelPage, toCsv } = globalThis.ExtensaMetrics;
  const settings = await chrome.storage.local.get({ enabled: true, theme: 'auto', open: false, saved: [], baselines: {} });
  // Videos saved by version 0.1 held views per day and sometimes a page-relative score.
  settings.saved = settings.saved.map(({ perDay, basis, ...s }) => (perDay == null ? s : { ...s, perHour: perDay / 24, ratio: basis === 'channel' ? s.ratio : null }));
  const url = (path) => chrome.runtime.getURL(path);
  const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  const full = new Intl.NumberFormat('en');

  // textContent only, never innerHTML: titles and tags are written by strangers.
  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter((c) => c != null));
    return node;
  }

  // --- Reading YouTube ---

  let page = { video: null, channels: {} };
  document.addEventListener('extensa:page', (e) => { page = JSON.parse(e.detail); });

  function currentVideo() {
    const id = location.pathname === '/watch' ? new URLSearchParams(location.search).get('v')
      : location.pathname.match(/^\/shorts\/([\w-]+)/)?.[1];
    if (!id) return null;
    document.dispatchEvent(new CustomEvent('extensa:request')); // answered synchronously by page.js
    return page.video?.id === id ? page.video : { id, loading: true }; // the player lags behind the URL
  }

  const channelPath = (href) => href?.match(/\/(@[^/?#]+|channel\/[\w-]+)/)?.[1];

  const cards = new Map(); // video id -> its card on the YouTube page
  function videosOnPage() {
    const found = [];
    cards.clear();
    for (const card of document.querySelectorAll('ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer, ytd-compact-video-renderer, yt-lockup-view-model')) {
      if (!card.checkVisibility()) continue; // YouTube keeps earlier pages hidden in the DOM
      const id = card.querySelector('a[href*="/watch?v="]')?.href.match(/[?&]v=([\w-]+)/)?.[1];
      if (!id || cards.has(id)) continue;
      const title = card.querySelector('#video-title, h3')?.textContent.trim();
      const pieces = [...card.querySelectorAll(':is(#metadata-line, yt-content-metadata-view-model) span')]
        .filter((s) => !s.querySelector('span')).map((s) => s.textContent);
      const meta = parseMeta(pieces);
      if (!title || !meta) continue;
      const link = [...card.querySelectorAll('a[href^="/@"], a[href^="/channel/"]')].find((a) => a.textContent.trim());
      const onChannel = channelPath(location.pathname);
      cards.set(id, card);
      found.push({
        id, title, ...meta,
        seconds: [...card.querySelectorAll('badge-shape')].map((b) => parseLength(b.textContent)).find(Boolean) ?? null,
        channel: link?.textContent.trim() ?? (onChannel ? decodeURIComponent(onChannel) : pieces.length > 2 ? pieces[0].trim() : ''),
        path: channelPath(link?.getAttribute('href')) ?? onChannel ?? (page.channels[id] && `channel/${page.channels[id]}`),
      });
    }
    return found;
  }

  // --- Channel data ---
  // Usual views = the median of a channel's latest uploads (about 30). Read, with subscribers, from its public Videos page.

  const DAY = 864e5;
  const queue = [];
  const asked = new Set();
  let running = 0;
  const NOTHING = { usual: null, subs: null };

  // Returns { usual, subs } once known (null when YouTube does not say), or undefined while loading.
  function channelData(path) {
    if (!path) return NOTHING;
    const known = settings.baselines[path];
    if (known && 'subs' in known && Date.now() - known.at < DAY) return known;
    // shortcut: 40 channels per page load to go easy on YouTube, raise it if long lists need more
    if (!asked.has(path) && asked.size >= 40) return NOTHING;
    if (!asked.has(path)) { asked.add(path); queue.push(path); pump(); }
    return undefined;
  }

  async function pump() {
    if (running >= 2 || !queue.length) return;
    running++;
    const path = queue.shift();
    let usual = null;
    let subs = null;
    try {
      const response = await fetch(`/${path}/videos`);
      const channel = channelPage(response.ok ? await response.text() : '');
      subs = channel.subs;
      if (channel.videos.length >= 3) usual = median(channel.videos.map((v) => v.views));
    } catch { /* offline or blocked: shown as no score */ }
    const now = Date.now();
    settings.baselines = Object.fromEntries(Object.entries({ ...settings.baselines, [path]: { usual, subs, at: now } }).filter(([, b]) => now - b.at < DAY));
    // A failure is kept for this page only, so the next visit tries again.
    chrome.storage.local.set({ baselines: Object.fromEntries(Object.entries(settings.baselines).filter(([, b]) => b.usual)) });
    running--;
    refresh();
    pump();
  }

  // Outlier score, rounded as shown so that a displayed "3.0x" always passes "3 or more".
  const outlier = (views, usual) => (usual ? Math.round((views / usual) * 10) / 10 : null);

  function withStats(v) {
    const data = channelData(v.path);
    return { ...v, perHour: viewsPerHour(v.views, v.ageHours), ratio: outlier(v.views, data?.usual), subs: data?.subs ?? null, loading: !data };
  }

  // --- Drawing ---

  let showSaved = false;

  const logo = el('img', { alt: 'Extensa' });
  const body = el('div', { className: 'body' });
  const close = el('button', { className: 'ext-btn', textContent: 'Close', onclick: () => setOpen(false) });
  const savedTab = el('button', { className: 'ext-btn', onclick: () => { showSaved = !showSaved; refresh(); body.scrollTop = 0; } });
  const panel = el('div', { className: 'ext-panel panel' }, el('header', {}, logo, el('div', { className: 'actions' }, savedTab, close)), body);
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', 'Extensa research panel');
  const launcher = el('button', { className: 'launcher', title: 'Open Extensa', onclick: () => setOpen(true) },
    el('img', { src: url('assets/logo/icon.svg'), alt: 'Open Extensa' }));
  const root = el('div', { className: 'ext-root' }, launcher, panel);

  const host = el('extensa-overlay');
  const styles = ['design/tokens.css', 'design/components.css', 'youtube/overlay.css']
    .map((file) => el('link', { rel: 'stylesheet', href: url(file) }));
  host.attachShadow({ mode: 'open' }).append(...styles, root);
  root.hidden = true; // until styled
  Promise.all(styles.map((s) => new Promise((done) => { s.onload = done; }))).then(() => { root.hidden = false; });
  // Keys pressed in the panel must not trigger YouTube's player shortcuts.
  for (const type of ['keydown', 'keyup', 'keypress']) host.addEventListener(type, (e) => e.stopPropagation());

  const metric = (label, value, title = '') => el('div', { className: 'ext-metric', title },
    el('span', { className: 'ext-label ext-muted', textContent: label }),
    el('span', { className: 'ext-metric-value', textContent: value }));

  const OUTLIER_HELP = 'Views compared with the usual views of the same channel’s latest uploads. 5x means five times its normal. Old videos score higher because they had more time.';
  const score = (ratio) => (ratio == null ? '–' : ratio >= 100 ? '100x+' : `${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)}x`);

  function toggleSaved(row) {
    const { path, loading, ...video } = row;
    const saved = settings.saved.some((s) => s.id === row.id) ? settings.saved.filter((s) => s.id !== row.id)
      : [{ ...video, savedOn: new Date().toISOString().slice(0, 10) }, ...settings.saved];
    settings.saved = saved;
    chrome.storage.local.set({ saved });
    refresh();
  }

  function saveButton(row, className, labels) {
    const isSaved = settings.saved.some((s) => s.id === row.id);
    const button = el('button', { className, textContent: labels[+isSaved], title: isSaved ? 'Remove from saved' : 'Save video', onclick: () => toggleSaved(row) });
    button.setAttribute('aria-pressed', isSaved);
    button.setAttribute('aria-label', `${isSaved ? 'Remove from saved' : 'Save'}: ${row.title}`);
    return button;
  }

  function exportCsv(rows, name) {
    const link = el('a', { href: URL.createObjectURL(new Blob(['\ufeff', toCsv(rows)], { type: 'text/csv' })), download: `extensa-${name}-${new Date().toISOString().slice(0, 10)}.csv` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1e4);
  }

  // "2.1M subs · 12:34 · 3mo ago": shows the values the filters test, right under each title.
  function facts(v) {
    const h = v.ageHours;
    const age = h < 24 ? `${Math.max(1, Math.round(h))}h` : h < 730 ? `${Math.round(h / 24)}d` : h < 8760 ? `${Math.round(h / 730)}mo` : `${Math.floor(h / 8760)}y`;
    const s = v.seconds;
    const two = (n) => String(n).padStart(2, '0');
    const length = s && (s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`);
    return [v.subs && `${compact.format(v.subs)} subs`, length, `${age} ago`].filter(Boolean).join(' · ');
  }

  function table(rows) {
    const num = (text) => el('td', { className: 'ext-num', textContent: text });
    return el('table', { className: 'ext-table' },
      el('thead', {}, el('tr', {}, el('th', { textContent: 'Video' }), ...['Views', 'Views/hr', 'Outlier'].map((t) => el('th', { className: 'ext-num', textContent: t })))),
      el('tbody', {}, ...rows.map((v) => el('tr', {},
        el('td', {}, el('div', { className: 'video-cell' }, saveButton(v, 'star', ['☆', '★']),
          el('a', { href: `/watch?v=${v.id}`, target: '_blank', title: [v.title, v.channel].filter(Boolean).join('\n'), textContent: v.title })),
          el('div', { className: 'facts ext-muted', textContent: facts(v) })),
        num(compact.format(v.views)), num(compact.format(v.perHour)),
        el('td', { className: 'ext-num' }, v.ratio == null ? (v.loading ? '…' : '–') : el('span', { className: 'ext-badge', textContent: score(v.ratio) }))))));
  }

  function videoSection(v) {
    const heading = el('h2', { className: 'ext-heading', textContent: 'This video' });
    if (v.loading) return el('section', {}, heading, el('p', { className: 'ext-muted', textContent: 'Reading video data…' }));
    const views = Number(v.views) || 0;
    const published = v.published && new Date(v.published);
    const ageHours = published && (Date.now() - published) / 36e5;
    const perHour = views && published && viewsPerHour(views, ageHours);
    const path = v.channelId && `channel/${v.channelId}`;
    const data = channelData(path);
    const ratio = outlier(views, data?.usual);
    const row = { id: v.id, title: v.title, channel: v.channel, views, ageHours, perHour, ratio, subs: data?.subs ?? null, seconds: +v.seconds || null };
    const tags = v.tags ?? [];
    const copy = el('button', { className: 'ext-btn', textContent: 'Copy tags', onclick: async () => {
      await navigator.clipboard.writeText(tags.join(', ')).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Copy failed'; });
      setTimeout(() => { copy.textContent = 'Copy tags'; }, 1500);
    } });
    return el('section', {}, heading,
      el('div', { className: 'metrics' },
        metric('Views', views ? compact.format(views) : '–', full.format(views)),
        metric('Views per hour', perHour ? compact.format(perHour) : '–', 'Lifetime average since publishing'),
        metric('Like rate', v.likes && views ? `${(v.likes / views * 100).toFixed(1)}%` : '–', v.likes ? `${full.format(v.likes)} likes, as a share of views` : 'Not available'),
        metric('Outlier score', data ? score(ratio) : '…', OUTLIER_HELP)),
      el('p', { className: 'ext-muted', textContent: [published && `Published ${published.toLocaleDateString('en', { dateStyle: 'medium' })}`, v.category, data?.subs && `${compact.format(data.subs)} subscribers`].filter(Boolean).join(' · ') }),
      el('div', { className: 'actions' }, perHour ? saveButton(row, 'ext-btn', ['Save video', 'Saved']) : null,
        v.thumbnail ? el('a', { className: 'ext-btn', href: v.thumbnail, target: '_blank', textContent: 'Open thumbnail' }) : null),
      el('div', { className: 'section-head' }, el('span', { className: 'ext-label', textContent: `Tags (${tags.length})` }), tags.length ? copy : null),
      tags.length ? el('div', { className: 'tags' }, ...tags.map((t) => el('span', { className: 'ext-badge', textContent: t })))
        : el('p', { className: 'ext-muted', textContent: 'The creator added no tags.' }));
  }

  // --- Filters ---
  // Built once and kept, so typing is never interrupted when the list redraws.

  const words = el('input', { className: 'ext-input', type: 'search', placeholder: 'Words in title or channel', oninput: () => refresh() });
  words.setAttribute('aria-label', 'Words in title or channel');

  const choice = (label, options) => {
    const select = el('select', { className: 'ext-input', onchange: () => refresh() }, ...options.map(([value, textContent]) => el('option', { value, textContent })));
    select.setAttribute('aria-label', label);
    return select;
  };
  const published = choice('Published', [['', 'All time'], [24, 'Last 24 hours'], [168, 'This week'], [730, 'This month'], [2190, 'Last 3 months'], [4380, 'Last 6 months'], [8760, 'Last year']]);
  const order = choice('Sort by', [['ratio', 'Outlier score'], ['perHour', 'Views per hour'], ['views', 'Most views'], ['subs', 'Smallest channel'], ['newest', 'Newest']]);

  // key, name, what it means, example values, how one typed unit converts
  const RANGES = [
    ['ratio', 'Outlier score', OUTLIER_HELP, ['2', '100'], 1],
    ['views', 'Views', 'Total views of the video.', ['10K', '1M'], 1],
    ['subs', 'Subscribers', 'Size of the video’s channel.', ['0', '100K'], 1],
    ['perHour', 'Views per hour', 'Average since publishing, estimated from the age YouTube shows.', ['50', '1K'], 1],
    ['seconds', 'Length (minutes)', 'Length of the video in minutes.', ['8', '20'], 60],
  ].map(([key, name, help, examples, unit]) => ({ key, name, help, unit, inputs: ['Min', 'Max'].map((end, i) => {
    const input = el('input', { className: 'ext-input', placeholder: `${end}, e.g. ${examples[i]}`, oninput: () => refresh() });
    input.setAttribute('aria-label', `${name}, ${end === 'Min' ? 'minimum' : 'maximum'}`);
    return input;
  }) }));

  function setFilters({ age = '', ...ranges } = {}) {
    published.value = age;
    for (const { key, inputs } of RANGES) inputs.forEach((input, i) => { input.value = ranges[key]?.[i] ?? ''; });
    refresh();
  }

  function readFilters() {
    let active = +Boolean(published.value);
    const ranges = {};
    for (const { key, unit, inputs } of RANGES) {
      ranges[key] = inputs.map((input) => {
        const n = parseNumber(input.value);
        input.setAttribute('aria-invalid', Number.isNaN(n));
        return n == null || Number.isNaN(n) ? null : n * unit;
      });
      active += +ranges[key].some((n) => n != null);
    }
    return { words: words.value, maxAge: +published.value, ranges, active };
  }

  const PRESETS = [
    ['Breakouts', 'Published in the last year, outlier score 3x or more', { age: '8760', ratio: ['3'] }],
    ['Small channel hits', 'Up to 100K subscribers, outlier score 2x or more', { subs: ['', '100K'], ratio: ['2'] }],
    ['New hits', 'Published this month, outlier score 1.5x or more', { age: '730', ratio: ['1.5'] }],
  ];
  const fade = el('input', { type: 'checkbox', onchange: () => refresh() });
  const clear = el('button', { className: 'ext-btn', type: 'button', textContent: 'Clear', onclick: () => { words.value = ''; setFilters(); } });
  const summary = el('summary', { className: 'ext-label' });
  const labelled = (name, control) => el('label', { className: 'ext-field' }, el('span', { className: 'ext-label', textContent: name }), control);
  const filters = el('div', { className: 'filters' },
    el('div', { className: 'actions' }, ...PRESETS.map(([textContent, title, values]) => el('button', { className: 'ext-btn', type: 'button', textContent, title, onclick: () => setFilters(values) }))),
    words,
    el('details', { className: 'more' }, summary,
      ...RANGES.map(({ name, help, inputs }) => el('div', { className: 'range', title: help }, el('span', { className: 'ext-label', textContent: name }), ...inputs)),
      el('div', { className: 'range' }, el('span', { className: 'ext-label', textContent: 'Published' }), published),
      el('label', { className: 'check' }, fade, 'Fade non-matching videos on YouTube')),
    el('div', { className: 'section-head' }, labelled('Sort by', order), clear));

  const videoBox = el('div', { className: 'video-box' });
  const listBox = el('div');
  const savedBox = el('div');
  body.append(videoBox, filters, listBox, savedBox);

  function pageSection(all, shown) {
    const heading = el('h2', { className: 'ext-heading', textContent: `Videos on this page (${shown.length === all.length ? all.length : `${shown.length} of ${all.length}`})` });
    const loading = all.filter((v) => v.loading).length;
    return el('section', {},
      el('div', { className: 'section-head' }, heading,
        shown.length ? el('button', { className: 'ext-btn', textContent: 'Export CSV', onclick: () => exportCsv(shown, 'videos') }) : null),
      el('p', { className: 'ext-muted', textContent: loading ? `Checking channels… ${loading} videos left.` : `Covers the ${all.length} videos loaded so far. Scroll YouTube to load more.` }),
      shown.length ? table(shown) : el('p', { textContent: loading ? 'No matches yet.' : 'No videos match. Loosen a filter or scroll YouTube to load more.' }));
  }

  const emptyPage = () => el('p', { className: 'ext-muted', textContent: 'No videos with a view count and date here. Try a search or a channel’s Videos tab. Extensa reads YouTube in English only for now.' });

  function savedSection() {
    const rows = settings.saved;
    return el('section', {}, el('h2', { className: 'ext-heading', textContent: `Saved videos (${rows.length})` }),
      el('p', { className: 'ext-muted', textContent: rows.length ? 'Numbers are from the day you saved each video. Stored only in this browser.' : 'Nothing saved yet. Click the star next to any video to keep it here.' }),
      rows.length ? el('div', { className: 'actions' }, el('button', { className: 'ext-btn', textContent: 'Export CSV', onclick: () => exportCsv(rows, 'saved') })) : null,
      rows.length ? table(rows) : null);
  }

  // --- State ---

  const drawn = new Map();
  function draw(box, state, build) {
    const key = JSON.stringify(state);
    if (drawn.get(box) === key) return;
    drawn.set(box, key);
    // Redrawing replaces the buttons, so give keyboard focus back to the matching one.
    const focusables = () => [...box.querySelectorAll('button, a')];
    const at = focusables().indexOf(host.shadowRoot.activeElement);
    box.replaceChildren(...[build()].filter(Boolean));
    if (at >= 0) focusables()[at]?.focus();
  }

  function unfade() {
    for (const card of document.querySelectorAll('[data-extensa-faded]')) {
      card.style.opacity = '';
      card.removeAttribute('data-extensa-faded');
    }
  }

  function refresh() {
    if (document.hidden) return;
    if (!settings.enabled || !settings.open) return unfade();
    const savedIds = settings.saved.map((s) => s.id);
    savedTab.textContent = showSaved ? 'Back to page' : `Saved (${savedIds.length})`;
    savedBox.hidden = !showSaved;
    videoBox.hidden = listBox.hidden = filters.hidden = showSaved;
    if (showSaved) { unfade(); return draw(savedBox, settings.saved, savedSection); }

    const video = currentVideo();
    videoBox.hidden = !video;
    const data = video?.channelId && channelData(`channel/${video.channelId}`);
    draw(videoBox, [video, data, savedIds.includes(video?.id)], () => video && videoSection(video));

    const all = videosOnPage().map(withStats);
    const wanted = readFilters();
    const shown = sortVideos(filterVideos(all, wanted), order.value);
    summary.textContent = wanted.active ? `All filters (${wanted.active} on)` : 'All filters';
    filters.hidden = !all.length;
    draw(listBox, [all.length, all.filter((v) => v.loading).length, shown, savedIds], () => (all.length ? pageSection(all, shown) : emptyPage()));

    unfade();
    if (fade.checked) {
      const keep = new Set(shown.map((v) => v.id));
      for (const [id, card] of cards) if (!keep.has(id)) { card.style.opacity = '0.2'; card.setAttribute('data-extensa-faded', ''); }
    }
  }

  function apply() {
    if (!settings.enabled) { unfade(); return host.remove(); }
    const theme = settings.theme === 'auto' ? (document.documentElement.hasAttribute('dark') ? 'dark' : 'light') : settings.theme;
    host.dataset.theme = theme;
    logo.src = url(`assets/logo/logo-${theme}.svg`);
    panel.hidden = !settings.open;
    launcher.hidden = settings.open;
    if (!host.isConnected) document.body.append(host);
    refresh();
  }

  function setOpen(open) {
    settings.open = open;
    chrome.storage.local.set({ open });
    apply();
    (open ? close : launcher).focus();
  }

  chrome.storage.onChanged.addListener((changes) => {
    // "open" is remembered for the next page load but does not pop panels open in other tabs.
    for (const key of ['enabled', 'theme', 'saved']) if (changes[key]) settings[key] = changes[key].newValue;
    apply();
  });
  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message === 'open') {
      settings.enabled = true;
      chrome.storage.local.set({ enabled: true });
      setOpen(true);
    }
    reply(true);
  });
  new MutationObserver(apply).observe(document.documentElement, { attributeFilter: ['dark'] });

  // Polling covers page changes, late player data and infinite scroll in one place. Idle while the panel is closed.
  setInterval(refresh, 1500);
  apply();
})();
