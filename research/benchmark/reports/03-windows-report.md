# 3. Windows performance report

**These are not figures from a Windows 11 home computer.** They come from GitHub's own Windows machines: Windows Server 2025 (build 26100, the same build number as Windows 11 24H2), 4 processor cores, 16 GB, no real graphics card, and **antivirus off**. A normal Windows 11 PC has Defender on, which usually makes opening many small files slower, and a faster processor and disk, which helps. Runs on a Windows 11 PC are prepared but not done.

App: the published `takenotes-0.2.0-win-x64.exe`, commit `b372df6`, checksum checked, installed silently, never rebuilt.

Three rounds, each on a fresh machine. Where three numbers are shown, they are the middle value of each round. The machines are shared, so they differ: trust the size of a number, not its last digit.

## Start

| Milliseconds | Round 1 | Round 2 | Round 3 |
|---|---|---|---|
| Window on screen (empty) | 153 | 137 | 186 |
| Warm: first content | 688 | 423 | 591 |
| Warm: first letter typed in a note | 1,155 | 758 | 998 |
| Warm: all 100 notes read | 1,250 | 811 | 1,158 |
| Cold: first content | 3,696 | 1,456 | 1,798 |
| Cold: first letter typed in a note | 4,533 | 1,776 | 2,220 |

Warm is the middle of 10 starts. Cold is the middle of 5, with Windows' file cache emptied before each one. One cold start in round 2 took 17 seconds; we do not know why, and it happened once in 15.

"First letter typed" leaves out a person's thinking time. In real life a person also has to click the workspace, because the app does not reopen the last one.

**In every start, two page loads fail before the third works.** The app's own log says so. See [item 4](07-electron-roadmap.md).

## Memory

| Start screen, MB | Working set | Private | Private working set |
|---|---|---|---|
| Main | 108 to 113 | 78 to 81 | |
| Window (renderer) | 103 to 104 | 41 to 42 | |
| Graphics | 63 | 18 | |
| Network helper | 43 | 11 | |
| **All four** | **318 to 322** | **149 to 151** | **87 to 89** |
| With one note open | 331 to 339 | 158 to 160 | 97 to 99 |

"Working set" counts memory shared between the four processes more than once. "Private working set" is the one Task Manager shows.

| Notes in the workspace | 100 | 1,000 | 5,000 | 10,000 |
|---|---|---|---|---|
| Private, after loading | 161 to 167 | 191 to 196 | 300 to 306 | 365 to 370 |
| Private, after the edits in the test | 205 to 225 | 281 to 380 | 406 to 871 | 779 to 840 |
| Highest working set | 424 | 588 | 1,060 | 1,027 |

The second row is high because every save makes the window read all notes again, and the leftovers are cleaned up only later.

## Workspaces

| Milliseconds | 100 | 1,000 | 5,000 | 10,000 |
|---|---|---|---|---|
| File list on screen | 70 to 248 | 84 to 128 | 82 to 95 | 81 to 172 |
| All notes read | 295 to 550 | 1,538 to 1,990 | 4,762 to 11,510 | 9,117 to 9,594 |
| Open a note | 26 to 32 | 39 to 46 | 45 to 53 | 49 to 57 |
| Switch to an open note | 21 to 25 | 33 to 37 | 40 to 46 | 45 to 49 |
| Search, with the 150 ms pause | 173 to 187 | 196 to 220 | 401 to 437 | 678 to 700 |
| Letter to screen | 8 to 9 | 13 to 14 | 18 to 23 | 23 to 24 |
| Ctrl+S to disk | 26 to 33 | 24 to 43 | 37 to 84 | 26 to 30 |
| New note, until the file exists | 35 to 42 | 114 to 150 | 327 to 678 | 699 to 705 |
| Delete | 20 to 21 | 27 to 81 | 23 to 35 | 27 to 35 |

New note and delete come from rounds 2 and 3, and the 10,000 column too. In round 2, one of three deletes with 5,000 notes did not finish in 15 seconds or could not be clicked in time. We did not find out which, and it did not happen again.

## Processor

Percent of **one** core over 20 seconds.

| | 100 | 1,000 | 5,000 | 10,000 |
|---|---|---|---|---|
| Nothing happening, workspace open | 0.4 to 0.9 | 5 to 7 | 16 to 31 | 31 to 33 |
| One letter typed, then hands off | 1.6 to 2.3 | 12 to 18 | 44 to 87 | 78 to 84 |
| Read from disk after that one letter | 1.1 MB | 3.5 MB | 13.9 MB | 26.9 MB |

