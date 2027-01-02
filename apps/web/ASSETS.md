# apps/web assets

Current live assets (already in `public/` and used by the site):

- `/takenotes-symbol-violet.svg` — header, article byline
- `/takenotes-app-icon-light.svg` + `/takenotes-app-icon-dark.svg` — theme-aware tile favicons (light/dark via `media`)
- `/takenotes-lockup-dark.svg` + `/takenotes-lockup-light.svg` — horizontal lockups (desktop welcome + About; future dark footer/press use)
- `/takenotes-monochrome-dark.svg` + `/takenotes-monochrome-light.svg` — monochrome lockups (press/social reserve)
- `/takenotes-symbol-ink.svg` + `/takenotes-symbol-paper.svg` — bare marks (theme-specific in-app use)
- `/takenotes-wordmark-ink.svg` — wordmark only (press use)

App screenshots (`src/assets/`, shown by `src/components/AppPreview.tsx`):

- `<view>-<theme>.webp`: the app window at 1280×800, saved at 2240×1400.
- `<view>-<theme>-small.webp`: for phones. The app window at 800×1000 with zoom at 150%, saved at 1200×1500.
- Views: `write`, `today`, `calendar` (week when wide, day when small). Themes: `light`, `dark`.
- Always take them from the real app with made-up notes, never a real workspace. Retake all twelve together when the app's look changes.

Dummy / replaceable slots (no image files committed yet):

1. `file-art` / `terminal-art` — CSS illustrations in `src/App.tsx`
   - Replace with real screenshots when the desktop UI is ready
2. Open Graph image — missing
   - Add `public/og-cover.png` (1200×630) and reference it from `index.html`
3. Favicon raster variants — only SVG today
   - Optionally add `public/favicon-32.png` and `public/apple-touch-icon.png`

Guidance:

- Prefer real product screenshots over stock imagery.
- Keep the warm paper palette (`#faf6ee`, `#191817`, `#6d5df0`, `#ffdf8e`).
- Compress raster assets before committing.
