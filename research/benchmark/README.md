# Framework research and benchmark, January 2027

Is Electron still the right base for TakeNotes? **Yes: stay, fix our own waste, and keep the engine current.** Start with the [recommendation](reports/08-recommendation.md).

| Report | |
|---|---|
| [1. Architecture](reports/01-architecture.md) | How the app is built, what is tied to Electron |
| [2. Baseline](reports/02-electron-baseline.md) | Speed, memory, big notes, 30-minute run |
| [3. Windows](reports/03-windows-report.md) | The Windows figures in full, and how they were taken |
| [4. Framework research](reports/04-framework-research.md) | Electron, Qt, .NET, Wails, Flutter and others, with sources |
| [5. Comparison](reports/05-comparison.md) | One table |
| [6. Migration](reports/06-migration.md) | What a move would take |
| [7. Roadmap](reports/07-electron-roadmap.md) | What to improve in today's app |
| [8. Recommendation](reports/08-recommendation.md) | The decision |

Measured: release 0.2.0, commit `b372df6`, the published files with their checksums checked. The app itself was not changed.

## Raw data

`data/` holds one JSON file per run, with every start and sample. Keep the folders apart: numbers from different computers do not compare.

| Folder | Computer |
|---|---|
| `windows-server-ci/` | GitHub's Windows Server 2025, 4 cores, 16 GB, antivirus off. `round-1` to `round-3` are separate runs |
| `linux-cloud/` | A Linux container, 4 cores, no graphics card |

In rounds 1 and 2 the test itself had faults: see [the Windows report](reports/03-windows-report.md#faults-in-our-own-test).

## Run it again

**On GitHub:** Actions, Benchmark, Run workflow (once this is on the main branch). Results are attached to the run.

**On your own computer** (Node 24 or newer). Close TakeNotes first. It makes its own notes and its own settings folder, and deletes both afterwards.

```
cd research/benchmark/suite
npm ci
node run.mjs --suite startup   --exe "C:\path\to\takenotes.exe" --out ..\data\my-pc
node run.mjs --suite editor    --exe "C:\path\to\takenotes.exe" --out ..\data\my-pc
node run.mjs --suite workspace --exe "C:\path\to\takenotes.exe" --out ..\data\my-pc --notes 1000
node run.mjs --suite soak      --exe "C:\path\to\takenotes.exe" --out ..\data\my-pc --minutes 30
```

Do not use the computer while it runs. Cold starts are measured only with administrator rights, because Windows' file cache has to be emptied. Playwright drives the window. Memory, processor and disk figures come from Windows itself through PowerShell.
