# 6. What moving would take

Planning only. Nothing here was started. Effort is for one experienced person who knows the target framework; it is a judgement from the line counts in the [architecture report](01-architecture.md), not a measurement.

| | Wails 3 | Qt Quick | WPF |
|---|---|---|---|
| React screens (about 15,600 lines) | Kept | Rewritten in QML | Rewritten in XAML |
| CodeMirror 6 | Kept, but tested again on WebView2, WebKit and WebKitGTK | Replaced | Replaced |
| `packages/core` (about 11,200 lines) | Kept in the window. The AI connection and server use it outside the window, so they stay on Node or are rewritten | Rewritten in C++ or run in Qt's JavaScript engine | Rewritten in C# |
| Electron side (about 6,750 lines) | Rewritten in Go | Rewritten in C++ | Rewritten in C# |
| Files | Go's `os`, with the same rules: compare hash, temporary file, sync, rename | `QSaveFile` does the safe write | `File.Replace` |
| Autosave | Same timer in the window, new write code | New | New |
| Search | Kept | Rewritten. People can type JavaScript patterns, and other engines read them differently | Same problem |
| Shortcuts | Kept in the window, menus rebuilt | Rebuilt | Rebuilt |
| Window | Built in | Built in | Built in, but the custom title bar is rebuilt |
| Install and update | New installer, new updater | New installer, new updater | MSIX or an installer, new updater |
| Mac and Linux | Yes, with two more engines | Yes | No |
| Effort | 3 to 5 months | 12 to 18 months | 9 to 14 months, Windows only |

## Risks in every move

1. **Two apps at once.** Until the new one has every feature, each fix is made twice. One person maintains this project.
2. **History looks lost.** Drafts and history are filed under a hash of the folder path. The new app must compute it byte for byte.
3. **Preferences vanish.** They are in Chromium's storage. The Electron app must first write them to a plain file.
4. **The updater would push the new app to everyone.** Today's Windows updater takes any newer release whose file is named `takenotes-<version>-win-x64.exe`.
5. **The byte-for-byte promise.** "Opening and saving changes nothing" is held by the current tests, and would have to be proven again.

## Would a move fix today's slowness?

Mostly not. The large costs in the [measurements](02-electron-baseline.md) come from our own code: reading every note after one save, checking every file each second, and re-reading all history on each save. The same design in Go or C++ would do the same extra work, only somewhat faster.
