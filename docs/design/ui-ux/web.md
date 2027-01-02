# Website and browser notebook specification

Part of the [UI/UX guide](README.md). **Separate two surfaces:** the existing public marketing site and a potential authenticated browser notebook. They share identity, not identical layouts or data guarantees.

## 1. Existing website: preserve its strengths

Implementation: [`apps/web/src/App.tsx`](../../../apps/web/src/App.tsx), [`App.css`](../../../apps/web/src/App.css), [`site-content.ts`](../../../apps/web/src/site-content.ts), and [`components/AppPreview.tsx`](../../../apps/web/src/components/AppPreview.tsx).

The page is calm and mostly text and pictures of the app. The first screen says what the app is, offers the installer for this computer and shows the whole app window on one flat violet ground. Below it, each part makes one point and proves it with a close picture of the app. The pictures are the only thing with colour behind them, so they are what people look at.

Everything uses one typeface, Instrument Sans, served from the site, and the app's own colours from `packages/ui`. `brand.css` adds one colour, the ground behind the pictures. The site loads nothing from other companies.

It has two readers. The first screen, the everyday part and the download are for people who have never seen a .md file, so they use no technical words. Anything technical goes in the coders' part.

Do not add what made the first version look machine-made:

- Small capital labels over headings, pills, status dots, numbered steps, arrows on links, doodles.
- A serif headline with one word in italics and colour, or a hand-written font.
- Cream paper with a grid or ruled lines behind the text.
- Rows of matching cards with an icon each. Show the real app or a real file instead.
- Gradients, glass, glows, and things that move by themselves.
- Text that would fit any other notes app. Name the key, the file, the limit or the number.
- "Not X, but Y", pairs of two-word sentences, words in threes, em dashes, questions nobody asked.

Do not add made-up customers or statistics, or claim a feature the released app does not have.

## 2. Website page specification

| Section | What it answers |
|---|---|
| Header | Brand, four links, light or dark, Download |
| First screen | What it is, what it costs, the installer for this computer, and the app: Write, Today, Calendar |
| Features | A task in a note and on its day, the week, search, links, and the note as a file |
| If you write code | Files, MCP, keys, changes from outside, WSL, the source |
| Download | One button for each system, and what to do next |
| Good to know | Price, phones, sync, the warning on first start, backups, leaving |
| Footer | Who made it, the blog, the source, where to report a problem |

Name Windows, Mac and Linux as equals. Say which Linux systems work inside WSL only as far as they have been tested.

Downloads start from the site's own address (`apps/web/vercel.json`). Never send people to a GitHub page to find a file.

### Layout measurements

- Widest content 1200px, with at least 32px at each side (20px on phones). Blog text is 680px wide.
- 144px between sections, 112px under 1000px, 88px under 760px.
- Headline 38 to 64px, section titles 28 to 38px, body 17px at 1.6.
- Body text at most 65 characters a line.

### Responsive behavior

- 1000px and under: two-column sections become one.
- 760px and under: the menu replaces the links, pictures switch to versions taken in a narrow window, touch targets are at least 44px.
- No sideways scrolling at 320px.

### Pages and addresses

- Every page is a real address (`/`, `/blog`, `/blog/<name>`) and its own HTML file, written at build time by [`prerender.ts`](../../../apps/web/prerender.ts). The text and links work with scripts off or broken.
- Each page has its own title, description, address, sharing picture and description for search engines. Put only facts there: no ratings, and no dates nobody wrote down.
- Old `/#/blog/…` links go to the new addresses. Keep that working.
- `apps/web/vercel.json` holds the security rules and how long files may be kept. The page allows one inline script, by its hash; `tests/web/site.test.ts` says what to change when that script changes.

## 3. Header and mobile navigation

- Retain the skip link to main content and visible keyboard focus.
- Sticky header must not obscure anchor targets: use `scroll-margin-top` or an equivalent measured offset.
- Mobile menu is a disclosure navigation region, not an application menu role. Trigger exposes `aria-expanded`/`aria-controls` and has a 48px hit area.
- Escape closes and returns focus to trigger. Selecting a section closes the disclosure and moves focus to an appropriate visible destination or restores it predictably; never leave focus on a hidden menu link.
- A breakpoint change cannot leave hidden links in the tab order.
- Keep download/build destination labels consistent with actual availability. Do not show an App Store/Play Store button without a real release.

## 4. AppPreview: the real app, in pictures

