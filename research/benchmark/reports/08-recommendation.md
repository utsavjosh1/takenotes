# 8. Recommendation

**Stay with Electron. Fix our own waste first, and make engine updates a routine.**

The brief asks for dependability first and size seventh to ninth. Electron meets the first six priorities. Its weak points are memory and installer size. Most of what feels slow in TakeNotes today is our own code, and would come along to any other framework.

## The three strategies, ranked

### 1. Strategy A: stay, and optimize

- **Evidence for it.** No note was damaged in any 30-minute run, a warm start takes about a second until you can write, and the big delays were traced to named functions of ours. Obsidian and Joplin make the same kind of app on Electron and keep moving forward with it.
- **Cost.** The first six items of the [roadmap](07-electron-roadmap.md) are small or medium, and each can be its own pull request.
- **What stays bad.** About 150 to 200 MB of private memory, an installer above 100 MB, and a promise to update for as long as the app lives.

### 2. Strategy C: keep the parts apart

- Most of this is already true: `packages/core` does not know Electron, and the window talks to the rest through `window.takenotes`.
- So this is not a project, it is a rule to keep while doing A. It makes a later move to another web-based shell a matter of months instead of a year.
- It is second only because by itself it improves nothing for the person writing.

### 3. Strategy B: a native framework

- **Strongest candidate: Qt 6**, because it is mature, needs no browser on the computer, and keeps Windows, Mac and Linux. WPF is just as steady but gives up Mac and Linux.
- **Cost:** 12 to 18 months for one experienced person, with the editor as the largest risk. During that time TakeNotes gets no new features, or everything is built twice.
- **Gain:** less memory and a smaller download, which rank seventh and ninth in the brief.

## The questions, answered

1. **Should TakeNotes stay on Electron?** Yes.
2. **Is there a genuinely more stable alternative?** For a Windows-only app with its own native editor, WPF changes less. For *this* app, no: a rewritten editor would be less stable for years than the one that exists.
3. **Is Qt worth a rewrite?** No. It would be the right one to look at if memory ever became the first priority.
4. **Is .NET or WPF worth considering?** Only if Mac and Linux were dropped. If .NET were ever chosen, look at Avalonia first.
5. **Is Wails mature enough?** Not yet. Version 3 is ten weeks old, two people maintain it, and its window depends on WebView2, which changes every two weeks without asking the app.
6. **Best balance?** Electron, for this app and team.
7. **What can improve without changing framework?** Idle processor use, work after each save, big notes, two failed loads at start, and about 8 to 37 MB of the download.
8. **Starting from nothing today?** Still Electron with CodeMirror 6, if the app should look and behave the same on three systems and share code with a web and phone version. For a Windows-only app with plain text editing, WPF.

## What would change this answer

- Electron shortens support so far that updates no longer fit a small team, or its main backers leave.
- Memory becomes the first priority, for example for very small computers.
- A new framework has three or more years of steady releases *and* can run CodeMirror with an engine the app itself controls.

Look again in January 2028, or earlier if one of these happens.

## Suggested next step

Say yes to roadmap items 1 to 6. They are six small pull requests, none changes how notes are saved, and the benchmark can show the difference after each one.
