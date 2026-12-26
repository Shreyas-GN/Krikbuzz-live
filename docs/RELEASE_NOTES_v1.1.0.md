# Krikbuzz Live v1.1.0

Live site: https://krikbuzzlive.pages.dev

## New
- **Runs dial** on the Predict tab. Drag to guess an over's runs. The three range buttons stay, and the two stay in sync.
- **Over-result celebration.** A result card with confetti when you call an over right, a "so close" card for an adjacent range, and a plain card for a miss.
- **Community leaderboard.** Podium, initials avatars, live rank movement, and your own position pinned with the gap to the next fan. Boards for one match, all matches, and best streak. A "Top fans" widget on the home and match pages.
- **Umpire AI on phones** is now a resizable bottom sheet, not a full-screen takeover. Swipe the handle, tap the backdrop, or use the expand button.
- **Scroll lock.** The page behind the AI chat and the prediction sheet no longer scrolls, including on iOS.
- Mobile layout, auth page and motion fixes.
- Logo, favicon and app icons; new tagline.

## Developer
- `npm run deploy` (in `frontend/`) builds against the hosted API and publishes to Cloudflare Pages.
- README rebuilt: phone screenshots, requirements scorecard (M1-M7, G2, Bonus), architecture diagram, 60-second try-it, and an exact sitemap.
- Dead code and unused files removed. Server and web app typecheck clean, 110 server tests pass (6 skipped without an AI key).

## Known limits
See the README. One server instance only; no load test at 100,000 fans; no browser end-to-end tests.

**Full changelog:** https://github.com/Shreyas-GN/Krikbuzz-live/compare/v1.0.0...v1.1.0
