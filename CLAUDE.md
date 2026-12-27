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
- `youtube/page.js` runs in YouTube's own JS world and reads the player's data. `overlay.js` runs isolated, asks it through DOM events, and draws the panel in a shadow DOM.
- `youtube/metrics.js`: pure parsing and math, unit tested.
- No API key and no server. All data comes from the open YouTube page, so YouTube layout or text changes can break the video list (selectors in `videosOnPage`, formats in `metrics.js`). YouTube shows both "16M views / 1 day ago" and "16M / 1d ago".
- Titles and tags are untrusted: use `textContent`, never `innerHTML`.
- Settings in `chrome.storage.local`: `enabled`, `theme` (auto/light/dark), `open`.

## Current state

Working: popup, and a YouTube overlay with stats and tags for the current video or Short, plus all videos on the page ranked by views per day against the page median.
Tested on live YouTube, signed out, in English: watch, search, channel, Shorts, in-app navigation. Not tested: signed in, home feed, live streams.
Limits: English YouTube only; the video list skips Shorts; the panel covers part of the right column while open.
No font file is bundled: UI falls back to Segoe UI/system unless Inter is installed.
Not started: dashboard, analytics pages, thumbnail gallery, download manager, settings page, onboarding.

## Session log

- 2026-12-27: Built popup and YouTube overlay. Reads the page instead of the YouTube Data API, so users need no API key.
- 2026-12-27: Added brand spec, design tokens, components, logo set. Slate text and Deep Blue text are slightly darkened in light mode, because the exact brand values fall under readable contrast on pale blue.
- 2026-12-27: Connected the folder to the GitHub repo and created this file.