- Show screenshots of the real app with made-up notes, never a drawn imitation of it.
- One picture at a time, chosen with the shared `Segment` switch: Write, Today, Calendar.
- Pictures follow the site's theme. At 760px and narrower, use the narrow-window version so its text stays readable.
- Every picture has a text description. Close pictures are cut from the same screenshots.
- How to retake them: `apps/web/ASSETS.md`.

## 5. Website visual/accessibility hardening

Before treating the reference as production-ready:

- Replace low-contrast functional muted text and necessary control borders with the semantic values in [foundations](foundations.md); retain softer tones for decoration only.
- Add consistent `:focus-visible` styling for links, buttons, summary, selectors, and the sample input. The current sample search removes its input outline, so its wrapper needs a visible focus-within treatment.
- Increase small icon/menu controls to 48px touch targets without changing the perceived icon scale.
- Ensure the dark preview covers all descendants: mode controls, empty search state, labels, fields, dividers, icons, selection, blockquotes, and status—not only the main surfaces.
- Reserve image dimensions; avoid layout shift during font loading. Self-host appropriately licensed fonts or use fallbacks; do not copy remote font `@import` into desktop/mobile.
- Respect reduced motion for smooth scroll, blinking terminal cursor, transitions, and decorative effects. Avoid infinite animation that competes with reading.
- Review assets against [`apps/web/ASSETS.md`](../../../apps/web/ASSETS.md). Real screenshots must name their build/platform; concept images stay labeled as concepts. Add meaningful social preview metadata when the asset exists, not a broken placeholder URL.

## 6. Future browser notebook — separate implementation gate

**Not implemented by the landing-page preview.** If added, put a real workspace application behind an explicitly designed route/application boundary; preserve the public site's root page. Example `/app` is a proposal, not an existing route contract.

### Browser shell

- Wide: use desktop's Files/Search sidebar, document area, and status semantics **without** Electron drag regions, fake native caption controls, or desktop install/update UI.
- Compact: use mobile-style single-pane navigation with a visible note list/back path. Keep browser history meaningful.
- Do not place marketing hero content, feature cards, or floating download CTAs inside an editing session.
- Share tokens and applicable DOM primitives, not the entire marketing `App.css` cascade or Electron components requiring preload.

### Workspace access and honesty

A browser does not automatically have arbitrary filesystem/WSL access. Choose and label an implemented mode:

| Mode | Honest copy and constraints |
|---|---|
| Authenticated remote workspace | Show host/location and session status. “Saved to server” only after successful revision-checked write. |
| Browser file-provider access, if supported | Feature-detect permission APIs; explain permission lifetime and revocation. No claim of cross-browser parity without tests. |
| Imported Markdown copy | Say “Imported copy.” Saving/exporting a download is not updating the source file. |
| Sample/demo | Say “Nothing is saved.” No credentials, no real-workspace claims. |

### Navigation and persistence

- URL identity uses stable opaque identifiers or safely encoded app-level identifiers, not raw absolute paths, tokens, or credentials. Authorization must still be checked on every load.
- Back/forward restores workspace/note selection where authorized; navigation guards handle unsaved state. A `beforeunload` warning is best-effort, not durable storage.
- Session expiry retains accessible local draft content where implemented and prompts reauthentication; it does not silently clear the editor or move user data into a different account.
- Offline status is separate from local-draft durability. Do not display “Offline ready” unless assets, drafts, recovery, and later revision-safe reconciliation have been tested.
- Respect browser-reserved shortcuts. Quick-open/palette always has an on-screen/menu alternative; do not blindly copy Electron's Ctrl+P/Ctrl+W binding behavior into a browser.
- Server-hosted workspace data follows the established security model. This design guide does not authorize exposing a host endpoint publicly.

## 7. Web acceptance

- Current site works at 320, 390, 768, 1024, and 1440 CSS px, including 200% zoom and reduced motion.
- Keyboard-only users can navigate sections, operate the sample, switch modes/themes, search, reset, and reach releases.
- Preview claims remain sample-specific before and after edits; refresh visibly returns to sample defaults.
- Light/dark sample states meet contrast and focus requirements; touch controls are not 34px inherited desktop targets.
- No fabricated product availability, platform support, persistence, customer evidence, or download destination.
- A future browser notebook cannot pass based on the demo's visual tests; it needs real auth, file access, conflict, session expiry, and durability evidence.