This is the clearest finding. The app works steadily when nobody is using it, and more so the more notes there are. The time is spent in the main process, which lists every file once a second.

While loading, the app uses about 130 to 140 % of a core.

## Long notes

Round 3.

| | 100 KB | 1 MB | 5 MB | 10 MB |
|---|---|---|---|---|
| Open | 109 ms | 1.3 s | 3.2 s | 9.4 s |
| Window frozen while opening | 92 ms | 1.3 s | 3.2 s | 9.3 s |
| Letter to screen, middle | 9 ms | 22 ms | 83 ms | 156 ms |
| Letter to screen, slowest 5 % | 14 ms | 33 ms | 102 ms | 239 ms |
| Undo, slowest of 5 | 15 ms | 44 ms | 75 ms | 158 ms |
| Jump to the end | 26 ms | 28 ms | 418 ms | 421 ms |
| Find a word in the note | 37 ms | 216 ms | 909 ms | 1.8 s |
| Back to this note from another | 59 ms | 712 ms | 994 ms | 5.0 s |
| Frame time while scrolling, slowest 5 % | 23 ms | 23 ms | 23 ms | 24 ms |
| Read from disk for one saved letter | 2 MB | 7 MB | 30 MB | 59 MB |

Headings and marks are styled as part of opening, and only for what is on screen. Scrolling stays smooth at every size. In rounds 1 and 2 opening took 0.9 to 1.4, 2.0 to 3.4 and 5.9 to 9.4 seconds for the three larger sizes.

A 1 MB note is roughly 170,000 words, so most people never meet the slow end. Pasted logs and exports do.

## The 30-minute run

An automatic writer worked in a 1,000-note workspace without a break: open a note, type, wait for autosave, search now and then, while another program changed other notes. Round 3, with the corrected test:

| | |
|---|---|
| Edits, all saved by autosave | 885 |
| Searches, all with the right answer | 177 |
| Changes from outside | 126 |
| Failed steps | 0 |
| Notes compared byte for byte at the end | 1,000, **none wrong** |
| Temporary files left behind | 0 |
| Window frozen longer than 250 ms | never |
| Letter to screen | 11 to 12 ms from start to end |
| Private memory | 200 MB at the start, typically 470 to 510 MB while busy, 573 MB at most, 353 MB when the work stopped |
| Processor while working | About 95 % of a core |

Memory rises in the first minutes and then moves around a level. The part that is really in use (after a forced clean-up) went from 11 to 36 MB, still creeping up slowly, so a run over a whole day would be worth doing. Rounds 1 and 2 made 887 and 869 edits, also with no failure and no wrong note.

Disk reading per half minute rose from 58 to 89 MB during the run while the work stayed the same. The app keeps a history copy for every save, and opens all of them again at each save: see [item 7](07-electron-roadmap.md).

## Installer

Download 144 MB (137.5 MiB), installed 480 MiB, installed silently in 14 to 20 seconds.

## Faults in our own test

They are written down because the raw files of rounds 1 and 2 still contain them.

1. **False memory growth.** The test held on to every old file list, so in rounds 1 and 2 the 30-minute run seemed to grow from 200 MB to 1 GB. Comparing two memory snapshots showed the cause in our test, and with it fixed the growth is gone. Do not use the memory figures of those two soak files.
2. Long notes: in rounds 1 and 2 the steps after scrolling did not run.
3. 10,000 notes: round 1 wrote 10,001 notes. The app reads at most 10,000, so the test waited for a note that never came.
4. Round 1's "delete" times are really a fixed wait of 1.5 seconds, and it has no "new note" times.
5. "Undo" figures in round 3 include presses with nothing left to undo, so the slowest press is shown here.

## How it was measured

The installed app was started like a person would start it, and Playwright joined through Chromium's debugging port. Playwright's own Electron launcher cannot be used, because the published app rightly blocks it. Times inside the window are taken inside the window, from key press to painted frame. Memory, processor and disk figures come from Windows (`Win32_Process` and the process performance counters) through PowerShell, for the app's own processes only. The time to a visible window is measured by PowerShell with no debugging link at all.

**Not measured on Windows:** Windows 11 itself, antivirus on, a real graphics card, WSL folders, network or OneDrive folders, battery use, sleep and wake, several screens, real use over days.
