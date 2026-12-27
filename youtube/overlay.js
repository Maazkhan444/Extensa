(async () => {
  const { parseMeta, viewsPerHour, rank } = globalThis.ExtensaMetrics;
  const settings = await chrome.storage.local.get({ enabled: true, theme: 'auto', open: false });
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

  let playerVideo = null;
  document.addEventListener('extensa:video', (e) => { playerVideo = JSON.parse(e.detail); });

  function currentVideo() {
    const id = location.pathname === '/watch' ? new URLSearchParams(location.search).get('v')
      : location.pathname.match(/^\/shorts\/([\w-]+)/)?.[1];
    if (!id) return null;
    document.dispatchEvent(new CustomEvent('extensa:request')); // answered synchronously by page.js
    return playerVideo?.id === id ? playerVideo : { id, loading: true }; // the player lags behind the URL
  }

  function videosOnPage() {
    const found = new Map();
    for (const card of document.querySelectorAll('ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer, ytd-compact-video-renderer, yt-lockup-view-model')) {
      if (!card.checkVisibility()) continue; // YouTube keeps earlier pages hidden in the DOM
      const id = card.querySelector('a[href*="/watch?v="]')?.href.match(/[?&]v=([\w-]+)/)?.[1];
      const title = card.querySelector('#video-title, h3')?.textContent.trim();
      const pieces = [...card.querySelectorAll(':is(#metadata-line, yt-content-metadata-view-model) span')]
        .filter((s) => !s.querySelector('span')).map((s) => s.textContent);
      const meta = parseMeta(pieces);
      if (id && title && meta) found.set(id, { id, title, ...meta });
    }
    return [...found.values()];
  }

  // --- Drawing ---

  const logo = el('img', { alt: 'Extensa' });
  const body = el('div', { className: 'body' });
  const close = el('button', { className: 'ext-btn', textContent: 'Close', onclick: () => setOpen(false) });
  const panel = el('div', { className: 'ext-panel panel' }, el('header', {}, logo, close), body);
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

  function videoSection(v) {
    const heading = el('h2', { className: 'ext-heading', textContent: 'This video' });
    if (v.loading) return el('section', {}, heading, el('p', { className: 'ext-muted', textContent: 'Reading video data…' }));
    const views = Number(v.views) || 0;
    const published = v.published && new Date(v.published);
    const perHour = views && published && viewsPerHour(views, (Date.now() - published) / 36e5);
    const tags = v.tags ?? [];
    const copy = el('button', { className: 'ext-btn', textContent: 'Copy tags', onclick: async () => {
      await navigator.clipboard.writeText(tags.join(', ')).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Copy failed'; });
      setTimeout(() => { copy.textContent = 'Copy tags'; }, 1500);
    } });
    return el('section', {}, heading,
      el('div', { className: 'metrics' },
        metric('Views', views ? compact.format(views) : '–', full.format(views)),
        metric('Views per hour', perHour ? compact.format(perHour) : '–', 'Lifetime average since publishing'),
        metric('Like rate', v.likes && views ? `${(v.likes / views * 100).toFixed(1)}%` : '–', v.likes ? `${full.format(v.likes)} likes, as a share of views` : 'Not available')),
      el('p', { className: 'ext-muted', textContent: [published && `Published ${published.toLocaleDateString('en', { dateStyle: 'medium' })}`, v.category].filter(Boolean).join(' · ') }),
      el('div', { className: 'section-head' }, el('span', { className: 'ext-label', textContent: `Tags (${tags.length})` }), tags.length ? copy : null),
      tags.length ? el('div', { className: 'tags' }, ...tags.map((t) => el('span', { className: 'ext-badge', textContent: t })))
        : el('p', { className: 'ext-muted', textContent: 'The creator added no tags.' }));
  }

  function pageSection(videos) {
    const heading = el('h2', { className: 'ext-heading', textContent: `Videos on this page (${videos.length})` });
    if (!videos.length) {
      return el('section', {}, heading, el('p', { className: 'ext-muted', textContent: 'No videos with a view count and date here. Try a search or a channel’s Videos tab. Extensa reads YouTube in English only for now.' }));
    }
    const num = (text) => el('td', { className: 'ext-num', textContent: text });
    const rows = rank(videos).map((v) => el('tr', {},
      el('td', {}, el('a', { href: `/watch?v=${v.id}`, target: '_blank', title: v.title, textContent: v.title })),
      num(compact.format(v.views)), num(compact.format(v.perDay)),
      el('td', { className: 'ext-num' }, v.ratio == null ? '–' : el('span', { className: 'ext-badge', textContent: `${v.ratio >= 10 ? Math.round(v.ratio) : v.ratio.toFixed(1)}x` }))));
    return el('section', {}, heading,
      el('p', { className: 'ext-muted', textContent: 'Fastest first. “vs page” compares views per day with the middle video on this page. Ages are rounded by YouTube, so rates are estimates.' }),
      el('table', { className: 'ext-table' },
        el('thead', {}, el('tr', {}, el('th', { textContent: 'Video' }), ...['Views', 'Per day', 'vs page'].map((t) => el('th', { className: 'ext-num', textContent: t })))),
        el('tbody', {}, ...rows)));
  }

  // --- State ---

  let drawn = '';
  function refresh() {
    if (!settings.enabled || !settings.open || document.hidden) return;
    const video = currentVideo();
    const videos = videosOnPage();
    const state = JSON.stringify([video, videos]);
    if (state === drawn) return;
    drawn = state;
    body.replaceChildren(...(video ? [videoSection(video)] : []), pageSection(videos));
  }

  function apply() {
    if (!settings.enabled) return host.remove();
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
    for (const key of ['enabled', 'theme']) if (changes[key]) settings[key] = changes[key].newValue;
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
