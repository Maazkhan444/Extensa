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

Check: `node --test` (contrast in both themes, no raw colors in components). Visual check: open `design/preview.html`.

## Current state

Brand foundation done: logos, icons, tokens, base components, preview page.
No extension code yet (no manifest, popup or YouTube overlay); features are still to be given by the user.
No font file is bundled: UI falls back to Segoe UI/system unless Inter is installed.

## Session log

- 2026-12-27: Added brand spec, design tokens, components, logo set. Slate text and Deep Blue text are slightly darkened in light mode, because the exact brand values fall under readable contrast on pale blue.
- 2026-12-27: Connected the folder to the GitHub repo and created this file.
