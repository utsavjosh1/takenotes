# 7. What can get better without changing framework

Nothing here has been built. Every item needs a yes first, and items marked **saving** touch how notes or history are stored, which the project rules protect. Numbers come from [the baseline](02-electron-baseline.md) and [the Windows report](03-windows-report.md).

## Ours, or Electron's?

| Cost | Whose |
|---|---|
| About 150 MB of private memory on the start screen | Mostly Electron and Chromium |
| About half of the download: the Electron program itself | Electron |
| About a fifth of the download: a Linux copy of Node, for WSL | Ours |
| Processor use while nothing happens, which grows with the number of notes | Ours |
| Reading every note again after one letter is saved | Ours |
| Typing that gets slow in notes over about 1 MB | Ours |
| Seconds of freezing when a 5 to 10 MB note opens | Ours |
| Two failed page loads at every start | Ours |

An engine change would fix only the first two rows.

## The list, best value first

| # | Change | Why, with evidence | Expected gain | Effort | Risk |
|---|---|---|---|---|---|
| 1 | Take in only the note that changed | `refreshWorkspaceFlow` walks the tree and reads every note again after any change, also the app's own save | One letter in a 10,000-note folder reads 27 MB today. It should read a few KB | Small to medium | Low |
| 2 | Let Windows say what changed, with a slow check as a safety net | `native-watch.ts` lists every file once a second | Idle processor use close to zero instead of 16 to 32 % of one core at 5,000 to 10,000 notes. Helps battery most | Medium | Medium: network drives, WSL and Linux need the slow check |
| 3 | Count words after a pause, not on each letter | Traced: `countWords` runs over the whole note on every letter. It was about 2.0 of the 4.4 seconds spent handling 20 letters in a 10 MB note | Roughly half the delay in big notes | Small | Very low |
| 4 | Load the page the way that works, at once, and switch on Chromium's code cache for it | Every start tries `file://` twice and fails, because a security switch ("fuse") in the package blocks it. Checked on Linux: with the switch flipped, the failures disappear and the median start is about 40 ms shorter | 30 to 50 ms, and a warning gone from the logs. The cache may add more; not measured | Small | Low. Keep the security switch as it is; Electron [advises](https://electronjs.org/docs/latest/tutorial/security) a custom scheme over `file://` |
| 5 | Make overlap checks fast when a big note opens | Traced: `wysiwyg.ts` (lines 563 to 580) compares every mark with every other mark, so the time grows with the square of the number of marks. About 7 of 8 seconds for 10 MB is spent there | About 7 of the 8 seconds for 10 MB, 5 MB in proportion | Medium | Low, the function has tests |
| 6 | Keep Electron current | 45.2.1 is shipped, 45.8.3 is out | Two months of security fixes | Small | Low |
| 7 | **Saving:** read old history once at start and then hourly, not at every save | `recovery.ts` opens every stored copy in the workspace before each save | Keeps saves quick after a week of use | Small | Low, but it is history |
| 8 | **Saving:** keep at most one automatic history copy per note every few minutes | Every save stores the full text again. Three copies of a 10 MB note took 29 MB | Less disk wear and space | Small | Changes what people can go back to, so joker decides |
| 9 | Ship English only | 55 language packs for Chromium's own menus. TakeNotes is in English | About 8 MB off the download | One line | Very low |
| 10 | Get the WSL helper only when someone opens a WSL folder | 126 MB unpacked, used only for WSL | About 29 MB off the download | Medium | First WSL use would need internet, so joker decides |
| 11 | Stop copying the whole note as one text on each letter | `create-editor.ts` calls `doc.toString()` every time, and React then holds it | The rest of the delay in big notes | Medium to large | Medium: autosave reads that text |

Items 1 to 6 remove most of what we measured, and none of them changes how notes are saved.

**Looked at and left out**

- *Fewer processes.* The app has four on Windows, which is Chromium's minimum with its sandbox on. Turning the sandbox off to save memory would be a bad trade.
- *Stronger compression.* `electron-builder` [says](https://www.electron.build/configuration) the maximum setting gives no noticeable gain.
- *A faster search.* Search answers in 0.2 to 0.7 seconds up to 10,000 notes, and 0.15 of that is a deliberate pause. The limit of 20,000 characters per note matters more than speed: words after it are silently missed.
- *Changing React or CodeMirror.* The traces show our own functions, not theirs.

## Routine that keeps Electron dependable

1. **Every month:** take the newest patch of the same major version, let the checks run, release.
2. **Twice a year or more:** move to a newer major while it is still supported. A major lives about 24 weeks, so never skip two in a row. Stay one behind the newest, as large apps do, so others find the first faults.
3. **Before each release:** open the *packaged* app and type in it. The failed page loads went unnoticed because the checks test the code, not the package.
4. **After each major update:** run this benchmark by hand from the Actions page and compare with the saved numbers.
5. **Keep the seam clean:** nothing outside `apps/desktop/src/main` and `preload` should import Electron. That is the cheap insurance that keeps a later move possible.

Unsigned installers also hurt trust on Windows more than any framework choice. Signing costs money, so it is only noted here.
