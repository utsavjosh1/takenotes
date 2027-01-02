# 4. Desktop frameworks: what the evidence says

Researched on 2 January 2027. Each claim links its source. "Seen" dates are given where the page has no date of its own. Release counts marked *registry* were read by us from the npm, Go and NuGet package registries on the same day.

**What was not done:** no prototype was built in any other framework, so this report gives no memory or speed numbers for them. Statements about those are reasoning, and say so.

## A. Electron

| Question | Answer |
|---|---|
| Age | Started in 2013 for the Atom editor; 45 major versions since (*registry*) |
| Cadence | A new major every 8 weeks ([timelines](https://electronjs.org/docs/latest/tutorial/electron-timelines)). Seen in the registry: 43 on 2026-06-30, 44 on 2026-08-25, 45 on 2026-10-21 (*registry*) |
| Support | The latest three majors. So each major gets about 24 weeks. Electron 42 ended when 45 came out ([45 announcement](https://www.electronjs.org/blog/electron-45-0), 2026-10-21) |
| Security fixes | Steady small releases: 45 has had 21 stable releases in ten weeks, 44 has had 40 (*registry*). The guide makes updating the app maker's job ([security guide](https://electronjs.org/docs/latest/tutorial/security), item 16) |
| Breaking changes | Some in every major. Old ways are kept for at least two majors where possible ([timelines](https://electronjs.org/docs/latest/tutorial/electron-timelines)) |
| Windows or macOS updates | Can still hurt. In September 2025 Electron apps slowed down macOS 26 because Electron used a private system feature. It was fixed within days in every supported line, and each app then had to ship the update ([fix 48376](https://releases.electronjs.org/pr/48376), merged 2025-09-26) |
| Depends on the computer's browser? | No. The app carries its own Chromium, so it is the same on every computer |
| Who uses it | Obsidian, the closest product to TakeNotes, moved its installer to Electron 43 on [2026-08-10](https://obsidian.md/changelog/2026-08-10-desktop-v1.13.6/), and its editor is CodeMirror 6 ([2022-06-14](https://obsidian.md/blog/codemirror-6-migration-guide)). Joplin took 40, 42 and then security updates during 2026 ([release thread](https://discourse.joplinapp.org/t/desktop-pre-release-v3-7-is-now-available-updated-14-07-2026/49829)) |
| Who is leaving | Discord said on 2026-11-04 that it is rebuilding its app in Rust with GPUI, for memory reasons. It is unreleased and has no date ([Inven Global](https://www.invenglobal.com/articles/28182/discord-cto-confirms-the-desktop-and-mobile-apps-are-being-rebuilt-in-rust)). GPUI calls itself [pre-1.0 with breaking changes](https://docs.rs/gpui) |

**The real cost** is memory, size, and a promise to update about every two to four months for as long as the app lives. That work is regular and small. Skipping it is what becomes dangerous.

**Is it still reasonable for 5 to 10 years?** Yes, if updates are routine. TakeNotes touches few Electron features (15 files, no native add-ons), which makes each update cheap. Today the app ships 45.2.1, from 2026-10-31, while 45.8.3 came out on 2026-12-30 (*registry*), so it is already two months of fixes behind.

## B. Qt and Qt Quick

| Question | Answer |
|---|---|
| Support | Two minor releases a year, each supported for one year. Long-term versions get five years since 6.8, but those updates are [for paying customers](https://doc.qt.io/qt-6/qt-releases.html) |
| Price | Small companies (up to 1 million EUR a year): [546 EUR per developer per year](https://www.qt.io/pricing/qt-for-small-business). Otherwise the free route is LGPL: link dynamically, offer Qt's source, and let people swap the library ([duties](https://www.qt.io/development/open-source-lgpl-obligations)) |
| Security | A written policy, CVE numbers and announcements ([security page](https://doc.qt.io/qt-6/security.html)) |
| External runtime | None |
| Widgets or Quick | Widgets is the older, settled desktop set. Quick is the newer one, written in QML |
| The editor | Qt can read and write Markdown text, and added more for Quick in 2024 ([Qt blog](https://www.qt.io/blog/text-editing-improvements-in-qt-quick), 2024-08-09, updated 2025-11-28). It is a rich-text box. It is not an editor that keeps every byte of the file while hiding the marks |

**Judgement:** the most mature native choice and the best on paper for memory. But the editor, every screen and the design system would be written again in C++ and QML, and `packages/core` would be rewritten or run in an embedded JavaScript engine. Using Qt's own browser view instead brings Chromium back.

## C. .NET: WPF and WinUI 3

| Question | Answer |
|---|---|
| .NET support | Long-term versions get three years, the others two. .NET 10 is supported until 2028-11-14. Patches come monthly ([policy](https://dotnet.microsoft.com/en-us/platform/support/policy)) |
| WPF | Old and steady. The .NET 11 notes list reliability fixes for it, and point *new* desktop apps to WinUI 3 ([2026-11-10](https://devblogs.microsoft.com/dotnet/announcing-dotnet-11/)) |
| WinUI 3 | Comes with the Windows App SDK, where each version is serviced for about one year. Version 2.0 ends on 2027-04-29 ([release channels](https://learn.microsoft.com/en-us/windows/apps/windows-app-sdk/release-channels), 2026-12-07) |
| Recent regressions | A change in 2.6.4 was taken back in 2.6.5 because it caused wrong-thread errors ([release notes](https://learn.microsoft.com/en-us/windows/apps/windows-app-sdk/release-notes/windows-app-sdk-2-0), 2026-11-02) |
| Size | WPF apps [cannot be trimmed](https://learn.microsoft.com/dotnet/core/deploying/trimming/incompatibilities), so a stand-alone WPF app carries most of .NET with it |
| The editor | AvalonEdit is the usual one: last stable release [6.3.1, 2025-04-13](https://www.nuget.org/packages/AvalonEdit) (*registry*). It is a code editor. Hiding marks, pictures, tables and to-do chips would be ours to build |
| Other systems | Windows only. TakeNotes ships for Mac and Linux too |

**Judgement:** WPF is the steadiest Windows base in this list. It costs the Mac and Linux apps, the shared code with web, server and phone, and the whole editor.

## D. Wails (Go)

| Question | Answer |
|---|---|
| Release status | 2.0 in September 2022. 3.0 on 2026-10-26, 3.1 on 2026-11-01, 3.2 on 2026-12-23 (*registry*). So version 3 is ten weeks old |
| How big was the change | The project calls 2 to 3 [a real port, not a version bump](https://newreleases.io/project/github/wailsapp/wails/release/v3.0.0). Version 2 still gets fixes: 2.17.8 came out on 2026-12-30 (*registry*) |
| Support policy | We found no dated support period for either version |
| People | The credits list [two maintainers](https://wails.io/credits), one of them the owner |
| Windows | Needs Microsoft's WebView2. The betas in September and October 2026 fixed blank windows after WebView2 failures, wrong internal calls and menu crashes ([releases](https://github.com/wailsapp/wails/releases)) |
| Open security item | The 3.0 notes say an advisory about embedded frames is [only partly fixed](https://newreleases.io/project/github/wailsapp/wails/release/v3.0.0) |

**Judgement:** promising, but too new and too dependent on two people for a 10-year product. Go by itself changes none of this: the window is still a web page.

### What WebView2 means, for Wails and also Tauri

- It updates by itself, and an app [cannot ask for a particular version](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution). Microsoft's advice is to keep testing against preview versions.
- Since September 2026 new versions come [every two weeks](https://github.com/MicrosoftEdge/WebView2Announcements/issues/137) (announced 2026-07-01), with a shorter test period.
- Shipping a fixed version is allowed and adds [over 250 MB](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution), which ends the size advantage.
- It is still Chromium, in several processes. One reviewer measured the WebView2-based Teams at [963 MB idle](https://www.windowslatest.com/2026/06/11/microsoft-claims-ms-teams-is-more-responsive-now-but-it-still-eats-your-pcs-ram-doing-nothing/) (2026-06-11). That is one test of one heavy app, not a rule.
- On Mac and Linux a different engine would draw the app, so the editor would need testing on three engines instead of one.

This is the exact worry in the brief: with a system web view, somebody else decides when the engine under the editor changes.

## E. Others

**Flutter Desktop.** Four stable releases are planned for 2027 ([archive](https://docs.flutter.dev/install/archive)). In May 2026 Canonical took over [upkeep and direction of the desktop part](https://www.omgubuntu.co.uk/2026/05/flutter-desktop-canonical-maintained) (2026-05-29), Windows included. That may turn out well, but it is a change of owner less than a year old. We found no Flutter editor equal to CodeMirror 6 for hiding marks over an unchanged file. Everything would be rewritten in Dart.

**Avalonia.** A credible cross-platform .NET choice. Version 12 came out on [2026-04-07](https://avaloniaui.net/blog/avalonia-12) with deliberate breaking changes. The same problem remains: the editor and all screens would be rebuilt. It would be our pick over WPF if .NET were ever chosen, because it keeps Mac and Linux.

**Tauri (Rust).** Left out as a default, as asked. On Windows it stands on WebView2 exactly as Wails does, so the section above applies.

**GPUI, and other young toolkits.** Left out: [pre-1.0](https://docs.rs/gpui) by their own words.

## One-off bugs and built-in problems

| Framework | One-off, already fixed | Comes with the design |
|---|---|---|
| Electron | The macOS 26 slowdown | Size, memory, constant updates |
| Qt | None that we checked in detail | Licence duties, free users lose long-term fixes |
| WPF / WinUI | The 2.6.4 backdrop change | Windows only; WinUI versions last a year |
| Wails | Menu crashes, hangs in betas | Engine changes under the app; two maintainers |
| Flutter | None that we checked in detail | Draws its own text; no matching editor |
