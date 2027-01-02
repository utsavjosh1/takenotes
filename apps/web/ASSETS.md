# apps/web assets

Current live assets (already in `public/` and used by the site):

- `/takenotes-symbol-violet.svg` — header
- `/takenotes-app-icon-light.svg` + `/takenotes-app-icon-dark.svg` — theme-aware tile favicons (light/dark via `media`)
- `/takenotes-lockup-dark.svg` + `/takenotes-lockup-light.svg` — horizontal lockups (desktop welcome + About; future dark footer/press use)
- `/takenotes-monochrome-dark.svg` + `/takenotes-monochrome-light.svg` — monochrome lockups (press/social reserve)
- `/takenotes-symbol-ink.svg` + `/takenotes-symbol-paper.svg` — bare marks (theme-specific in-app use)
- `/takenotes-wordmark-ink.svg` — wordmark only (press use)

App screenshots (`src/assets/`, shown by `src/components/AppPreview.tsx`):

- `<view>-<theme>.webp`: the app window at 1280×800, saved at 2240×1400. `-mid` is the same at 1200×750.
- `<view>-<theme>-small.webp`: for phones. The app window at 800×1000 with zoom at 150%, saved at 1200×1500. `-phone` is the same at 800×1000.
- Views: `write`, `today`, `calendar` (week when wide, day when small). Themes: `light`, `dark`.
- Close pictures, cut from those screenshots: `note-tasks`, `today-list`, `week`, `search` and `links` from the 1280×800 window at double size, `today-list-small` and `day` from the phone ones. Sizes and descriptions are in `src/pictures.ts`; a test checks the sizes.
- Always take them from the real app with made-up notes, never a real workspace. Retake all of them together when the app's look changes. `sampleFile` in `src/site-content.ts` is the text of the note in `write`.

Typeface: `src/assets/instrument-sans.woff2` is Instrument Sans, with the Latin letters only. It is free under the SIL Open Font License, kept beside it, and served from the site itself.

Copied to the site as they are (`static/`):

- `cover.png` (1200×630): the picture shown when a page is shared.
- `favicon-48.png`, `apple-touch-icon.png`: made from `/takenotes-app-icon-light.svg`, for browsers that don't take SVG icons.
