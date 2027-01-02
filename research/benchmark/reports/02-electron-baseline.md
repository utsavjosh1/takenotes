# 2. How today's app performs

The published release 0.2.0 (commit `b372df6`, Electron 45.2.1), measured as people get it. Windows figures are from GitHub's Windows Server machines, Linux from a cloud container without a graphics card. **Neither is a Windows 11 home computer.** Full tables and limits: [Windows report](03-windows-report.md).

## In short

| | Good | Poor |
|---|---|---|
| Start | About 1 second until you can type, when warm | 2 to 4.5 seconds after a restart |
| Typing | 8 to 24 ms in normal notes, at any workspace size | 156 ms per letter in a 10 MB note |
| Opening notes | 26 to 57 ms | The window freezes 1.3 s at 1 MB and 9 s at 10 MB |
| Search | 0.2 to 0.7 s, up to 10,000 notes | Words after the first 20,000 characters of a note are missed |
| Saving | On disk in 24 to 84 ms, no damaged note in any run | All notes are read again after each save |
| At rest | Under 1 % of a core with 100 notes | About a third of a core with 10,000 notes |
| Memory | 150 MB private at the start | 370 MB with 10,000 notes, and 800 MB after some edits |

With a few hundred notes the app is quick. What goes wrong grows with the size of the workspace or of the note, and the causes are in our code: see the [roadmap](07-electron-roadmap.md).

## Windows and Linux side by side

Do not compare the two columns to judge the systems: the machines differ.

| | Windows Server, round 3 | Linux container |
|---|---|---|
| Warm start, first content | 591 ms | 346 ms |
| Warm start, first letter | 998 ms | 689 ms |
| Cold start, first letter | 2,220 ms | 812 ms |
| Private memory, start screen | 151 MB | 136 MB |
| 1,000 notes, all read | 2.0 s | 0.8 s |
| 10,000 notes, all read | 9.6 s | 9.2 s |
| 10,000 notes, at rest | 32 % of a core | 33 % |
| 10,000 notes, read after one letter | 27 MB | 23 MB |
| Typing in a 10 MB note | 156 ms | 261 ms |
| Opening a 10 MB note | 9.4 s | 6.3 s |

The same faults show up on both, which is why we blame the app and not the system.

## What the traces show

Recorded on Linux with Chromium's profiler in the published app.

- **Opening a 10 MB note:** about 7 of 8 seconds are in one function of ours that compares every mark with every other (`editor/wysiwyg.ts`).
- **Typing 20 letters in it:** 4.4 seconds of work. 2.0 of them count the words of the whole note, once per letter (`core/src/markdown/words.ts`, called from `use-documents.ts`). Much of the rest is clearing away copies of the text.
- **Starting:** the page is asked for twice at an address the package blocks. With the blocking switch turned off, as an experiment on a copy, the median start was 26 to 63 ms shorter on Linux.

## The framework's share

An empty Electron app was not measured, so the split is an estimate. On the start screen, before any note is read, the app holds about 150 MB of private memory in four processes. Most of that is Chromium and Node. The further 220 MB with 10,000 notes, and everything that grows after that, is ours.
