# Website and browser notebook specification

Part of the [UI/UX guide](README.md). **Separate two surfaces:** the existing public marketing site and a potential authenticated browser notebook. They share identity, not identical layouts or data guarantees.

## 1. Existing website: preserve its strengths

Implementation: [`apps/web/src/App.tsx`](../../../apps/web/src/App.tsx), [`App.css`](../../../apps/web/src/App.css), [`site-content.ts`](../../../apps/web/src/site-content.ts), and [`components/AppPreview.tsx`](../../../apps/web/src/components/AppPreview.tsx).

The page is built round one line of text. The visitor types it at the top and picks a day, and the same line turns up below: in a note, on that day, in the file and in a terminal. Ticking it anywhere ticks it everywhere. What they type stays in the page.

It uses the app's own violet, ink, cream and amber in large flat areas, and very large type in place of cards and icons. Titles use Bricolage Grotesque, served from the site; everything else uses the app's font. It loads nothing from other companies.

It has two readers. The first screen, the everyday part and the download are for people who have never seen a .md file, so they use no technical words. Anything technical goes in the coders' part.

Do not add what made the first version look machine-made:

- Small capital labels over headings, pills, status dots, numbered steps, arrows on links, doodles.
- A serif headline with one word in italics and colour, or a hand-written font.
- Cream paper with a grid or ruled lines behind the text.
- Rows of matching cards with an icon each. Show the real app or a real file instead.
- Text that would fit any other notes app. Name the key, the file, the limit or the number.
- "Not X, but Y", pairs of two-word sentences, words in threes, em dashes, questions nobody asked.

Do not add made-up customers or statistics, or claim a feature the released app does not have.

## 2. Website page specification

| Section | What it answers |
|---|---|
| Header | Brand, four links, GitHub, light or dark |
| First screen | What it is, what it costs, the installer for this computer, and a line to type and put on a day |
| The same line, twice | That a task in a note and on Today are one thing |
| The app | Real pictures: Write, Today, Calendar |
| For coders | The line as text in a file, then files, MCP, keys, changes from outside, WSL, the source |
| Download | One button for each system, what to do next, what to know first |
| Footer | Who made it, license, where to report a problem |

Name Windows, Mac and Linux as equals. Say which Linux systems work inside WSL only as far as they have been tested.

Downloads start from the site's own address (`apps/web/vercel.json`). Never send people to a GitHub page to find a file.

### Layout measurements

- Widest content 1200px, with 24px at each side (20px on phones).
- 128px between sections, 88px under 900px.
- Headline 44 to 84px, section titles 32 to 52px, body 17px at 1.6.
- Body text at most 65 characters a line.

### Responsive behavior

- 900px and under: two-column sections become one.
- 760px and under: the menu replaces the links, pictures switch to the narrow window, touch targets are at least 44px.
- No sideways scrolling at 320px.

## 3. Header and mobile navigation

- Retain the skip link to main content and visible keyboard focus.
- Sticky header must not obscure anchor targets: use `scroll-margin-top` or an equivalent measured offset.
- Mobile menu is a disclosure navigation region, not an application menu role. Trigger exposes `aria-expanded`/`aria-controls` and has a 48px hit area.
- Escape closes and returns focus to trigger. Selecting a section closes the disclosure and moves focus to an appropriate visible destination or restores it predictably; never leave focus on a hidden menu link.
- A breakpoint change cannot leave hidden links in the tab order.
- Keep download/build destination labels consistent with actual availability. Do not show an App Store/Play Store button without a real release.

## 4. AppPreview: the real app, in pictures

- Show screenshots of the real app with made-up notes, never a drawn imitation of it. The line a visitor types is plain text on the page and never dressed up as an app window.
- One picture at a time, chosen with the shared `Segment` switch: Write, Today, Calendar.
- Pictures follow the site's theme. At 760px and narrower, use the narrow-window version so its text stays readable.
- Every picture has a text description and a short caption.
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
