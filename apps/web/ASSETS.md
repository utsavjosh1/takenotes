# apps/web assets

Current live assets (already in `public/` and used by the site):

- `/takenotes-symbol-paper.svg` — header
- `/takenotes-app-icon-light.svg` + `/takenotes-app-icon-dark.svg` — theme-aware tile favicons (light/dark via `media`)
- `/takenotes-lockup-dark.svg` + `/takenotes-lockup-light.svg` — horizontal lockups (desktop welcome + About; future dark footer/press use)
- `/takenotes-monochrome-dark.svg` + `/takenotes-monochrome-light.svg` — monochrome lockups (press/social reserve)
- `/takenotes-symbol-ink.svg` + `/takenotes-symbol-paper.svg` — bare marks (theme-specific in-app use)
- `/takenotes-wordmark-ink.svg` — wordmark only (press use)

App screenshots (`src/assets/`, shown by `src/components/AppPreview.tsx`):

- `<view>-<theme>.webp`: the app window at 1280×800, saved at 2240×1400.
- `<view>-<theme>-small.webp`: for phones. The app window at 800×1000 with zoom at 150%, saved at 1200×1500.
- Views: `write`, `today`, `calendar` (week when wide, day when small). Themes: `light`, `dark`.
- `search-<theme>.webp`: cut from the same window at 2x, the results for "tomato".
- The text in `sampleFile` (`src/site-content.ts`) is the file behind the Write picture. Change both together.
- Always take them from the real app with made-up notes, never a real workspace. Retake all of them together when the app's look changes.

Typeface: `src/assets/bricolage-grotesque.woff2` is Bricolage Grotesque, used for titles only. It is free under the SIL Open Font License, kept beside it, and served from the site itself.

Missing:

- Link preview picture. Add `og-cover.png` (1200×630) and name it in `index.html` by its full address.
- Favicons are SVG only. Optionally add PNG versions.
