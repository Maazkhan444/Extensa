# Extensa

Chrome extension for YouTube creators: research, analytics, competitor intelligence, content discovery.
Local folder: `Yt-chrome-extension`. Repo: https://github.com/Maazkhan444/Extensa.git, branch `main`.

## Rule: keep this file updated

Before ending any session that changed the project, update this file:
- Correct anything below that is no longer true.
- Rewrite "Current state" to match reality, including what is unfinished or untested.
- Add one line to the top of "Session log": date, what changed, and any decision with its reason.

Keep it short. Do not repeat what the code or git history already shows.

## Design rules

Read `docs/brand.md` before any UI work. Every module must follow it.
- Load `design/tokens.css`, then `design/components.css`, inside an `.ext-root` element. Reuse `ext-*` classes before adding new ones.
- Raw colors only in `tokens.css`. Components use the theme roles (`--ext-bg`, `--ext-text`, `--ext-accent`...), not the palette.
- Dark mode: `data-theme="dark"` on the root element, or on the shadow host for YouTube overlays.
- Text on Primary Blue is navy, never white (white is only 2.2:1 contrast).
- Sizes in px, not rem: YouTube sets a 10px root font size.
- Logos: `assets/logo/` (`logo-light.svg` on light UI, `logo-dark.svg` on dark UI). Extension icons: `assets/icons/`.
- Tagline: "Explore Beyond the Views."

Check: `node --test` (contrast, no raw colors, metric parsing). Visual check: open `design/preview.html`.

## Extension

Plain JS, no build step. Load it: `chrome://extensions`, Developer mode, Load unpacked, pick this folder. After a code change, reload the extension and the YouTube tab.
- `popup/`: status of the current tab, on/off switch, theme.
- `youtube/page.js` runs in YouTube's own JS world and reads the player's data and the sidebar's channel ids. `overlay.js` runs isolated, asks it through DOM events, and draws the panel in a shadow DOM.
- `youtube/metrics.js`: pure parsing and math, unit tested.
- No API key and no server. All data comes from the open YouTube page, so YouTube layout or text changes can break the video list (selectors in `videosOnPage`, formats in `metrics.js`). YouTube shows both "16M views / 1 day ago" and "16M / 1d ago".
- Titles and tags are untrusted: use `textContent`, never `innerHTML`.
- Stored in `chrome.storage.local`: `enabled`, `theme` (auto/light/dark), `open`, `saved` (videos), `baselines` (channel medians and subscribers, 24h cache).
- Outlier score = views / median views of the channel's ~30 latest uploads. That page also gives subscribers. Channel pages load automatically while the panel is open: 2 at a time, max 40 per page load, cached 24h.
- One score only. An earlier "vs page" score was removed because it was not what creators mean by outlier.
- `refresh()` polls every 1.5s while the panel is open. Each box redraws only when its data changes; the filter form is never redrawn, so typing keeps focus.

## Current state

Working: popup, and a YouTube overlay with:
- Current video or Short: views, views per hour, like rate, outlier score, subscribers, tags (copy), thumbnail link, save.
- Videos on the page: outlier score, views, views per hour, subscribers, length, age. CSV export.
- Filters, named and defined like vidIQ and 1of10: outlier score, views, subscribers, views per hour, length (all min to max, accept "10K" or "1.5M"), published, words. Presets: Breakouts, Small channel hits, New hits. Option to fade non-matches on YouTube.
- Saved list, kept in this browser only, with CSV export.
Tested on live YouTube, signed out, in English: watch, search, channel, Shorts, in-app navigation. Not tested: signed in, home feed, live streams.
Limits: English YouTube only; the video list skips Shorts; the panel covers part of the right column while open; old videos get high outlier scores because the baseline uses recent uploads. Filters only cover videos YouTube has loaded, and reset on a full page load.
No font file is bundled: UI falls back to Segoe UI/system unless Inter is installed.
Not started: dashboard, analytics pages, thumbnail gallery, download manager, settings page, onboarding.

## Competitors (Chrome Web Store, 2026-12-27)

Top 3 by users: vidIQ 4M, TubeBuddy 1M, Viewstats 100K. (1of10: 30K, closest to our outlier score.)
Shared: stats on the page, competitor research. Their listings do not mention filtering the page's videos. Views-over-time and title/thumbnail history (Viewstats, 1of10) need a server that records data, so Extensa cannot offer them without a backend.

## Session log

- 2026-12-27: Rebuilt filters after user feedback. Researched vidIQ and 1of10: standard set is outlier score, views, subscribers, views per hour, length, publish date, as ranges. Unknown values fail an active filter.
- 2026-12-27: Added filters, vs-channel score, saved list, CSV export. Chosen because they need no account, key or server.
- 2026-12-27: Built popup and YouTube overlay. Reads the page instead of the YouTube Data API, so users need no API key.
- 2026-12-27: Added brand spec, design tokens, components, logo set. Slate text and Deep Blue text are slightly darkened in light mode, because the exact brand values fall under readable contrast on pale blue.
- 2026-12-27: Connected the folder to the GitHub repo and created this file.
