# takenotes website

Public website and blog, built with React + Vite. The app is shown in real screenshots.

## Run and verify

From the repository root:

```bash
npm run dev:web
npm --workspace @takenotes/web run build
npm run typecheck
npx eslint apps/web/src tests/web
npx vitest run tests/web/site.test.ts
```

Development: `http://127.0.0.1:5174`. Production output: `dist/web/`.

## Downloads

The buttons link to `/download/windows`, `/download/mac` and so on, which `vercel.json` sends straight to the installer, so nobody has to find a file on GitHub. The installers are over 100 MB each, so the files themselves stay in GitHub Releases.

After a release is published, change the version in every address in `vercel.json`. The page reads its version and file names from there. Until then the site keeps offering the previous version, which still works. `npm run dev:web` doesn't follow these links; try them on a Vercel preview.

## Pages

Each page is its own HTML file, so its text is there before any script runs. `prerender.ts` is a Vite plugin that runs after the normal build: it draws every page in `src/navigation.ts` with `src/prerender.tsx`, writes the titles and sharing details, and adds `404.html`, `sitemap.xml`, `robots.txt` and the files in `static/`. `npm run dev:web` skips this and draws the pages in the browser.

- Addresses: `/`, `/blog`, `/blog/<name>`. `vercel.json` drops the `.html`.
- Old links such as `/#/blog/your-notes-are-files?section=2` are sent to the new address by `src/main.tsx`.
- To add a post, add it to `src/blog-content.ts` with a new lowercase name. It is listed, built and put in the sitemap from there. Content is shown as text, not as HTML.
- If a script fails, `src/main.tsx` puts the built page back, so nobody sees a blank one.

## Hosting rules

`vercel.json` also sets the security headers and lets browsers keep `/assets/` for a year, because those names change with the content. The Content Security Policy allows only the site's own files, plus the theme script in `index.html` by its hash. If you change that script, `tests/web/site.test.ts` fails and prints the new hash. To add anything from another company, such as analytics, its address has to be added to the policy first. The policy also blocks Vercel's own toolbar on previews.

## Theme

- First visit follows `prefers-color-scheme`.
- The header sun/moon button stores an explicit preference in `localStorage` under `takenotes.web.theme`.
- A small head script resolves the theme before first paint. Keep its storage key/palette values consistent with `src/theme.ts`.
- OS changes are followed until the user chooses a theme; clearing the storage preference restores system behavior. Preference changes synchronize across tabs.
- If storage is denied, the toggle still works for that session.

`src/brand.css` holds the website's own colour, light and dark. Everything else comes from `packages/ui`. `src/App.css` lays out the pages.

## Manual browser checks

`npm --workspace @takenotes/web run build`, then serve `dist/web` with any static server.

1. Open each page directly and refresh it. Try an address that doesn't exist, and an old `/#/blog/…` link.
2. Turn scripts off: all text, pictures and download links should still be there.
3. Toggle both themes and refresh. With no stored choice, change the computer's theme and check that the site follows.
4. At 320, 360, 375, 390, 414, 480, 768, 1024, 1280, 1440 and 1920px, check for sideways scrolling and cut-off text.
5. Go through the page with Tab. Every stop needs a visible outline, and Escape closes the phone menu.
6. On a Vercel preview, press a download button and check that the file starts.
